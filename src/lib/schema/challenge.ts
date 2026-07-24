import { z } from "zod";

/**
 * Challenge schema — the contract between the challenge engine, the workbench
 * runner, and the interview engine. Everything (curated or LLM-generated) is
 * validated against this before it is ever mounted or rendered.
 */

export const RubricDimensionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().min(1),
  weight: z.number().positive(),
});
export type RubricDimension = z.infer<typeof RubricDimensionSchema>;

const FileMapSchema = z.record(z.string().min(1), z.string());

const ChallengeBaseSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  archetype: z.string().min(1),
  difficulty: z.enum(["junior", "mid", "senior"]),
  durationMinutes: z.number().int().positive(),
  /** Markdown shown in the instructions pane. */
  readme: z.string().min(1),
  rubric: z.array(RubricDimensionSchema).min(1),
  /**
   * Hidden from the candidate during the session: what a strong solution does,
   * common shortcuts, and seeds for interview questions.
   */
  interviewerNotes: z.string(),
  source: z.enum(["library", "generated"]),
});

export const ProjectChallengeSchema = ChallengeBaseSchema.extend({
  kind: z.literal("project"),
  /** Full starter workspace, path -> content. Mounted into the WebContainer. */
  starterFiles: FileMapSchema,
  devServer: z.object({
    command: z.string().min(1),
    port: z.number().int().positive(),
  }),
});
export type ProjectChallenge = z.infer<typeof ProjectChallengeSchema>;

export const TestCaseSchema = z.object({
  name: z.string().min(1),
  /** JSON-encoded array of arguments passed to the solution. */
  input: z.string(),
  /** JSON-encoded expected return value. */
  expected: z.string(),
  hidden: z.boolean(),
});
export type TestCase = z.infer<typeof TestCaseSchema>;

export const AlgorithmChallengeSchema = ChallengeBaseSchema.extend({
  kind: z.literal("algorithm"),
  starterFiles: FileMapSchema,
  /** File the candidate edits, e.g. "solution.js". */
  solutionEntry: z.string().min(1),
  /** Command the runner executes to judge, e.g. "node run-tests.mjs". */
  judgeCommand: z.string().min(1),
  testCases: z.array(TestCaseSchema).min(1),
});
export type AlgorithmChallenge = z.infer<typeof AlgorithmChallengeSchema>;

export const ChallengeSchema = z.discriminatedUnion("kind", [
  ProjectChallengeSchema,
  AlgorithmChallengeSchema,
]);
export type Challenge = z.infer<typeof ChallengeSchema>;
export type ChallengeKind = Challenge["kind"];

/** Standard rubric used by curated challenges (generated ones may vary). */
export const STANDARD_RUBRIC: RubricDimension[] = [
  {
    id: "ux-judgment",
    label: "UX judgment",
    description:
      "Prioritized the information that matters, sensible layout and hierarchy, quality of the resulting UI.",
    weight: 3,
  },
  {
    id: "code-structure",
    label: "Code structure",
    description:
      "Clean, readable, well-organized components and modules; sensible naming; no copy-paste sprawl.",
    weight: 3,
  },
  {
    id: "state-data",
    label: "State & data handling",
    description:
      "Appropriate state management for the scale of the problem; correct data flow; derived state instead of duplicated state.",
    weight: 2,
  },
  {
    id: "robustness",
    label: "Robustness",
    description:
      "Loading, error, and empty states; handles slow or failing APIs; edge cases in the data.",
    weight: 2,
  },
  {
    id: "tradeoffs",
    label: "Tradeoff reasoning",
    description:
      "Can articulate why this approach over alternatives, what was deliberately skipped, and what they'd do with more time.",
    weight: 3,
  },
  {
    id: "ai-usage",
    label: "AI tool judgment",
    description:
      "Used AI tools deliberately: knows where they helped, where they got in the way, and reviewed what was generated.",
    weight: 1,
  },
];
