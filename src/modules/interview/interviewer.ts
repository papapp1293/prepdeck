import type { Challenge } from "@/lib/schema/challenge";
import type { InterviewTurn, TalkingPoint } from "@/lib/schema/report";
import { callLlm } from "@/lib/llm/client";
import { getLlmSettings } from "@/modules/settings/settings";

/**
 * The interview is a fixed plan of steps (so pacing is predictable and every
 * rubric area gets airtime) with LLM-crafted questions inside each step. The
 * model decides *what to ask and how to follow the candidate's answer* — the
 * state machine decides *what phase comes next*.
 */

export type InterviewPhase =
  | "opening"
  | "deep-dive"
  | "follow-up"
  | "tradeoffs"
  | "ai-usage"
  | "more-time"
  | "wrap";

export interface InterviewStep {
  phase: InterviewPhase;
  /** index into talkingPoints for deep-dive / follow-up steps */
  tpIndex?: number;
}

const MAX_DEEP_DIVE_POINTS = 4;
const FOLLOW_UP_POINTS = 2; // first N talking points get a follow-up question

export function buildInterviewPlan(points: TalkingPoint[]): InterviewStep[] {
  const steps: InterviewStep[] = [{ phase: "opening" }];
  points.slice(0, MAX_DEEP_DIVE_POINTS).forEach((_, index) => {
    steps.push({ phase: "deep-dive", tpIndex: index });
    if (index < FOLLOW_UP_POINTS) {
      steps.push({ phase: "follow-up", tpIndex: index });
    }
  });
  steps.push({ phase: "tradeoffs" });
  steps.push({ phase: "ai-usage" });
  steps.push({ phase: "more-time" });
  steps.push({ phase: "wrap" });
  return steps;
}

const PHASE_INSTRUCTIONS: Record<InterviewPhase, string> = {
  opening:
    "Open the interview. Briefly greet the candidate, then ask them to walk you through their overall approach and how they prioritized the 90 minutes. One question only.",
  "deep-dive":
    "Ask ONE specific question about the given talking point. Reference the actual file (and roughly where in it) so the candidate knows what you're looking at. Use one of the prepared probes or a sharper question of your own based on the claim.",
  "follow-up":
    "The candidate just answered a question about this talking point. Push ONE level deeper based on their actual answer: if they were vague, ask for specifics; if they were specific, test the boundary (edge cases, scale, alternatives). One question only.",
  tradeoffs:
    "Ask ONE question about tradeoffs: a decision they made where a reasonable engineer would have chosen differently. Ask why their choice, and what would change their mind.",
  "ai-usage":
    "Ask ONE question about how they used AI tools during the challenge: where AI helped, where it got in the way, and how they verified generated code. This mirrors the real evaluation.",
  "more-time":
    "Ask ONE question: what they would do with another few hours, and what they deliberately cut. Listen for prioritization reasoning.",
  wrap: "Close the interview warmly in 2-3 sentences. Thank them, tell them a graded report is coming. Do NOT ask another question.",
};

function interviewerSystem(challenge: Challenge, points: TalkingPoint[]): string {
  const pointsBlock = points
    .map(
      (point, index) =>
        `${index + 1}. [${point.file}:${point.startLine}-${point.endLine}] ${point.title} — ${point.claim}\n   prepared probes: ${point.probes.join(" | ")}`,
    )
    .join("\n");
  return `You are a senior frontend engineer conducting a 45-minute follow-up call about a take-home challenge. You are rigorous but friendly: you want the candidate to show depth, not to trap them. Keep each message short — one focused question, at most 3 sentences of setup.

# Challenge
${challenge.title} (${challenge.archetype}, ${challenge.durationMinutes} min)

# Brief (what the candidate was asked to build)
${challenge.readme.slice(0, 3000)}

# Talking points extracted from their actual submission
${pointsBlock}

# Private interviewer notes for this challenge
${challenge.interviewerNotes}

Never invent code the candidate didn't write — only reference the talking points above. Never answer your own questions. Address the candidate as "you".`;
}

export async function nextInterviewerMessage(options: {
  challenge: Challenge;
  talkingPoints: TalkingPoint[];
  transcript: InterviewTurn[];
  step: InterviewStep;
}): Promise<string> {
  const { challenge, talkingPoints, transcript, step } = options;
  const settings = getLlmSettings();
  if (settings.provider !== "anthropic") {
    return mockInterviewerMessage(step, talkingPoints);
  }

  const point = step.tpIndex !== undefined ? talkingPoints[step.tpIndex] : null;
  const instruction =
    PHASE_INSTRUCTIONS[step.phase] +
    (point
      ? `\n\nCurrent talking point: [${point.file}:${point.startLine}-${point.endLine}] ${point.title} — ${point.claim}\nPrepared probes: ${point.probes.join(" | ")}`
      : "");

  const messages = transcript.map((turn) => ({
    role: (turn.role === "interviewer" ? "assistant" : "user") as
      | "assistant"
      | "user",
    content: turn.content,
  }));
  // The phase instruction rides in as the latest user message so the model
  // always knows what kind of question comes next.
  messages.push({
    role: "user",
    content: `[interview control — not the candidate speaking]\n${instruction}`,
  });

  return callLlm({
    system: interviewerSystem(challenge, talkingPoints),
    messages,
    maxTokens: 500,
    temperature: 0.7,
  });
}

/** Canned but context-aware questions so mock mode is a real rehearsal. */
export function mockInterviewerMessage(
  step: InterviewStep,
  points: TalkingPoint[],
): string {
  const point = step.tpIndex !== undefined ? points[step.tpIndex] : null;
  switch (step.phase) {
    case "opening":
      return "Thanks for taking the time — I've read through your submission. To start: walk me through your overall approach. How did you break down the brief, and how did you decide where the 90 minutes went?";
    case "deep-dive":
      return point
        ? `Let's look at ${point.file} (around lines ${point.startLine}–${point.endLine}). ${point.probes[0]}`
        : "Let's dig into your main component. How is it structured, and why?";
    case "follow-up":
      return point
        ? `Staying on ${point.file}: ${point.probes[1] ?? "what edge cases does that handling miss, and how would you find out in production?"}`
        : "Can you go one level deeper on that — what breaks first as the data grows?";
    case "tradeoffs":
      return "Pick one decision in your solution where a reasonable engineer would have gone the other way. Why did you choose what you chose, and what evidence would change your mind?";
    case "ai-usage":
      return "How did you use AI tools during the challenge — where did they genuinely help, where did they get in the way, and how did you verify what they produced?";
    case "more-time":
      return "If you had three more hours, what would you build next — and just as importantly, what did you deliberately cut to ship in 90 minutes?";
    case "wrap":
      return "That's everything from me — thanks, this was a good conversation. I'll write up a graded report with per-dimension feedback now. Take a breath, then go read it.";
  }
}
