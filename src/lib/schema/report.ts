import { z } from "zod";

/**
 * Interview artifacts. TalkingPoints and the final report are produced by LLM
 * passes, so both are zod-validated before anything is stored or rendered.
 */

export const TalkingPointSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  /** What the analyzer observed, stated as a reviewable claim. */
  claim: z.string().min(1),
  /** Citation into the candidate's actual submission — verified before use. */
  file: z.string().min(1),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  /** Questions an interviewer could ask to probe this point. */
  probes: z.array(z.string().min(1)).min(1),
});
export type TalkingPoint = z.infer<typeof TalkingPointSchema>;

export const TalkingPointsResponseSchema = z.object({
  talkingPoints: z.array(TalkingPointSchema).min(1).max(10),
});

export const InterviewTurnSchema = z.object({
  role: z.enum(["interviewer", "candidate"]),
  content: z.string(),
  phase: z.string(),
  at: z.number(),
});
export type InterviewTurn = z.infer<typeof InterviewTurnSchema>;

export const DimensionScoreSchema = z.object({
  dimensionId: z.string().min(1),
  score: z.number().int().min(1).max(5),
  /** Quoted evidence from the transcript supporting the score. */
  evidence: z.string(),
  /** For weak dimensions: what a stronger answer sounds like. */
  betterAnswer: z.string().optional(),
});
export type DimensionScore = z.infer<typeof DimensionScoreSchema>;

export const GradingResponseSchema = z.object({
  scores: z.array(DimensionScoreSchema).min(1),
  overall: z.object({
    strengths: z.array(z.string()).min(1),
    gaps: z.array(z.string()),
    nextSteps: z.array(z.string()).min(1),
  }),
});
export type GradingResponse = z.infer<typeof GradingResponseSchema>;

export interface InterviewReport {
  sessionId: string;
  challengeId: string;
  createdAt: number;
  talkingPoints: TalkingPoint[];
  transcript: InterviewTurn[];
  /** Present once grading has run. */
  scores?: DimensionScore[];
  overall?: {
    /** Weighted 0–100. */
    score: number;
    strengths: string[];
    gaps: string[];
    nextSteps: string[];
  };
}

/** Weighted aggregate: 1–5 per dimension -> 0–100 overall. */
export function aggregateScore(
  scores: { dimensionId: string; score: number }[],
  rubric: { id: string; weight: number }[],
): number {
  let total = 0;
  let weightSum = 0;
  for (const s of scores) {
    const dim = rubric.find((r) => r.id === s.dimensionId);
    const weight = dim?.weight ?? 1;
    total += ((s.score - 1) / 4) * weight;
    weightSum += weight;
  }
  if (weightSum === 0) return 0;
  return Math.round((total / weightSum) * 100);
}
