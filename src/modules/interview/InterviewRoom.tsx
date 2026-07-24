"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Challenge } from "@/lib/schema/challenge";
import type { Session } from "@/lib/schema/session";
import type { InterviewReport, InterviewTurn } from "@/lib/schema/report";
import { challengeRepo, reportRepo, sessionRepo } from "@/modules/storage/repos";
import { loadSnapshotFiles } from "@/modules/storage/snapshots";
import { analyzeSubmission } from "./analyzer";
import {
  buildInterviewPlan,
  nextInterviewerMessage,
  type InterviewStep,
} from "./interviewer";
import { gradeInterview } from "./grader";
import { useSpeech } from "./useSpeech";

type Stage = "loading" | "no-submission" | "analyzing" | "chat" | "grading" | "error";

export default function InterviewRoom({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("loading");
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [report, setReport] = useState<InterviewReport | null>(null);
  const [plan, setPlan] = useState<InterviewStep[]>([]);
  const [thinking, setThinking] = useState(false);
  const [draft, setDraft] = useState("");
  const startedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const speech = useSpeech();

  const transcript = report?.transcript ?? [];
  const askedCount = transcript.filter((t) => t.role === "interviewer").length;
  const currentStep: InterviewStep | undefined = plan[askedCount];
  /** The question currently on the table (last one asked), for the header. */
  const currentQuestionStep: InterviewStep | undefined =
    askedCount > 0 ? plan[askedCount - 1] : undefined;
  const interviewOver =
    plan.length > 0 && askedCount >= plan.length && !thinking;

  // ---------- load + analyze ----------
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void (async () => {
      try {
        const loadedSession = await sessionRepo.get(sessionId);
        if (!loadedSession) {
          setError("Session not found.");
          setStage("error");
          return;
        }
        const loadedChallenge = await challengeRepo.get(
          loadedSession.challengeId,
        );
        if (!loadedChallenge) {
          setError("Challenge for this session no longer exists.");
          setStage("error");
          return;
        }
        setSession(loadedSession);
        setChallenge(loadedChallenge);

        if (loadedSession.status === "active") {
          setStage("no-submission");
          return;
        }

        const existing = await reportRepo.get(sessionId);
        if (existing?.overall) {
          // Already graded — go straight to the report.
          router.replace(`/report/${sessionId}`);
          return;
        }
        if (existing) {
          // Resume an interview in progress.
          setReport(existing);
          setPlan(buildInterviewPlan(existing.talkingPoints));
          setStage("chat");
          return;
        }

        // Fresh analysis.
        setStage("analyzing");
        const snapshot = sessionRepo.latestSnapshot(loadedSession);
        if (!snapshot) {
          setError("No snapshot found for this session.");
          setStage("error");
          return;
        }
        const finalFiles = await loadSnapshotFiles(snapshot);
        const talkingPoints = await analyzeSubmission({
          challenge: loadedChallenge,
          starterFiles: loadedChallenge.starterFiles,
          finalFiles,
          telemetry: loadedSession.telemetry,
        });
        const freshReport: InterviewReport = {
          sessionId,
          challengeId: loadedChallenge.id,
          createdAt: Date.now(),
          talkingPoints,
          transcript: [],
        };
        await reportRepo.save(freshReport);
        setReport(freshReport);
        setPlan(buildInterviewPlan(talkingPoints));
        setStage("chat");
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setStage("error");
      }
    })();
  }, [sessionId, router]);

  // ---------- interviewer takes their turn whenever it's their move ----------
  const askNext = useCallback(async () => {
    if (!challenge || !report || thinking) return;
    const asked = report.transcript.filter(
      (t) => t.role === "interviewer",
    ).length;
    const answered = report.transcript.filter(
      (t) => t.role === "candidate",
    ).length;
    if (asked >= plan.length || asked > answered) return;

    setThinking(true);
    try {
      const step = plan[asked];
      const message = await nextInterviewerMessage({
        challenge,
        talkingPoints: report.talkingPoints,
        transcript: report.transcript,
        step,
      });
      const turn: InterviewTurn = {
        role: "interviewer",
        content: message.trim(),
        phase: step.phase,
        at: Date.now(),
      };
      const updated = {
        ...report,
        transcript: [...report.transcript, turn],
      };
      await reportRepo.save(updated);
      setReport(updated);
      speech.speak(turn.content);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setThinking(false);
    }
  }, [challenge, report, plan, thinking, speech]);

  useEffect(() => {
    if (stage !== "chat" || !report) return;
    const asked = transcript.filter((t) => t.role === "interviewer").length;
    const answered = transcript.filter((t) => t.role === "candidate").length;
    // Interviewer speaks when counts are level (opening, or after an answer).
    if (asked === answered && asked < plan.length) void askNext();
    // The wrap step needs no answer — grade right after it.
    if (asked === plan.length && plan[plan.length - 1]?.phase === "wrap") {
      const last = transcript[transcript.length - 1];
      if (last?.role === "interviewer") void finishAndGrade();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, report, plan]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [transcript.length, thinking]);

  // ---------- candidate answers ----------
  const submitAnswer = useCallback(async () => {
    const text = draft.trim();
    if (!text || !report || thinking) return;
    speech.stopListening();
    const turn: InterviewTurn = {
      role: "candidate",
      content: text,
      phase: currentStep?.phase ?? "unknown",
      at: Date.now(),
    };
    const updated = { ...report, transcript: [...report.transcript, turn] };
    try {
      await reportRepo.save(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return;
    }
    setReport(updated);
    setDraft("");
  }, [draft, report, thinking, currentStep, speech]);

  // ---------- grading ----------
  const finishAndGrade = useCallback(async () => {
    if (!challenge || !report) return;
    setStage("grading");
    try {
      const grading = await gradeInterview({
        challenge,
        talkingPoints: report.talkingPoints,
        transcript: report.transcript,
      });
      const graded: InterviewReport = {
        ...report,
        scores: grading.scores,
        overall: {
          score: grading.overallScore,
          strengths: grading.overall.strengths,
          gaps: grading.overall.gaps,
          nextSteps: grading.overall.nextSteps,
        },
      };
      await reportRepo.save(graded);
      router.push(`/report/${sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStage("chat");
    }
  }, [challenge, report, router, sessionId]);

  // ---------- render ----------
  if (stage === "loading" || stage === "analyzing" || stage === "grading") {
    const label =
      stage === "analyzing"
        ? "Reading your diff and extracting discussion points…"
        : stage === "grading"
          ? "Grading the interview against the rubric…"
          : "Loading…";
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-700 border-t-emerald-400" />
        <p className="text-sm text-zinc-400">{label}</p>
      </div>
    );
  }

  if (stage === "no-submission") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-zinc-300">
          This session is still active — finish and submit the challenge
          first, then come back for the interview.
        </p>
        <Link
          href={`/session/${sessionId}`}
          className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          Back to the workbench
        </Link>
      </div>
    );
  }

  if (stage === "error") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-red-400">{error}</p>
        <Link href="/" className="text-sm text-sky-400 underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col px-4 py-4">
      {/* header */}
      <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 pb-3">
        <div>
          <h1 className="text-sm font-semibold text-zinc-100">
            Mock interview — {challenge?.title}
          </h1>
          <p className="text-xs text-zinc-500">
            {plan.length > 0 &&
              `Question ${Math.min(askedCount, plan.length)} of ${plan.length}`}
            {currentQuestionStep && ` · ${currentQuestionStep.phase}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {speech.supported.tts && (
            <button
              onClick={() => speech.setTtsEnabled(!speech.ttsEnabled)}
              className={`rounded-md border px-2 py-1 text-[11px] ${
                speech.ttsEnabled
                  ? "border-emerald-700 bg-emerald-950/50 text-emerald-300"
                  : "border-zinc-700 text-zinc-400 hover:text-zinc-200"
              }`}
              title="Read questions aloud"
            >
              🔊 voice {speech.ttsEnabled ? "on" : "off"}
            </button>
          )}
          <button
            onClick={() => void finishAndGrade()}
            disabled={transcript.length < 2}
            className="rounded-md border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-500 disabled:opacity-40"
            title="Stop here and grade what we have"
          >
            End early & grade
          </button>
        </div>
      </div>

      {/* transcript */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto py-4">
        {transcript.map((turn, index) => (
          <div
            key={index}
            className={`flex ${turn.role === "candidate" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                turn.role === "candidate"
                  ? "bg-emerald-900/40 text-emerald-50"
                  : "border border-zinc-800 bg-zinc-900 text-zinc-200"
              }`}
            >
              <p className="mb-1 text-[10px] uppercase tracking-wide opacity-50">
                {turn.role === "candidate" ? "You" : "Interviewer"}
              </p>
              <p className="whitespace-pre-wrap">{turn.content}</p>
            </div>
          </div>
        ))}
        {thinking && (
          <div className="flex justify-start">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm text-zinc-500">
              Interviewer is thinking…
            </div>
          </div>
        )}
        {interviewOver && (
          <div className="flex justify-center">
            <button
              onClick={() => void finishAndGrade()}
              className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Grade my performance →
            </button>
          </div>
        )}
      </div>

      {/* composer */}
      {!interviewOver && (
        <div className="shrink-0 border-t border-zinc-800 pt-3">
          <div className="flex gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  void submitAnswer();
                }
              }}
              rows={3}
              placeholder={
                thinking
                  ? "Wait for the question…"
                  : "Answer out loud first, then type the essence here. Ctrl+Enter to send."
              }
              disabled={thinking || askedCount === 0}
              className="min-h-0 flex-1 resize-none rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-700 focus:outline-none disabled:opacity-50"
            />
            <div className="flex flex-col gap-2">
              {speech.supported.stt && (
                <button
                  onClick={() =>
                    speech.listening
                      ? speech.stopListening()
                      : speech.startListening((text) =>
                          setDraft((d) => (d ? `${d} ${text}` : text)),
                        )
                  }
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    speech.listening
                      ? "animate-pulse border-red-700 bg-red-950/50 text-red-300"
                      : "border-zinc-700 text-zinc-400 hover:text-zinc-200"
                  }`}
                  title="Dictate your answer"
                >
                  {speech.listening ? "■" : "🎙"}
                </button>
              )}
              <button
                onClick={() => void submitAnswer()}
                disabled={!draft.trim() || thinking}
                className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
