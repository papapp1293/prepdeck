import type { AlgorithmChallenge, TestCase } from "@/lib/schema/challenge";
import { ALGO_RUBRIC, makeAlgoStarter } from "../algoTemplate";

const SOLUTION_STUB = `/**
 * Sliding-window rate limiter.
 *
 * A request arriving at time \`t\` is ALLOWED if fewer than \`limit\` requests
 * were already allowed with timestamps in the half-open window (t - windowMs, t].
 * Denied requests do NOT count toward the window.
 *
 * @param {number} limit      max allowed requests per window (>= 0)
 * @param {number} windowMs   window size in milliseconds (> 0)
 * @param {number[]} timestamps  request times, sorted ascending
 * @returns {boolean[]}       one entry per request: true = allowed
 */
export function solve(limit, windowMs, timestamps) {
  // TODO: implement
  return [];
}
`;

const TEST_CASES: TestCase[] = [
  {
    name: "basic window",
    input: JSON.stringify([2, 100, [0, 10, 20, 150, 160, 170, 400]]),
    expected: JSON.stringify([true, true, false, true, true, false, true]),
    hidden: false,
  },
  {
    name: "boundary is half-open",
    input: JSON.stringify([1, 50, [0, 49, 50]]),
    expected: JSON.stringify([true, false, true]),
    hidden: false,
  },
  {
    name: "single request",
    input: JSON.stringify([1, 1000, [42]]),
    expected: JSON.stringify([true]),
    hidden: false,
  },
  {
    name: "no requests",
    input: JSON.stringify([3, 100, []]),
    expected: JSON.stringify([]),
    hidden: true,
  },
  {
    name: "zero limit denies everything",
    input: JSON.stringify([0, 100, [1, 2, 3]]),
    expected: JSON.stringify([false, false, false]),
    hidden: true,
  },
  {
    name: "denied requests do not consume the window",
    input: JSON.stringify([3, 10, [1, 2, 3, 4, 11, 12, 13, 14]]),
    expected: JSON.stringify([true, true, true, false, true, true, true, false]),
    hidden: true,
  },
  {
    name: "duplicate timestamps",
    input: JSON.stringify([2, 100, [5, 5, 5]]),
    expected: JSON.stringify([true, true, false]),
    hidden: true,
  },
];

const README = `# Sliding-Window Rate Limiter

Implement \`solve(limit, windowMs, timestamps)\` in \`solution.js\`.

## Rules

- Requests arrive at the given \`timestamps\` (ms, **sorted ascending**,
  duplicates possible).
- A request at time \`t\` is **allowed** if fewer than \`limit\` requests were
  already **allowed** with timestamps in the half-open window
  \`(t - windowMs, t]\`.
- **Denied requests do not count** toward the window.
- Return one boolean per request, in order: \`true\` = allowed.

## Examples

\`\`\`
solve(2, 100, [0, 10, 20, 150, 160, 170, 400])
// => [true, true, false, true, true, false, true]

solve(1, 50, [0, 49, 50])
// => [true, false, true]
// at t=49 the window (-1, 49] contains the allowed request at 0 -> denied
// at t=50 the window (0, 50] does NOT contain 0 (half-open)     -> allowed
\`\`\`

## Running tests

\`\`\`
npm test
\`\`\`

Visible cases show expected vs actual; **hidden cases** are judged but only
report pass/fail. Aim for an efficient solution — be ready to discuss its
time and space complexity.
`;

const INTERVIEWER_NOTES = `Reference approach: keep a queue (or head pointer into an array) of allowed timestamps; for each request, evict entries <= t - windowMs from the front, allow if queue length < limit, push t if allowed. O(n) total, O(limit) extra space (or O(allowed)).
Probe:
- Why denied requests don't consume the window and how the code reflects that (only allowed timestamps are recorded).
- Boundary reasoning: strictly-greater vs >= on eviction — the half-open window (t-w, t] means evict when ts <= t - w.
- Complexity: naive O(n^2) rescan vs amortized O(n) pointer/queue — did they choose deliberately?
- Duplicates at the same timestamp; limit = 0; empty input.
- How this differs from fixed-window and token-bucket limiters and when each is appropriate.`;

export const rateLimiter: AlgorithmChallenge = {
  id: "rate-limiter",
  kind: "algorithm",
  title: "Sliding-Window Rate Limiter",
  archetype: "sliding-window",
  difficulty: "mid",
  durationMinutes: 30,
  readme: README,
  rubric: ALGO_RUBRIC,
  interviewerNotes: INTERVIEWER_NOTES,
  source: "library",
  solutionEntry: "solution.js",
  judgeCommand: "node run-tests.mjs",
  testCases: TEST_CASES,
  starterFiles: makeAlgoStarter({
    solutionStub: SOLUTION_STUB,
    testCases: TEST_CASES,
  }),
};
