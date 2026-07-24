"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Challenge } from "@/lib/schema/challenge";
import type { Session } from "@/lib/schema/session";
import type { InterviewReport } from "@/lib/schema/report";
import { challengeRepo, sessionRepo, reportRepo } from "@/modules/storage/repos";
import { generateChallenge, type GenerateOptions } from "@/modules/challenges/generator";

const KIND_LABEL: Record<Challenge["kind"], string> = {
  project: "Build challenge",
  algorithm: "Algorithm (OA)",
};

export default function Dashboard() {
  const router = useRouter();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [reports, setReports] = useState<InterviewReport[]>([]);
  const [showGenerator, setShowGenerator] = useState(false);

  const refresh = () => {
    void challengeRepo.getAll().then(setChallenges);
    void sessionRepo.getAll().then(setSessions);
    void reportRepo.getAll().then(setReports);
  };
  useEffect(refresh, []);

  const challengeById = new Map(challenges.map((c) => [c.id, c]));
  const reportBySession = new Map(reports.map((r) => [r.sessionId, r]));

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      {/* hero */}
      <section className="rounded-2xl border border-zinc-800 bg-gradient-to-br from-zinc-900 to-zinc-950 p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
          Practice the take-home <span className="text-emerald-400">and</span>{" "}
          the conversation after it.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400">
          A HackerRank-style IDE in your browser — real editor, real{" "}
          <code className="rounded bg-zinc-800 px-1 text-xs">npm install</code>
          , real dev server, real 90-minute clock. When you submit, an AI
          interviewer reads your diff, asks about your decisions, and grades
          how you explain them.
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-zinc-500">
          <span>1 · Pick or generate a challenge</span>
          <span>2 · Build under the clock</span>
          <span>3 · Defend your work in a mock interview</span>
          <span>4 · Get a graded report</span>
        </div>
      </section>

      {/* challenges */}
      <section className="mt-10">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-zinc-100">Challenges</h2>
          <button
            onClick={() => setShowGenerator(true)}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
          >
            + Generate with AI
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {challenges.map((challenge) => (
            <Link
              key={challenge.id}
              href={`/challenge/${challenge.id}`}
              className="group rounded-xl border border-zinc-800 bg-zinc-900 p-4 transition hover:border-emerald-700"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
                    challenge.kind === "project"
                      ? "bg-emerald-950 text-emerald-400"
                      : "bg-sky-950 text-sky-400"
                  }`}
                >
                  {KIND_LABEL[challenge.kind]}
                </span>
                {challenge.source === "generated" && (
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                    generated
                  </span>
                )}
              </div>
              <h3 className="mt-2 text-sm font-semibold text-zinc-100 group-hover:text-emerald-300">
                {challenge.title}
              </h3>
              <p className="mt-1 text-xs text-zinc-500">
                {challenge.archetype} · {challenge.difficulty} ·{" "}
                {challenge.durationMinutes} min
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* sessions */}
      <section className="mt-10">
        <h2 className="text-base font-semibold text-zinc-100">
          Sessions & reports
        </h2>
        {sessions.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">
            No sessions yet — pick a challenge above to start one.
          </p>
        ) : (
          <div className="mt-4 overflow-hidden rounded-xl border border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-900 text-zinc-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Challenge</th>
                  <th className="px-4 py-2.5 font-medium">Started</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Score</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800 bg-zinc-950">
                {sessions.map((session) => {
                  const challenge = challengeById.get(session.challengeId);
                  const report = reportBySession.get(session.id);
                  return (
                    <tr key={session.id}>
                      <td className="px-4 py-2.5 text-zinc-200">
                        {challenge?.title ?? session.challengeId}
                      </td>
                      <td className="px-4 py-2.5 text-zinc-500">
                        {new Date(session.startedAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={
                            session.status === "active"
                              ? "text-emerald-400"
                              : session.status === "submitted"
                                ? "text-sky-400"
                                : "text-amber-400"
                          }
                        >
                          {session.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-300">
                        {report?.overall ? `${report.overall.score}/100` : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span className="inline-flex gap-3">
                          {session.status === "active" && (
                            <Link
                              href={`/session/${session.id}`}
                              className="text-emerald-400 hover:underline"
                            >
                              Resume
                            </Link>
                          )}
                          {session.status !== "active" && (
                            <>
                              <Link
                                href={`/session/${session.id}`}
                                className="text-zinc-400 hover:underline"
                              >
                                Workspace
                              </Link>
                              {report?.overall ? (
                                <Link
                                  href={`/report/${session.id}`}
                                  className="text-sky-400 hover:underline"
                                >
                                  Report
                                </Link>
                              ) : (
                                <Link
                                  href={`/interview/${session.id}`}
                                  className="text-emerald-400 hover:underline"
                                >
                                  Interview
                                </Link>
                              )}
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showGenerator && (
        <GeneratorDialog
          onClose={() => setShowGenerator(false)}
          onGenerated={(id) => router.push(`/challenge/${id}`)}
        />
      )}
    </div>
  );
}

function GeneratorDialog({
  onClose,
  onGenerated,
}: {
  onClose: () => void;
  onGenerated: (challengeId: string) => void;
}) {
  const [options, setOptions] = useState<GenerateOptions>({
    archetype: "data-table",
    difficulty: "mid",
    theme: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const challenge = await generateChallenge(options);
      await challengeRepo.save(challenge);
      onGenerated(challenge.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-sm font-semibold text-zinc-100">
          Generate a challenge
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          A new 90-minute build challenge on the fixed React + TS template. In
          mock mode this reruns a library challenge; with Claude it generates a
          novel brief, dataset, and interviewer notes.
        </p>

        <label className="mt-4 block text-xs font-medium text-zinc-300">
          Archetype
          <select
            value={options.archetype}
            onChange={(e) =>
              setOptions({
                ...options,
                archetype: e.target.value as GenerateOptions["archetype"],
              })
            }
            className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm text-zinc-100"
          >
            <option value="data-table">Data table / filtering UI</option>
            <option value="metrics-dashboard">Metrics dashboard</option>
            <option value="master-detail">Master–detail workflow</option>
          </select>
        </label>

        <label className="mt-3 block text-xs font-medium text-zinc-300">
          Difficulty
          <select
            value={options.difficulty}
            onChange={(e) =>
              setOptions({
                ...options,
                difficulty: e.target.value as GenerateOptions["difficulty"],
              })
            }
            className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm text-zinc-100"
          >
            <option value="junior">Junior</option>
            <option value="mid">Mid</option>
            <option value="senior">Senior</option>
          </select>
        </label>

        <label className="mt-3 block text-xs font-medium text-zinc-300">
          Theme / domain
          <input
            value={options.theme}
            onChange={(e) => setOptions({ ...options, theme: e.target.value })}
            placeholder="e.g. shipping logistics, hospital ops, energy grid"
            className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm text-zinc-100"
          />
        </label>

        {error && <p className="mt-3 text-xs text-red-400">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={busy}
            className="rounded-md px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200"
          >
            Cancel
          </button>
          <button
            onClick={() => void generate()}
            disabled={busy}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {busy ? "Generating…" : "Generate"}
          </button>
        </div>
      </div>
    </div>
  );
}
