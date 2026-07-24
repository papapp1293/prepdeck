/**
 * LLM provider settings, kept client-side in localStorage.
 *
 * Providers:
 * - "mock": deterministic built-in responses — the whole app works offline
 *   and in tests with no key and no cost.
 * - "anthropic": real model calls, proxied through /api/llm. The key is
 *   either the server's ANTHROPIC_API_KEY (local dev) or a user-supplied
 *   key forwarded per-request (BYO-key mode on the public demo).
 */

export interface LlmSettings {
  provider: "mock" | "anthropic";
  apiKey: string;
  model: string;
  /**
   * Optional owner passcode. When it matches OWNER_PASSCODE on the server, the
   * per-visitor / per-IP trial limits are lifted (the global spend cap still
   * applies). Only relevant on a deployment that runs on the server's key.
   */
  ownerPasscode: string;
}

const STORAGE_KEY = "prepdeck.llm-settings";

export const DEFAULT_SETTINGS: LlmSettings = {
  provider: "mock",
  apiKey: "",
  model: "claude-sonnet-5",
  ownerPasscode: "",
};

export function getLlmSettings(): LlmSettings {
  if (typeof localStorage === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<LlmSettings>;
    return {
      provider: parsed.provider === "anthropic" ? "anthropic" : "mock",
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model:
        typeof parsed.model === "string" && parsed.model
          ? parsed.model
          : DEFAULT_SETTINGS.model,
      ownerPasscode:
        typeof parsed.ownerPasscode === "string" ? parsed.ownerPasscode : "",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveLlmSettings(settings: LlmSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
