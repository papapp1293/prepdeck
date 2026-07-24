import type { Challenge } from "@/lib/schema/challenge";
import {
  GradingResponseSchema,
  aggregateScore,
  type GradingResponse,
  type InterviewTurn,
  type TalkingPoint,
} from "@/lib/schema/report";
import { callLlmJson } from "@/lib/llm/client";
import { getLlmSettings } from "@/modules/settings/settings";

const GRADER_SYSTEM = `You grade mock-interview performance for frontend take-home follow-up calls. You will receive the challenge, its rubric, the talking points, and the full transcript.

Score EVERY rubric dimension 1-5 using these anchors:
- 1: could not engage with the topic; vague, wrong, or defensive.
- 2: surface-level; restates what the code does without why. Example answer at level 2: "I used useState because that's how you store data in React."
- 3: solid; explains the decision and one real consideration, but doesn't explore boundaries or alternatives unprompted.
- 4: strong; explains the why, names the tradeoff, and knows where the approach breaks.
- 5: exceptional; reasons from user/product needs to technical choices, volunteers limits and alternatives, and is honest about what they don't know. Example answer at level 5: "I kept filter state in one object so the derivation stays a single memoized pass — with 60 rows the memo is arguably overkill, but it keeps the invariant obvious. Past ~10k rows I'd move filtering server-side because sorting dominates, and the URL should own this state anyway for shareability."

Rules:
- Evidence for each score must QUOTE the candidate's actual words from the transcript (short quotes).
- For any dimension scored 3 or below, include "betterAnswer": one concrete example of what a stronger answer would have sounded like for one of the questions actually asked.
- Judge only what's in the transcript. Unasked/unanswered dimensions score on whatever indirect evidence exists; note thin evidence in the evidence field.
- Be calibrated, not kind: a 3 is a normal decent answer. 5s are rare.

Respond with ONLY JSON:
{"scores": [{"dimensionId": "...", "score": 3, "evidence": "\\"...\\"", "betterAnswer": "..."}], "overall": {"strengths": ["..."], "gaps": ["..."], "nextSteps": ["..."]}}`;

export async function gradeInterview(options: {
  challenge: Challenge;
  talkingPoints: TalkingPoint[];
  transcript: InterviewTurn[];
}): Promise<GradingResponse & { overallScore: number }> {
  const { challenge, talkingPoints, transcript } = options;
  const settings = getLlmSettings();

  const grading =
    settings.provider === "anthropic"
      ? await gradeWithLlm(challenge, talkingPoints, transcript)
      : mockGrade(challenge, transcript);

  // Ensure every rubric dimension is present; fill gaps neutrally.
  const covered = new Set(grading.scores.map((s) => s.dimensionId));
  for (const dimension of challenge.rubric) {
    if (!covered.has(dimension.id)) {
      grading.scores.push({
        dimensionId: dimension.id,
        score: 3,
        evidence: "No direct evidence in the transcript for this dimension.",
      });
    }
  }
  // Drop scores for dimensions that don't exist in this rubric.
  const validIds = new Set(challenge.rubric.map((d) => d.id));
  grading.scores = grading.scores.filter((s) => validIds.has(s.dimensionId));

  return {
    ...grading,
    overallScore: aggregateScore(grading.scores, challenge.rubric),
  };
}

async function gradeWithLlm(
  challenge: Challenge,
  talkingPoints: TalkingPoint[],
  transcript: InterviewTurn[],
): Promise<GradingResponse> {
  const rubricBlock = challenge.rubric
    .map((d) => `- ${d.id} (weight ${d.weight}): ${d.label} — ${d.description}`)
    .join("\n");
  const transcriptBlock = transcript
    .map(
      (turn) =>
        `${turn.role === "interviewer" ? "INTERVIEWER" : "CANDIDATE"}: ${turn.content}`,
    )
    .join("\n\n");
  const pointsBlock = talkingPoints
    .map((p) => `- [${p.file}] ${p.title}: ${p.claim}`)
    .join("\n");

  return callLlmJson(GradingResponseSchema, {
    system: GRADER_SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          `# Challenge\n${challenge.title}\n\n${challenge.readme.slice(0, 2000)}`,
          `# Rubric\n${rubricBlock}`,
          `# Talking points discussed\n${pointsBlock}`,
          `# Transcript\n${transcriptBlock}`,
        ].join("\n\n"),
      },
    ],
    maxTokens: 4000,
    temperature: 0,
  });
}

/**
 * Mock grading: transparent heuristics on the candidate's answers (length,
 * hedging, mention of tradeoffs/users/testing). Honest about being shallow —
 * the report labels mock-mode results.
 */
export function mockGrade(
  challenge: Challenge,
  transcript: InterviewTurn[],
): GradingResponse {
  const answers = transcript
    .filter((t) => t.role === "candidate")
    .map((t) => t.content);
  const totalWords = answers.join(" ").split(/\s+/).filter(Boolean).length;
  const avgWords = answers.length > 0 ? totalWords / answers.length : 0;
  const text = answers.join(" ").toLowerCase();

  const signals = {
    tradeoffs: /trade-?off|instead|alternative|chose .* over|versus|vs\b/.test(text),
    users: /user|on-call|analyst|staff|operator|reader|accessib/.test(text),
    limits: /wouldn'?t scale|breaks|limitation|edge case|fails? when|debt/.test(text),
    testing: /test|verify|check|validate/.test(text),
    honesty: /didn'?t get to|ran out|cut|skipped|not sure|i'?d need to/.test(text),
  };

  const base =
    avgWords < 8 ? 2 : avgWords < 25 ? 3 : avgWords < 60 ? 4 : 3; // rambling caps back to 3
  const bonus = Object.values(signals).filter(Boolean).length >= 3 ? 1 : 0;
  const score = Math.min(5, Math.max(1, base + bonus));

  const evidence =
    answers.length === 0
      ? "No candidate answers recorded."
      : `Average answer length ${Math.round(avgWords)} words. Signals detected: ${
          Object.entries(signals)
            .filter(([, v]) => v)
            .map(([k]) => k)
            .join(", ") || "none"
        }. (Mock-mode heuristic — switch to Claude for real evaluation.)`;

  return {
    scores: challenge.rubric.map((dimension) => ({
      dimensionId: dimension.id,
      score,
      evidence,
      betterAnswer:
        score <= 3
          ? "Strong answers connect the decision to the user need, name the tradeoff explicitly, and state where the approach stops working."
          : undefined,
    })),
    overall: {
      strengths:
        avgWords >= 25
          ? ["Engaged with every question at reasonable depth (by word count)."]
          : ["Completed the interview loop end-to-end."],
      gaps: [
        ...(signals.tradeoffs ? [] : ["No explicit tradeoff language detected — practice 'I chose X over Y because…' framing."]),
        ...(signals.users ? [] : ["Answers rarely referenced the end user — anchor technical choices to who they serve."]),
        ...(signals.limits ? [] : ["No discussion of where your approach breaks — volunteering limits reads as seniority."]),
      ],
      nextSteps: [
        "Re-run the interview with the Claude provider for question-specific grading with quoted evidence.",
        "Rehearse answers out loud — spoken pacing differs from written.",
        "For each file you changed, prepare one 'why' and one 'what would break' story.",
      ],
    },
  };
}
