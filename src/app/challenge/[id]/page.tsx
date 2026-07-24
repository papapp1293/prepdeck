"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Challenge } from "@/lib/schema/challenge";
import type { Session } from "@/lib/schema/session";
import { challengeRepo, sessionRepo } from "@/modules/storage/repos";

/**
 * Pre-brief screen — mirrors the moment before you click "Start" on the real
 * platform: instructions visible, rules explicit, clock not yet running.
 */
export default function ChallengeBrief() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [missing, setMissing] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    void (async () => {
      const loaded = await challengeRepo.get(params.id);
      if (!loaded) {
        setMissing(true);
        return;
      }
      setChallenge(loaded);
      setActiveSession(
        (await sessionRepo.findActiveForChallenge(loaded.id)) ?? null,
      );
    })();
  }, [params.id]);

  const start = async () => {
    if (!challenge || starting) return;
    setStarting(true);
    const session = await sessionRepo.start(
      challenge.id,
      challenge.durationMinutes,
    );
    router.push(`/session/${session.id}`);
  };

  if (missing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-sm text-red-400">Challenge not found.</p>
        <Link href="/" className="text-sm text-sky-400 underline">
          Back to dashboard
        </Link>
      </div>
    );
  }
  if (!challenge) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-zinc-500">
        Loading…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <Link href="/" className="text-xs text-zinc-500 hover:text-zinc-300">
        ← All challenges
      </Link>
      <div className="mt-3 flex items-center gap-3">
        <h1 className="text-xl font-semibold text-zinc-50">
          {challenge.title}
        </h1>
        <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] uppercase tracking-wide text-zinc-400">
          {challenge.kind === "project" ? "build challenge" : "algorithm"}
        </span>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        {challenge.archetype} · {challenge.difficulty} ·{" "}
        {challenge.durationMinutes} minutes
      </p>

      <div className="mt-6 rounded-xl border border-amber-900/60 bg-amber-950/30 p-4 text-sm text-amber-200">
        <p className="font-semibold">Before you start</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-amber-200/90">
          <li>
            You'll have <strong>{challenge.durationMinutes} minutes</strong>.
            The timer starts when you click Start and{" "}
            <strong>keeps counting even if you close the tab</strong> — plan to
            finish in one sitting.
          </li>
          <li>
            Your workspace runs entirely in this browser tab: full editor,
            terminal, {challenge.kind === "project" && "dependency installs, "}
            and {challenge.kind === "project" ? "a live preview" : "a test runner"}.
          </li>
          <li>
            When you submit (or time runs out), your work is snapshotted and a
            mock interviewer will question you about it — the way a real
            follow-up call works.
          </li>
        </ul>
      </div>

      <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-5">
        <h2 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
          Challenge instructions
        </h2>
        <div className="prose-pane mt-2">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {challenge.readme}
          </ReactMarkdown>
        </div>
      </div>

      <div className="mt-8 flex items-center gap-4">
        {activeSession ? (
          <>
            <Link
              href={`/session/${activeSession.id}`}
              className="rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              Resume active session →
            </Link>
            <span className="text-xs text-zinc-500">
              You already have a session running for this challenge — the
              clock is ticking.
            </span>
          </>
        ) : (
          <>
            <button
              onClick={() => void start()}
              disabled={starting}
              className="rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {starting ? "Starting…" : `Start — ${challenge.durationMinutes} min timer begins`}
            </button>
            <span className="text-xs text-zinc-500">No pause button. Ready?</span>
          </>
        )}
      </div>
    </div>
  );
}
