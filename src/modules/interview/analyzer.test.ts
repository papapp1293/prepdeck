import { describe, expect, it } from "vitest";
import type { TalkingPoint } from "@/lib/schema/report";
import {
  buildSubmissionContext,
  mockAnalyze,
  verifyCitations,
} from "./analyzer";

const starter = {
  "package.json": JSON.stringify({ dependencies: { react: "^18.0.0" } }),
  "src/App.tsx": "export default function App() {\n  return null;\n}\n",
};

const final = {
  "package.json": JSON.stringify({
    dependencies: { react: "^18.0.0", "date-fns": "^3.0.0" },
  }),
  "src/App.tsx":
    "import { Table } from './Table';\nexport default function App() {\n  return <Table />;\n}\n",
  "src/Table.tsx": "export function Table() {\n  return <table />;\n}\n",
};

describe("buildSubmissionContext", () => {
  it("captures changes, added deps, and telemetry summary", () => {
    const context = buildSubmissionContext(starter, final, [
      { at: 1, type: "file-save" },
      { at: 2, type: "file-save" },
      { at: 3, type: "terminal-command" },
    ]);
    expect(context.changes.map((c) => c.path).sort()).toEqual([
      "package.json",
      "src/App.tsx",
      "src/Table.tsx",
    ]);
    expect(context.addedDependencies).toEqual(["date-fns"]);
    expect(context.telemetrySummary).toContain("file-save: 2");
    expect(context.diffText).toContain("+import { Table }");
  });
});

describe("verifyCitations", () => {
  const point = (file: string, startLine: number, endLine: number): TalkingPoint => ({
    id: "tp-1",
    title: "t",
    claim: "c",
    file,
    startLine,
    endLine,
    probes: ["p"],
  });

  it("drops points citing files that don't exist", () => {
    expect(verifyCitations([point("src/Ghost.tsx", 1, 5)], final)).toHaveLength(0);
  });

  it("clamps line ranges to the real file length", () => {
    const [verified] = verifyCitations([point("src/Table.tsx", 2, 999)], final);
    expect(verified.startLine).toBe(2);
    expect(verified.endLine).toBeLessThanOrEqual(
      final["src/Table.tsx"].split("\n").length,
    );
  });

  it("keeps valid citations untouched", () => {
    const [verified] = verifyCitations([point("src/App.tsx", 1, 3)], final);
    expect(verified).toMatchObject({ file: "src/App.tsx", startLine: 1, endLine: 3 });
  });
});

describe("mockAnalyze", () => {
  it("builds points only from files that really changed", () => {
    const context = buildSubmissionContext(starter, final, []);
    const points = mockAnalyze(context, final);
    expect(points.length).toBeGreaterThan(0);
    for (const p of points) {
      expect(final[p.file as keyof typeof final]).toBeTruthy();
    }
    // dependency point included since date-fns was added
    expect(points.some((p) => p.file === "package.json")).toBe(true);
  });

  it("still produces a point when nothing changed", () => {
    const context = buildSubmissionContext(starter, starter, []);
    const points = mockAnalyze(context, starter);
    expect(points.length).toBeGreaterThan(0);
  });
});
