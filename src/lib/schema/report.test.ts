import { describe, expect, it } from "vitest";
import { aggregateScore } from "./report";

const rubric = [
  { id: "a", weight: 3 },
  { id: "b", weight: 1 },
];

describe("aggregateScore", () => {
  it("maps all-5s to 100 and all-1s to 0", () => {
    expect(
      aggregateScore(
        [
          { dimensionId: "a", score: 5 },
          { dimensionId: "b", score: 5 },
        ],
        rubric,
      ),
    ).toBe(100);
    expect(
      aggregateScore(
        [
          { dimensionId: "a", score: 1 },
          { dimensionId: "b", score: 1 },
        ],
        rubric,
      ),
    ).toBe(0);
  });

  it("weights dimensions correctly", () => {
    // a=5 (weight 3) contributes 3, b=1 (weight 1) contributes 0 -> 3/4 = 75
    expect(
      aggregateScore(
        [
          { dimensionId: "a", score: 5 },
          { dimensionId: "b", score: 1 },
        ],
        rubric,
      ),
    ).toBe(75);
  });

  it("returns 0 for empty scores", () => {
    expect(aggregateScore([], rubric)).toBe(0);
  });
});
