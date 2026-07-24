import type { RubricDimension, TestCase } from "@/lib/schema/challenge";

/**
 * Shared harness for algorithm (OA-style) challenges. The candidate edits
 * solution.js; `node run-tests.mjs` judges it against tests/cases.json and
 * prints a machine-readable result line the workbench parses.
 *
 * JavaScript (with JSDoc types) rather than TS: the WebContainer runs plain
 * Node, and pulling a TS runner into every starter would slow boot for no
 * evaluative benefit.
 */

export const RESULTS_MARKER = "@@PREPDECK_RESULTS@@";

const RUN_TESTS_MJS = `import { readFile } from "node:fs/promises";
import * as solutionModule from "./solution.js";

const MARKER = "${RESULTS_MARKER}";

const raw = await readFile(new URL("./tests/cases.json", import.meta.url), "utf8");
const { cases } = JSON.parse(raw);
const solve = solutionModule.solve ?? solutionModule.default;

if (typeof solve !== "function") {
  console.error("solution.js must export a function named 'solve'.");
  console.log(MARKER + JSON.stringify({ error: "no solve() export", results: [] }));
  process.exit(1);
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => deepEqual(a[k], b[k]));
}

const results = [];
for (const testCase of cases) {
  const args = JSON.parse(testCase.input);
  const expected = JSON.parse(testCase.expected);
  let pass = false;
  let error = null;
  let actualJson = null;
  const startedAt = performance.now();
  try {
    const actual = await solve(...args);
    pass = deepEqual(actual, expected);
    actualJson = JSON.stringify(actual);
  } catch (err) {
    error = String(err && err.message ? err.message : err);
  }
  const ms = Math.round(performance.now() - startedAt);
  results.push({
    name: testCase.name,
    hidden: Boolean(testCase.hidden),
    pass,
    ms,
    error,
    // Only reveal expected/actual for visible cases.
    expected: testCase.hidden ? null : testCase.expected,
    actual: testCase.hidden ? null : actualJson,
  });
  const label = testCase.hidden ? "(hidden) " + testCase.name : testCase.name;
  console.log((pass ? "  PASS  " : "  FAIL  ") + label + (error ? "  [" + error + "]" : ""));
}

const passed = results.filter((r) => r.pass).length;
console.log("\\n" + passed + "/" + results.length + " test cases passed");
console.log(MARKER + JSON.stringify({ results }));
`;

const ALGO_PACKAGE_JSON = `{
  "name": "algo-challenge",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node run-tests.mjs"
  }
}
`;

export interface AlgoStarterOptions {
  solutionStub: string;
  testCases: TestCase[];
  extraFiles?: Record<string, string>;
}

export function makeAlgoStarter(
  options: AlgoStarterOptions,
): Record<string, string> {
  return {
    "package.json": ALGO_PACKAGE_JSON,
    "solution.js": options.solutionStub,
    "run-tests.mjs": RUN_TESTS_MJS,
    "tests/cases.json": JSON.stringify({ cases: options.testCases }, null, 2),
    ...options.extraFiles,
  };
}

export const ALGO_RUBRIC: RubricDimension[] = [
  {
    id: "correctness",
    label: "Correctness & approach",
    description:
      "Chose a sound approach, handled edge cases, and can explain why it works.",
    weight: 3,
  },
  {
    id: "complexity",
    label: "Complexity reasoning",
    description:
      "Knows the time/space complexity, why it's acceptable, and what the alternatives cost.",
    weight: 2,
  },
  {
    id: "code-structure",
    label: "Code clarity",
    description: "Readable, well-named, no accidental complexity.",
    weight: 2,
  },
  {
    id: "testing",
    label: "Testing mindset",
    description:
      "Thought about edge cases beyond the visible tests; can describe how they'd verify correctness.",
    weight: 2,
  },
  {
    id: "tradeoffs",
    label: "Tradeoff reasoning",
    description:
      "Can discuss alternative approaches and when each would be preferable.",
    weight: 2,
  },
  {
    id: "ai-usage",
    label: "AI tool judgment",
    description:
      "Used AI tools deliberately and verified what they produced.",
    weight: 1,
  },
];
