import { describe, expect, it } from "vitest";
import { ChallengeSchema } from "./challenge";
import { CHALLENGE_LIBRARY } from "@/modules/challenges/library";

describe("challenge library", () => {
  it("every curated challenge satisfies the schema", () => {
    for (const challenge of CHALLENGE_LIBRARY) {
      const result = ChallengeSchema.safeParse(challenge);
      expect(
        result.success,
        `${challenge.id}: ${result.success ? "" : result.error.message}`,
      ).toBe(true);
    }
  });

  it("ids are unique", () => {
    const ids = CHALLENGE_LIBRARY.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("project challenges ship a complete runnable template", () => {
    for (const challenge of CHALLENGE_LIBRARY) {
      if (challenge.kind !== "project") continue;
      for (const required of [
        "package.json",
        "index.html",
        "vite.config.ts",
        "src/main.tsx",
        "src/App.tsx",
        "src/api.ts",
      ]) {
        expect(
          challenge.starterFiles[required],
          `${challenge.id} missing ${required}`,
        ).toBeTruthy();
      }
    }
  });

  it("project data assets are valid JSON and referenced fetchable paths exist", () => {
    for (const challenge of CHALLENGE_LIBRARY) {
      if (challenge.kind !== "project") continue;
      for (const [path, content] of Object.entries(challenge.starterFiles)) {
        if (path.endsWith(".json")) {
          expect(() => JSON.parse(content), `${challenge.id}:${path}`).not.toThrow();
        }
      }
      // every /data/x.json referenced in source exists under public/data
      const source = Object.entries(challenge.starterFiles)
        .filter(([p]) => p.startsWith("src/"))
        .map(([, c]) => c)
        .join("\n");
      for (const match of source.matchAll(/\/data\/([a-z0-9-]+\.json)/g)) {
        expect(
          challenge.starterFiles[`public/data/${match[1]}`],
          `${challenge.id} references missing asset ${match[1]}`,
        ).toBeTruthy();
      }
    }
  });

  it("algorithm challenges mount their cases file consistently", () => {
    for (const challenge of CHALLENGE_LIBRARY) {
      if (challenge.kind !== "algorithm") continue;
      const mounted = JSON.parse(challenge.starterFiles["tests/cases.json"]) as {
        cases: unknown[];
      };
      expect(mounted.cases).toHaveLength(challenge.testCases.length);
      expect(challenge.starterFiles[challenge.solutionEntry]).toBeTruthy();
      expect(challenge.starterFiles["run-tests.mjs"]).toBeTruthy();
    }
  });
});
