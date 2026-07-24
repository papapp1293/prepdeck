import type { AlgorithmChallenge, TestCase } from "@/lib/schema/challenge";
import { ALGO_RUBRIC, makeAlgoStarter } from "../algoTemplate";

const SOLUTION_STUB = `/**
 * Build a nested comment tree from a flat list.
 *
 * @param {{id: string, parentId: string | null, text: string, createdAt: number}[]} comments
 * @returns {{id: string, parentId: string | null, text: string, createdAt: number, replies: any[]}[]}
 *   Root comments sorted by createdAt ascending; every node gains a \`replies\`
 *   array (possibly empty), also sorted by createdAt ascending. Comments whose
 *   parentId doesn't exist in the input are treated as roots.
 */
export function solve(comments) {
  // TODO: implement
  return [];
}
`;

const c = (
  id: string,
  parentId: string | null,
  text: string,
  createdAt: number,
) => ({ id, parentId, text, createdAt });

type Node = ReturnType<typeof c> & { replies: Node[] };
const n = (
  base: ReturnType<typeof c>,
  replies: Node[] = [],
): Node => ({ ...base, replies });

const basicInput = [
  c("c1", null, "first root", 1),
  c("c2", "c1", "reply, later", 3),
  c("c3", "c1", "reply, earlier", 2),
  c("c4", null, "earliest root", 0),
  c("c5", "c2", "nested reply", 4),
  c("c6", "ghost", "orphan becomes root", 5),
];
const basicExpected = [
  n(c("c4", null, "earliest root", 0)),
  n(c("c1", null, "first root", 1), [
    n(c("c3", "c1", "reply, earlier", 2)),
    n(c("c2", "c1", "reply, later", 3), [n(c("c5", "c2", "nested reply", 4))]),
  ]),
  n(c("c6", "ghost", "orphan becomes root", 5)),
];

const chainInput = [
  c("a", null, "root", 1),
  c("b", "a", "child", 2),
  c("d", "b", "grandchild", 3),
];
const chainExpected = [
  n(c("a", null, "root", 1), [
    n(c("b", "a", "child", 2), [n(c("d", "b", "grandchild", 3))]),
  ]),
];

const TEST_CASES: TestCase[] = [
  {
    name: "nesting, sorting, and an orphan",
    input: JSON.stringify([basicInput]),
    expected: JSON.stringify(basicExpected),
    hidden: false,
  },
  {
    name: "deep chain",
    input: JSON.stringify([chainInput]),
    expected: JSON.stringify(chainExpected),
    hidden: false,
  },
  {
    name: "empty input",
    input: JSON.stringify([[]]),
    expected: JSON.stringify([]),
    hidden: true,
  },
  {
    name: "all orphans sorted",
    input: JSON.stringify([
      [c("x", "gone", "b", 2), c("y", "gone", "a", 1)],
    ]),
    expected: JSON.stringify([
      n(c("y", "gone", "a", 1)),
      n(c("x", "gone", "b", 2)),
    ]),
    hidden: true,
  },
  {
    name: "input order does not matter",
    input: JSON.stringify([
      [c("r2", "r1", "child", 5), c("r1", null, "root", 4)],
    ]),
    expected: JSON.stringify([
      n(c("r1", null, "root", 4), [n(c("r2", "r1", "child", 5))]),
    ]),
    hidden: true,
  },
];

const README = `# Comment Thread Builder

Implement \`solve(comments)\` in \`solution.js\`.

You're given a **flat** array of comments:

\`\`\`ts
{ id: string, parentId: string | null, text: string, createdAt: number }
\`\`\`

Return the **nested tree** a UI would render:

- Every node keeps its original fields and gains a \`replies\` array.
- Roots are comments with \`parentId: null\` — plus **orphans** (a
  \`parentId\` that doesn't exist in the input), which are treated as roots.
- Roots and every \`replies\` array are sorted by \`createdAt\` ascending.
- The input array can be in any order.

## Running tests

\`\`\`
npm test
\`\`\`

Visible cases show expected vs actual; hidden cases only report pass/fail.
Aim for a solution that stays efficient on large threads — be ready to
discuss its complexity.
`;

const INTERVIEWER_NOTES = `Reference approach: one pass to build a Map id -> node (spreading in replies: []), second pass to attach each node to its parent's replies (or roots if parentId is null/missing), then sort roots and each replies array by createdAt. O(n log n) from sorting; attaching is O(n).
Probe:
- Why a Map beats repeated array .find (O(n^2) trap — very common).
- Mutation discipline: did they mutate the input objects or copy? What breaks if the caller reuses the input?
- Orphan handling: how did they detect "parent not in input" (must check map membership, not just null).
- Sorting: sort once at the end vs insert-in-order; stability concerns with equal createdAt.
- Extension: how would they handle cycles in corrupt data, or streaming inserts into an existing tree (UI receiving new comments over a socket)?`;

export const commentTree: AlgorithmChallenge = {
  id: "comment-tree",
  kind: "algorithm",
  title: "Comment Thread Builder",
  archetype: "tree-building",
  difficulty: "junior",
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
