import { describe, expect, it } from "vitest";
import { parseJudgeOutput, RESULTS_MARKER } from "./types";

describe("parseJudgeOutput", () => {
  it("extracts results from the marker line", () => {
    const output = [
      "  PASS  basic window",
      "  FAIL  boundary",
      "",
      "1/2 test cases passed",
      RESULTS_MARKER +
        JSON.stringify({
          results: [
            { name: "basic window", hidden: false, pass: true, ms: 1, error: null, expected: "[true]", actual: "[true]" },
            { name: "boundary", hidden: true, pass: false, ms: 0, error: null, expected: null, actual: null },
          ],
        }),
    ].join("\n");
    const results = parseJudgeOutput(output);
    expect(results).toHaveLength(2);
    expect(results![0].pass).toBe(true);
    expect(results![1].hidden).toBe(true);
  });

  it("uses the LAST marker line when the runner was invoked twice", () => {
    const output =
      RESULTS_MARKER +
      JSON.stringify({ results: [{ name: "old", hidden: false, pass: false, ms: 0, error: null, expected: null, actual: null }] }) +
      "\nsome output\n" +
      RESULTS_MARKER +
      JSON.stringify({ results: [{ name: "new", hidden: false, pass: true, ms: 0, error: null, expected: null, actual: null }] });
    const results = parseJudgeOutput(output);
    expect(results).toHaveLength(1);
    expect(results![0].name).toBe("new");
  });

  it("returns null when the runner crashed before printing results", () => {
    expect(parseJudgeOutput("SyntaxError: unexpected token")).toBeNull();
    expect(parseJudgeOutput(RESULTS_MARKER + "not-json")).toBeNull();
  });
});
