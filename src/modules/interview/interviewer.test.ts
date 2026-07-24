import { describe, expect, it } from "vitest";
import type { TalkingPoint } from "@/lib/schema/report";
import { buildInterviewPlan, mockInterviewerMessage } from "./interviewer";

const point = (id: string): TalkingPoint => ({
  id,
  title: `Point ${id}`,
  claim: "claim",
  file: "src/App.tsx",
  startLine: 1,
  endLine: 10,
  probes: ["probe one?", "probe two?"],
});

describe("buildInterviewPlan", () => {
  it("always opens and always wraps", () => {
    const plan = buildInterviewPlan([point("1")]);
    expect(plan[0].phase).toBe("opening");
    expect(plan[plan.length - 1].phase).toBe("wrap");
  });

  it("covers tradeoffs, ai-usage, and more-time exactly once", () => {
    const plan = buildInterviewPlan([point("1"), point("2"), point("3")]);
    for (const phase of ["tradeoffs", "ai-usage", "more-time"] as const) {
      expect(plan.filter((s) => s.phase === phase)).toHaveLength(1);
    }
  });

  it("caps deep dives at 4 points with follow-ups for the first 2", () => {
    const plan = buildInterviewPlan(
      [1, 2, 3, 4, 5, 6].map((n) => point(String(n))),
    );
    expect(plan.filter((s) => s.phase === "deep-dive")).toHaveLength(4);
    expect(plan.filter((s) => s.phase === "follow-up")).toHaveLength(2);
  });

  it("handles an empty point list without deep dives", () => {
    const plan = buildInterviewPlan([]);
    expect(plan.map((s) => s.phase)).toEqual([
      "opening",
      "tradeoffs",
      "ai-usage",
      "more-time",
      "wrap",
    ]);
  });
});

describe("mockInterviewerMessage", () => {
  it("references the talking point's file in deep dives", () => {
    const message = mockInterviewerMessage(
      { phase: "deep-dive", tpIndex: 0 },
      [point("1")],
    );
    expect(message).toContain("src/App.tsx");
    expect(message).toContain("probe one?");
  });

  it("wrap message asks no question", () => {
    const message = mockInterviewerMessage({ phase: "wrap" }, []);
    expect(message.endsWith("?")).toBe(false);
  });
});
