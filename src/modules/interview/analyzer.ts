import type { Challenge } from "@/lib/schema/challenge";
import type { TelemetryEvent } from "@/lib/schema/session";
import {
  TalkingPointsResponseSchema,
  type TalkingPoint,
} from "@/lib/schema/report";
import { diffFileMaps, type FileChange } from "@/lib/diff";
import { callLlmJson } from "@/lib/llm/client";
import { getLlmSettings } from "@/modules/settings/settings";

/** Cap what we send to the model — a huge diff means the summary got pasted in. */
const MAX_DIFF_CHARS = 60_000;
const MAX_POINTS = 6;

export interface SubmissionContext {
  changes: FileChange[];
  diffText: string;
  addedDependencies: string[];
  telemetrySummary: string;
}

export function buildSubmissionContext(
  starterFiles: Record<string, string>,
  finalFiles: Record<string, string>,
  telemetry: TelemetryEvent[],
): SubmissionContext {
  const changes = diffFileMaps(starterFiles, finalFiles);

  let diffText = changes
    .map((c) => c.diff)
    .join("\n")
    .slice(0, MAX_DIFF_CHARS);
  if (diffText.length === 0) diffText = "(no changes from the starter)";

  const addedDependencies = findAddedDependencies(starterFiles, finalFiles);

  const counts = new Map<string, number>();
  for (const event of telemetry) {
    counts.set(event.type, (counts.get(event.type) ?? 0) + 1);
  }
  const telemetrySummary =
    [...counts.entries()].map(([type, n]) => `${type}: ${n}`).join(", ") ||
    "none recorded";

  return { changes, diffText, addedDependencies, telemetrySummary };
}

function findAddedDependencies(
  starterFiles: Record<string, string>,
  finalFiles: Record<string, string>,
): string[] {
  try {
    const before = JSON.parse(starterFiles["package.json"] ?? "{}") as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const after = JSON.parse(finalFiles["package.json"] ?? "{}") as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const beforeDeps = new Set([
      ...Object.keys(before.dependencies ?? {}),
      ...Object.keys(before.devDependencies ?? {}),
    ]);
    return [
      ...Object.keys(after.dependencies ?? {}),
      ...Object.keys(after.devDependencies ?? {}),
    ].filter((dep) => !beforeDeps.has(dep));
  } catch {
    return [];
  }
}

/**
 * Hallucination guard: every talking point must cite a file that exists in
 * the submission, with a line range inside the file. Ranges get clamped;
 * points citing nonexistent files are dropped entirely.
 */
export function verifyCitations(
  points: TalkingPoint[],
  finalFiles: Record<string, string>,
): TalkingPoint[] {
  const verified: TalkingPoint[] = [];
  for (const point of points) {
    const content = finalFiles[point.file];
    if (content === undefined) continue;
    const lineCount = content.split("\n").length;
    const startLine = Math.min(Math.max(1, point.startLine), lineCount);
    const endLine = Math.min(Math.max(startLine, point.endLine), lineCount);
    verified.push({ ...point, startLine, endLine });
  }
  return verified;
}

const ANALYZER_SYSTEM = `You are a senior frontend engineer preparing to interview a candidate about their take-home submission. You will receive the challenge brief, private interviewer notes, and the candidate's diff vs. the starter template.

Extract 4-6 talking points worth discussing in a 45-minute call. Each must be grounded in the actual code — cite the file and line range (line numbers refer to the FINAL file content, not diff positions). Cover a mix of: architectural/state-management decisions, UX decisions visible in code, robustness (loading/error/edge handling), anything suspicious (copy-paste sprawl, dead code, unused deps), and notable omissions relative to the brief.

Respond with ONLY JSON:
{"talkingPoints": [{"id": "tp-1", "title": "...", "claim": "what you observed, one or two sentences", "file": "src/App.tsx", "startLine": 10, "endLine": 42, "probes": ["question 1", "question 2"]}]}`;

