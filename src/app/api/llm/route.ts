import { NextRequest, NextResponse } from "next/server";
import {
  hashIp,
  isOwner,
  resolveVisitor,
  visitorCookieOptions,
  VISITOR_COOKIE,
} from "@/modules/quota/identity";
import {
  checkBudget,
  loadQuotaConfig,
  recordUsage,
  type QuotaContext,
} from "@/modules/quota/budget";
import { getQuotaStore } from "@/modules/quota/store";
import type { AnthropicUsage } from "@/modules/quota/pricing";

/**
 * Thin proxy to the Anthropic Messages API.
 *
 * Exists so (a) the server's ANTHROPIC_API_KEY never reaches the client
 * bundle, and (b) BYO-key visitors on the public demo can forward their own
 * key per-request without it being logged or stored anywhere server-side.
 *
 * When the shared server key is used, an abuse guard enforces per-visitor,
 * per-IP, and global monthly-spend limits (see modules/quota). BYO-key
 * requests bypass the guard entirely — the caller is spending their own money.
 */

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const MAX_TOKENS_CAP = 16000;

interface LlmProxyBody {
  apiKey?: string;
  model: string;
  system?: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens?: number;
  temperature?: number;
}

/** Attach the visitor cookie (only when freshly minted) to any response. */
function withVisitor(
  res: NextResponse,
  visitorId: string,
  isNew: boolean,
): NextResponse {
  if (isNew) res.cookies.set(VISITOR_COOKIE, visitorId, visitorCookieOptions);
  return res;
}

let warnedNonDurable = false;

export async function POST(req: NextRequest) {
  let body: LlmProxyBody;
  try {
    body = (await req.json()) as LlmProxyBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const usingByoKey = Boolean(body.apiKey?.trim());
  const apiKey = body.apiKey?.trim() || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "No API key available. Add one in Settings (BYO key) or set ANTHROPIC_API_KEY on the server.",
      },
      { status: 401 },
    );
  }
  if (!body.model || !Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json(
      { error: "model and messages are required" },
      { status: 400 },
    );
  }

  const { visitorId, isNew } = resolveVisitor(req);

  // The abuse guard only applies when spending the shared server key.
  const guarded = !usingByoKey;
  const config = loadQuotaConfig();
  const ctx: QuotaContext = {
    visitorId,
    ipHash: hashIp(req),
    isOwner: isOwner(req),
  };
  const store = getQuotaStore();

  if (guarded && config.enabled) {
    if (!store.durable && !warnedNonDurable) {
      warnedNonDurable = true;
      console.warn(
        "[quota] Serving the shared key without a durable store (Upstash not configured). " +
          "The monthly spend cap will not survive serverless cold starts. " +
          "Set UPSTASH_REDIS_REST_URL/TOKEN in production.",
      );
    }
    const decision = await checkBudget(ctx, config, store);
    if (!decision.allowed) {
      return withVisitor(
        NextResponse.json(
          { error: decision.message, quotaReason: decision.reason },
          { status: 429 },
        ),
        visitorId,
        isNew,
      );
    }
  }

  const upstream = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: body.model,
      system: body.system,
      messages: body.messages,
      max_tokens: Math.min(body.maxTokens ?? 4096, MAX_TOKENS_CAP),
      temperature: body.temperature ?? 0.7,
    }),
  });

  const data = await upstream.json().catch(() => null);
  if (!upstream.ok) {
    const message =
      (data as { error?: { message?: string } } | null)?.error?.message ??
      `Upstream error ${upstream.status}`;
    return withVisitor(
      NextResponse.json({ error: message }, { status: upstream.status }),
      visitorId,
      isNew,
    );
  }

  // Meter the call against the shared budget (best-effort; never fail the
  // request over an accounting error).
  if (guarded && config.enabled) {
    const usage = (data as { usage?: AnthropicUsage } | null)?.usage ?? {};
    void recordUsage(ctx, body.model, usage, config, store).catch(() => {});
  }

  const content = (data as { content?: { type: string; text?: string }[] })
    .content;
  const text = (content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("");

  return withVisitor(NextResponse.json({ text }), visitorId, isNew);
}
