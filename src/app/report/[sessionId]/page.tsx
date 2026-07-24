"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Challenge, RubricDimension } from "@/lib/schema/challenge";
import type { InterviewReport } from "@/lib/schema/report";
import { challengeRepo, reportRepo } from "@/modules/storage/repos";
import { getLlmSettings } from "@/modules/settings/settings";

export default function ReportPage() {
  const params = useParams<{ sessionId: string }>();
  const [report, setReport] = useState<InterviewReport | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [missing, setMissing] = useState(false);
  const [mockMode, setMockMode] = useState(false);

  useEffect(() => {
    setMockMode(getLlmSettings().provider === "mock");
    void (async () => {
      const loaded = await reportRepo.get(params.sessionId);
      if (!loaded || !loaded.overall) {
        setMissing(true);
        return;
      }
      setReport(loaded);
      setChallenge((await challengeRepo.get(loaded.challengeId)) ?? null);
    })();
  }, [params.sessionId]);

  if (missing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-sm text-zinc-400">
          No graded report for this session yet.
        </p>
        <Link
          href={`/interview/${params.sessionId}`}
          className="text-sm text-sky-400 underline"
        >
          Run the interview first →
        </Link>
      </div>
    );
  }
  if (!report?.overall) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-zinc-500">
        Loading report…
      </div>
    );
  }

  const rubricById = new Map<string, RubricDimension>(
    (challenge?.rubric ?? []).map((d) => [d.id, d]),
  );

  const exportMarkdown = () => {
    const lines: string[] = [
      `# Interview report — ${challenge?.title ?? report.challengeId}`,
      ``,
      `Overall: **${report.overall!.score}/100**`,
      ``,
      `## Dimension scores`,
      ...(report.scores ?? []).map((s) => {
        const dim = rubricById.get(s.dimensionId);
        return `- **${dim?.label ?? s.dimensionId}**: ${s.score}/5 — ${s.evidence}${
          s.betterAnswer ? `\n  - Stronger answer: ${s.betterAnswer}` : ""
        }`;
      }),
      ``,
      `## Strengths`,
      ...report.overall!.strengths.map((s) => `- ${s}`),
      ``,
      `## Gaps`,
      ...report.overall!.gaps.map((g) => `- ${g}`),
      ``,
      `## Next steps`,
      ...report.overall!.nextSteps.map((n) => `- ${n}`),
      ``,
      `## Transcript`,
      ...report.transcript.map(
        (t) => `**${t.role === "interviewer" ? "Interviewer" : "Candidate"}:** ${t.content}\n`,
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `interview-report-${report.sessionId.slice(0, 8)}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const scoreTone = (score: number) =>
    score >= 4
      ? "bg-emerald-500"
      : score === 3
        ? "bg-sky-500"
        : "bg-amber-500";

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/" className="text-xs text-zinc-500 hover:text-zinc-300">
            ← Dashboard
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-zinc-50">
            Interview report
          </h1>
          <p className="text-sm text-zinc-500">
            {challenge?.title ?? report.challengeId} ·{" "}
            {new Date(report.createdAt).toLocaleString()}
          </p>
        </div>
        <button
          onClick={exportMarkdown}
          className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:border-zinc-500"
        >
          ⬇ Export markdown
        </button>
      </div>

      {mockMode && (
        <p className="mt-4 rounded-lg border border-amber-900/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-300">
          Graded in mock mode — scores come from transparent heuristics, not a
          real evaluation. Switch the provider to Claude in Settings and re-run
          the interview for question-specific grading.
        </p>
      )}

      {/* overall */}
      <div className="mt-6 flex items-center gap-6 rounded-xl border border-zinc-800 bg-zinc-900 p-6">
        <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-full border-4 border-emerald-600 bg-zinc-950">
          <span className="text-2xl font-bold text-zinc-50">
            {report.overall.score}
          </span>
          <span className="text-[10px] text-zinc-500">/100</span>
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-zinc-100">
            Weighted overall
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Aggregated from the per-dimension scores below using the
            challenge's rubric weights. Treat trends across sessions as the
            signal, not any single number.
          </p>
        </div>
      </div>

      {/* dimensions */}
      <section className="mt-8">
        <h2 className="text-base font-semibold text-zinc-100">
          Dimension scores
        </h2>
        <div className="mt-4 space-y-4">
          {(report.scores ?? []).map((score) => {
            const dim = rubricById.get(score.dimensionId);
            return (
              <div
                key={score.dimensionId}
                className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-medium text-zinc-100">
                      {dim?.label ?? score.dimensionId}
                    </h3>
                    {dim && (
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {dim.description}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-lg text-zinc-100">
                    {score.score}
                    <span className="text-xs text-zinc-500">/5</span>
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full ${scoreTone(score.score)}`}
                    style={{ width: `${(score.score / 5) * 100}%` }}
                  />
                </div>
                <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                  <span className="font-medium text-zinc-300">Evidence: </span>
                  {score.evidence}
                </p>
                {score.betterAnswer && (
                  <p className="mt-2 rounded-lg bg-zinc-950 px-3 py-2 text-xs leading-relaxed text-sky-200/90">
                    <span className="font-medium text-sky-300">
                      What stronger sounds like:{" "}
                    </span>
                    {score.betterAnswer}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* strengths / gaps / next steps */}
      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <SummaryCard
          title="Strengths"
          tone="text-emerald-300"
          items={report.overall.strengths}
        />
        <SummaryCard
          title="Gaps"
          tone="text-amber-300"
          items={report.overall.gaps}
        />
        <SummaryCard
          title="Next steps"
          tone="text-sky-300"
          items={report.overall.nextSteps}
        />
      </section>

      {/* talking points */}
      <section className="mt-8">
        <h2 className="text-base font-semibold text-zinc-100">
          What the interviewer keyed on
        </h2>
        <div className="mt-3 space-y-2">
          {report.talkingPoints.map((point) => (
            <div
              key={point.id}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3"
            >
              <p className="text-xs font-medium text-zinc-200">
                {point.title}{" "}
                <span className="ml-1 font-mono text-[10px] text-zinc-500">
                  {point.file}:{point.startLine}–{point.endLine}
                </span>
              </p>
              <p className="mt-1 text-xs text-zinc-400">{point.claim}</p>
            </div>
          ))}
        </div>
      </section>

      {/* transcript */}
      <details className="mt-8 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        <summary className="cursor-pointer text-sm font-medium text-zinc-200">
          Full transcript ({report.transcript.length} turns)
        </summary>
        <div className="mt-3 space-y-3">
          {report.transcript.map((turn, index) => (
            <p key={index} className="text-xs leading-relaxed text-zinc-400">
              <span
                className={
                  turn.role === "interviewer"
                    ? "font-semibold text-zinc-200"
                    : "font-semibold text-emerald-300"
                }
              >
                {turn.role === "interviewer" ? "Interviewer" : "You"}:
              </span>{" "}
              {turn.content}
            </p>
          ))}
        </div>
      </details>
    </div>
  );
}

function SummaryCard({
  title,
  tone,
  items,
}: {
  title: string;
  tone: string;
  items: string[];
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <h3 className={`text-xs font-semibold uppercase tracking-wide ${tone}`}>
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-zinc-500">Nothing flagged.</p>
      ) : (
        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-zinc-300">
          {items.map((item, index) => (
            <li key={index}>• {item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
