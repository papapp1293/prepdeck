import { describe, expect, it } from "vitest";
import { diffFileMaps, diffLines, unifiedDiff } from "./diff";

describe("diffLines", () => {
  it("reports identical inputs as pure context", () => {
    const ops = diffLines("a\nb", "a\nb");
    expect(ops.every((op) => op.type === "context")).toBe(true);
  });

  it("detects additions and deletions", () => {
    const ops = diffLines("a\nb\nc", "a\nx\nc");
    expect(ops).toEqual([
      { type: "context", line: "a" },
      { type: "del", line: "b" },
      { type: "add", line: "x" },
      { type: "context", line: "c" },
    ]);
  });
});

describe("unifiedDiff", () => {
  it("returns empty string for identical files", () => {
    expect(unifiedDiff("x.ts", "same", "same")).toBe("");
  });

  it("produces hunk headers and +/- lines", () => {
    const diff = unifiedDiff("x.ts", "one\ntwo\nthree", "one\nTWO\nthree");
    expect(diff).toContain("--- a/x.ts");
    expect(diff).toContain("+++ b/x.ts");
    expect(diff).toContain("-two");
    expect(diff).toContain("+TWO");
    expect(diff).toContain("@@");
  });

  it("handles file creation from empty", () => {
    const diff = unifiedDiff("new.ts", "", "hello");
    expect(diff).toContain("+hello");
  });
});

describe("diffFileMaps", () => {
  it("classifies added, modified, and deleted files", () => {
    const changes = diffFileMaps(
      { "keep.ts": "same", "mod.ts": "old", "gone.ts": "bye" },
      { "keep.ts": "same", "mod.ts": "new", "fresh.ts": "hi" },
    );
    const byPath = Object.fromEntries(changes.map((c) => [c.path, c.status]));
    expect(byPath).toEqual({
      "mod.ts": "modified",
      "gone.ts": "deleted",
      "fresh.ts": "added",
    });
  });
});
