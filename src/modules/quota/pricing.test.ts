import { describe, expect, it } from "vitest";
import { costUsd, pricingFor } from "./pricing";

describe("pricingFor", () => {
  it("returns known model pricing", () => {
    expect(pricingFor("claude-sonnet-5")).toEqual({
      inputPerMTok: 3,
      outputPerMTok: 15,
    });
  });

  it("falls back to the priciest tier for unknown models", () => {
    expect(pricingFor("mystery-model").inputPerMTok).toBeGreaterThanOrEqual(10);
  });
});

describe("costUsd", () => {
  it("prices plain input and output at the model's rates", () => {
    // 1M input @ $3 + 1M output @ $15 = $18
    expect(
      costUsd("claude-sonnet-5", {
        input_tokens: 1_000_000,
        output_tokens: 1_000_000,
      }),
    ).toBeCloseTo(18, 5);
  });

  it("discounts cache reads and surcharges cache writes", () => {
    // 1M cache read @ 0.1x input rate ($3) = $0.30
    expect(
      costUsd("claude-sonnet-5", { cache_read_input_tokens: 1_000_000 }),
    ).toBeCloseTo(0.3, 5);
    // 1M cache write @ 1.25x input rate ($3) = $3.75
    expect(
      costUsd("claude-sonnet-5", { cache_creation_input_tokens: 1_000_000 }),
    ).toBeCloseTo(3.75, 5);
  });

  it("treats missing usage fields as zero", () => {
    expect(costUsd("claude-sonnet-5", {})).toBe(0);
  });
});
