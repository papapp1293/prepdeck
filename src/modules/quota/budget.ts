import { getQuotaStore, type QuotaStore } from "./store";
import { costUsd, type AnthropicUsage } from "./pricing";

/**
 * Abuse guard for the shared server API key. Three independent limits:
 *
 * - per-visitor request count (cookie-scoped) — "you get a couple of runs"
 * - per-IP request count — a backstop so clearing cookies doesn't reset it
 * - global monthly USD cap — a hard ceiling that even the owner can't exceed
 *
 * The owner passcode lifts the per-visitor and per-IP limits (so the owner can
 * use it freely) but is still bounded by the global cap, which exists to
 * protect the owner from a runaway bill.
 *
 * Enforcement applies ONLY to requests served with the server key. BYO-key
 * requests spend the caller's own credits and are never counted or limited.
 */

export interface QuotaConfig {
  enabled: boolean;
  monthlyUsdCap: number;
  perVisitorRequests: number;
  perIpRequests: number;
}

/** ~40 days, so a month bucket outlives the month it tracks then self-expires. */
const BUCKET_TTL_SECONDS = 40 * 24 * 60 * 60;

export function loadQuotaConfig(): QuotaConfig {
  const num = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };
  return {
    enabled: process.env.QUOTA_DISABLED !== "true",
    monthlyUsdCap: num(process.env.QUOTA_MONTHLY_USD_CAP, 100),
    perVisitorRequests: num(process.env.QUOTA_VISITOR_REQUESTS, 30),
    perIpRequests: num(process.env.QUOTA_IP_REQUESTS, 80),
  };
}

function monthKey(now = new Date()): string {
  return now.toISOString().slice(0, 7); // "YYYY-MM"
}

const spendKey = (month: string) => `spend:${month}`;
const visitorKey = (id: string, month: string) => `v:${id}:${month}`;
const ipKey = (hash: string, month: string) => `ip:${hash}:${month}`;

export interface QuotaContext {
  visitorId: string;
  ipHash: string;
  isOwner: boolean;
}

export interface QuotaDecision {
  allowed: boolean;
  reason?: "global-cap" | "visitor-limit" | "ip-limit";
  message?: string;
  /** Requests the visitor has left this month (null for the owner / global-cap denials). */
  remainingVisitor: number | null;
}

export async function checkBudget(
  ctx: QuotaContext,
  config: QuotaConfig,
  store: QuotaStore = getQuotaStore(),
): Promise<QuotaDecision> {
  if (!config.enabled) {
    return { allowed: true, remainingVisitor: null };
  }
  const month = monthKey();

  // The global cap binds everyone, including the owner.
  const spend = await store.getFloat(spendKey(month));
  if (spend >= config.monthlyUsdCap) {
    return {
      allowed: false,
      reason: "global-cap",
      message:
        "This demo has reached its monthly usage budget. Add your own Anthropic API key in Settings to keep going.",
      remainingVisitor: null,
    };
  }

  if (ctx.isOwner) {
    return { allowed: true, remainingVisitor: null };
  }

  const [visitorCount, ipCount] = await Promise.all([
    store.getCount(visitorKey(ctx.visitorId, month)),
    store.getCount(ipKey(ctx.ipHash, month)),
  ]);

  if (visitorCount >= config.perVisitorRequests) {
    return {
      allowed: false,
      reason: "visitor-limit",
      message:
        "You've used up the free trial runs for this demo. Add your own Anthropic API key in Settings to keep practicing — it stays in your browser.",
      remainingVisitor: 0,
    };
  }
  if (ipCount >= config.perIpRequests) {
    return {
      allowed: false,
      reason: "ip-limit",
      message:
        "The free trial limit for this network has been reached. Add your own Anthropic API key in Settings to continue.",
      remainingVisitor: 0,
    };
  }

  return {
    allowed: true,
    remainingVisitor: config.perVisitorRequests - visitorCount,
  };
}

/**
 * Record a completed call: always add its cost to the global monthly total;
 * for non-owner traffic, also tick the per-visitor and per-IP counters.
 */
export async function recordUsage(
  ctx: QuotaContext,
  model: string,
  usage: AnthropicUsage,
  config: QuotaConfig,
  store: QuotaStore = getQuotaStore(),
): Promise<void> {
  if (!config.enabled) return;
  const month = monthKey();
  const cost = costUsd(model, usage);

  const ops: Promise<unknown>[] = [
    store.incrFloat(spendKey(month), cost, BUCKET_TTL_SECONDS),
  ];
  if (!ctx.isOwner) {
    ops.push(
      store.incrCount(visitorKey(ctx.visitorId, month), BUCKET_TTL_SECONDS),
      store.incrCount(ipKey(ctx.ipHash, month), BUCKET_TTL_SECONDS),
    );
  }
  await Promise.all(ops);
}
