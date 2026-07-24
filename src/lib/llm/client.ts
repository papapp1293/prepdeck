import type { z } from "zod";
import { getLlmSettings } from "@/modules/settings/settings";

/** Client-side helper for talking to the /api/llm proxy. */

export interface LlmMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LlmCallOptions {
  system: string;
  messages: LlmMessage[];
  maxTokens?: number;
  temperature?: number;
}

export class LlmError extends Error {}

export async function callLlm(options: LlmCallOptions): Promise<string> {
  const settings = getLlmSettings();
  if (settings.provider !== "anthropic") {
    throw new LlmError(
      "callLlm invoked while provider is 'mock' — task functions should have used their mock implementation.",
    );
  }
  const headers: Record<string, string> = { "content-type": "application/json" };
  // Forward the owner passcode (if set) so the server can lift trial limits.
  if (settings.ownerPasscode) {
    headers["x-prepdeck-owner"] = settings.ownerPasscode;
  }
  const res = await fetch("/api/llm", {
    method: "POST",
    headers,
    body: JSON.stringify({
      apiKey: settings.apiKey || undefined,
      model: settings.model,
      system: options.system,
      messages: options.messages,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
    }),
  });
  const data = (await res.json().catch(() => null)) as {
    text?: string;
    error?: string;
  } | null;
  if (!res.ok || !data || typeof data.text !== "string") {
    throw new LlmError(data?.error ?? `LLM request failed (${res.status})`);
  }
  return data.text;
}

/** Strip markdown fences and grab the outermost JSON object/array. */
export function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1] : text).trim();
  const firstBrace = candidate.search(/[[{]/);
  if (firstBrace === -1) return candidate;
  const open = candidate[firstBrace];
  const close = open === "{" ? "}" : "]";
  const lastClose = candidate.lastIndexOf(close);
  if (lastClose > firstBrace) {
    return candidate.slice(firstBrace, lastClose + 1);
  }
  return candidate;
}

/**
 * Call the LLM expecting schema-shaped JSON. Never trust raw model output:
 * parse + validate, and on failure retry once with the validation errors fed
 * back so the model can repair its own response.
 */
export async function callLlmJson<T>(
  schema: z.ZodType<T>,
  options: LlmCallOptions,
): Promise<T> {
  const attempt = async (extraMessages: LlmMessage[]): Promise<T> => {
    const text = await callLlm({
      ...options,
      messages: [...options.messages, ...extraMessages],
      temperature: options.temperature ?? 0.4,
    });
    const parsed: unknown = JSON.parse(extractJson(text));
    return schema.parse(parsed);
  };

  try {
    return await attempt([]);
  } catch (firstError) {
    const detail =
      firstError instanceof Error ? firstError.message : String(firstError);
    return attempt([
      {
        role: "user",
        content:
          `Your previous response was not valid against the required JSON schema. ` +
          `Error: ${detail}\n\nRespond again with ONLY the corrected JSON — no prose, no markdown fences.`,
      },
    ]);
  }
}
