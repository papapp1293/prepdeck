/**
 * Per-model token pricing, used to convert Anthropic usage into a USD cost so
 * the monthly spend cap is meaningful. Standard (non-introductory) prices are
 * used deliberately: over-estimating spend trips the cap slightly early rather
 * than slightly late, which is the safe direction for a hard limit.
 *
 * Verify against https://platform.claude.com/docs/en/pricing before relying on
 * these in production — prices change.
 */

export interface ModelPricing {
  /** USD per 1M input tokens. */
  inputPerMTok: number;
  /** USD per 1M output tokens. */
  outputPerMTok: number;
}

export const PRICING: Record<string, ModelPricing> = {
  "claude-sonnet-5": { inputPerMTok: 3, outputPerMTok: 15 },
  "claude-opus-4-8": { inputPerMTok: 5, outputPerMTok: 25 },
  "claude-fable-5": { inputPerMTok: 10, outputPerMTok: 50 },
  "claude-haiku-4-5": { inputPerMTok: 1, outputPerMTok: 5 },
};

/** Fallback when the configured model isn't in the table (use the priciest tier). */
const FALLBACK_PRICING: ModelPricing = { inputPerMTok: 10, outputPerMTok: 50 };

export function pricingFor(model: string): ModelPricing {
  return PRICING[model] ?? FALLBACK_PRICING;
}

export interface AnthropicUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}

/**
 * Estimated USD cost of a single call. Cache writes bill at ~1.25x input,
 * cache reads at ~0.1x input; regular input and output at their rates.
 */
export function costUsd(model: string, usage: AnthropicUsage): number {
  const { inputPerMTok, outputPerMTok } = pricingFor(model);
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;

  const inputCost =
    (input + cacheWrite * 1.25 + cacheRead * 0.1) * (inputPerMTok / 1_000_000);
  const outputCost = output * (outputPerMTok / 1_000_000);
  return inputCost + outputCost;
}