export async function analyzeSubmission(options: {
  challenge: Challenge;
  starterFiles: Record<string, string>;
  finalFiles: Record<string, string>;
  telemetry: TelemetryEvent[];
}): Promise<TalkingPoint[]> {
  const { challenge, starterFiles, finalFiles, telemetry } = options;
  const context = buildSubmissionContext(starterFiles, finalFiles, telemetry);

  const settings = getLlmSettings();
  if (settings.provider !== "anthropic") {
    return mockAnalyze(context, finalFiles);
  }

  const response = await callLlmJson(TalkingPointsResponseSchema, {
    system: ANALYZER_SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          `# Challenge brief\n${challenge.readme}`,
          `# Interviewer notes (private)\n${challenge.interviewerNotes}`,
          `# Added dependencies\n${context.addedDependencies.join(", ") || "none"}`,
          `# Session telemetry\n${context.telemetrySummary}`,
          `# Diff vs starter\n${context.diffText}`,
        ].join("\n\n"),
      },
    ],
    maxTokens: 4000,
    temperature: 0.4,
  });

  const verified = verifyCitations(
    response.talkingPoints.slice(0, MAX_POINTS),
    finalFiles,
  );
  if (verified.length > 0) return verified;
  // All citations were bogus — fall back rather than interviewing on nothing.
  return mockAnalyze(context, finalFiles);
}

/**
 * Deterministic analysis for mock mode: build talking points from the shape
 * of the diff itself. Less insightful than the LLM, but honest — every point
 * refers to real changed files.
 */
export function mockAnalyze(
  context: SubmissionContext,
  finalFiles: Record<string, string>,
): TalkingPoint[] {
  const changedSourceFiles = context.changes
    .filter(
      (change) =>
        change.status !== "deleted" &&
        /\.(tsx?|jsx?|mjs|css)$/.test(change.path),
    )
    .slice(0, 4);

  const points: TalkingPoint[] = changedSourceFiles.map((change, index) => {
    const content = finalFiles[change.path] ?? "";
    const lineCount = Math.max(1, content.split("\n").length);
    return {
      id: `tp-${index + 1}`,
      title:
        change.status === "added"
          ? `New module: ${change.path}`
          : `Changes in ${change.path}`,
      claim:
        change.status === "added"
          ? `You introduced ${change.path} as a new file. I want to understand its responsibility and why it earned its own module.`
          : `You modified ${change.path} substantially relative to the starter.`,
      file: change.path,
      startLine: 1,
      endLine: Math.min(lineCount, 40),
      probes: [
        `Walk me through the structure of ${change.path} — what is it responsible for, and what deliberately lives elsewhere?`,
        `What would you refactor in ${change.path} if this became a long-lived production file?`,
      ],
    };
  });

  if (points.length === 0) {
    const anyFile = Object.keys(finalFiles).find((p) => /\.(tsx?|jsx?)$/.test(p));
    points.push({
      id: "tp-1",
      title: "Starting point walkthrough",
      claim: "The submission is close to the starter — let's talk about intent.",
      file: anyFile ?? Object.keys(finalFiles)[0] ?? "src/App.tsx",
      startLine: 1,
      endLine: 10,
      probes: [
        "Walk me through what you planned and where the time went.",
        "If you restarted right now, what would you do in the first 15 minutes?",
      ],
    });
  }

  if (context.addedDependencies.length > 0) {
    points.push({
      id: `tp-${points.length + 1}`,
      title: "Dependency choices",
      claim: `You added ${context.addedDependencies.join(", ")} to the project.`,
      file: "package.json",
      startLine: 1,
      endLine: Math.max(
        1,
        (finalFiles["package.json"] ?? "").split("\n").length,
      ),
      probes: [
        "What did each added dependency buy you, and what was the cost?",
        "Which of them would you defend in a production code review?",
      ],
    });
  }

  return points.slice(0, MAX_POINTS);
}
