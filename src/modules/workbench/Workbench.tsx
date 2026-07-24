"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { WebContainer } from "@webcontainer/api";
import type { Challenge } from "@/lib/schema/challenge";
import type { Session } from "@/lib/schema/session";
import { isExpired } from "@/lib/schema/session";
import { challengeRepo, sessionRepo } from "@/modules/storage/repos";
import { createSnapshot, loadSnapshotFiles } from "@/modules/storage/snapshots";
import { parseJudgeOutput } from "@/modules/runner/types";
import { bootWorkbench, runJudge, type TermApi } from "./boot";
import { walkContainerFs, writeContainerFile } from "./fsUtils";
import { useWorkbenchStore } from "./store";
import { EditorPane } from "./EditorPane";
import { FileTree } from "./FileTree";
import { InstructionsPane } from "./InstructionsPane";
import { PreviewPane } from "./PreviewPane";
import { TerminalPane } from "./TerminalPane";
import { TestResultsPane } from "./TestResultsPane";
import { TimerBadge } from "./TimerBadge";

const AUTOSAVE_INTERVAL_MS = 2 * 60_000;
const FILE_WRITE_DEBOUNCE_MS = 300;

export default function Workbench({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [ended, setEnded] = useState<"submitted" | "expired" | null>(null);

  const termRef = useRef<TermApi | null>(null);
  const containerRef = useRef<WebContainer | null>(null);
  const bootStartedRef = useRef(false);
  const submittingRef = useRef(false);
  const writeTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const store = useWorkbenchStore;
  const phase = useWorkbenchStore((s) => s.phase);
  const phaseMessage = useWorkbenchStore((s) => s.phaseMessage);
  const readonly = useWorkbenchStore((s) => s.readonly);

  // ---------- load session + challenge ----------
  useEffect(() => {
    store.getState().reset();
    void (async () => {
      const loadedSession = await sessionRepo.get(sessionId);
      if (!loadedSession) {
        setLoadError("Session not found. It may have been created in another browser.");
        return;
      }
      const loadedChallenge = await challengeRepo.get(loadedSession.challengeId);
      if (!loadedChallenge) {
        setLoadError("Challenge for this session no longer exists.");
        return;
      }
      // Expired while away? Lock it before the IDE even boots.
      if (loadedSession.status === "active" && isExpired(loadedSession)) {
        loadedSession.status = "expired";
        await sessionRepo.save(loadedSession);
      }
      setSession(loadedSession);
      setChallenge(loadedChallenge);
      if (loadedSession.status !== "active") {
        store.getState().setReadonly(true);
        setEnded(loadedSession.status === "submitted" ? "submitted" : "expired");
      }
    })();
  }, [sessionId, store]);

  // ---------- boot once session, challenge and terminal are all ready ----------
  const [termReady, setTermReady] = useState(false);
  const onTermReady = useCallback((term: TermApi) => {
    termRef.current = term;
    setTermReady(true);
  }, []);

  useEffect(() => {
    if (!session || !challenge || !termReady || bootStartedRef.current) return;
    bootStartedRef.current = true;

    void (async () => {
      try {
        // Resume from the latest snapshot if one exists, else the starter.
        const latest = sessionRepo.latestSnapshot(session);
        const files = latest
          ? await loadSnapshotFiles(latest)
          : { ...challenge.starterFiles };
        store.getState().setFiles(files);

        // Open a sensible default file.
        const defaultFile =
          challenge.kind === "project" ? "src/App.tsx" : "solution.js";
        if (files[defaultFile]) store.getState().openFile(defaultFile);

        const container = await bootWorkbench({
          challenge,
          files,
          term: termRef.current!,
          callbacks: {
            setPhase: (p, m) => store.getState().setPhase(p, m),
            setServerUrl: (url) => store.getState().setServerUrl(url),
          },
        });
        containerRef.current = container;
      } catch (err) {
        store
          .getState()
          .setPhase("error", err instanceof Error ? err.message : String(err));
      }
    })();
  }, [session, challenge, termReady, store]);

  // ---------- editor changes: update store + debounced write-through ----------
  const onChangeFile = useCallback(
    (path: string, content: string) => {
      store.getState().updateFile(path, content);
      const timers = writeTimersRef.current;
      const existing = timers.get(path);
      if (existing) clearTimeout(existing);
      timers.set(
        path,
        setTimeout(() => {
          timers.delete(path);
          const container = containerRef.current;
          if (container) {
            // Fire-and-forget, but never unhandled: a write can reject if the
            // container was torn down since the keystroke that queued it.
            void writeContainerFile(container, path, content)
              .then(() => {
                if (session) {
                  return sessionRepo.addTelemetry(session.id, {
                    at: Date.now(),
                    type: "file-save",
                    detail: path,
                  });
                }
              })
              .catch(() => {});
          }
        }, FILE_WRITE_DEBOUNCE_MS),
      );
    },
    [session, store],
  );

  // ---------- capture the workspace (used by autosave + submit) ----------
  const captureFiles = useCallback(async (): Promise<Record<string, string>> => {
    const container = containerRef.current;
    if (container) {
      const files = await walkContainerFs(container);
      if (Object.keys(files).length > 0) return files;
    }
    return store.getState().files;
  }, [store]);

  // ---------- autosave ----------
  useEffect(() => {
    if (!session || session.status !== "active" || phase !== "ready") return;
    const interval = setInterval(() => {
      void (async () => {
        try {
          const files = await captureFiles();
          const snapshot = await createSnapshot(files, "auto");
          await sessionRepo.addSnapshot(session.id, snapshot);
        } catch {
          // autosave is best-effort
        }
      })();
    }, AUTOSAVE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [session, phase, captureFiles]);

  // ---------- submit / expire ----------
  const finishSession = useCallback(
    async (status: "submitted" | "expired") => {
      if (!session || submittingRef.current) return;
      submittingRef.current = true;
      try {
        store.getState().setReadonly(true);
        const files = await captureFiles();
        const snapshot = await createSnapshot(files, "final");
        const updated = await sessionRepo.addSnapshot(session.id, snapshot);
        updated.status = status;
        updated.finalSnapshotId = snapshot.id;
        updated.telemetry.push({ at: Date.now(), type: "submit" });
        await sessionRepo.save(updated);
        setSession(updated);
        setEnded(status);
      } catch (err) {
        // Losing a submission silently would be the worst failure in the app,
        // so surface it instead of leaving an unhandled rejection.
        store
          .getState()
          .setPhase(
            "error",
            `Could not save your submission: ${err instanceof Error ? err.message : String(err)}`,
          );
      } finally {
        submittingRef.current = false;
      }
    },
    [session, captureFiles, store],
  );

  const onExpire = useCallback(() => {
    if (session?.status === "active") void finishSession("expired");
  }, [session, finishSession]);

  // ---------- algorithm test runs ----------
  const onRunTests = useCallback(() => {
    const container = containerRef.current;
    const term = termRef.current;
    if (!container || !term || !challenge || challenge.kind !== "algorithm")
      return;
    store.getState().setRunningTests(true);
    void (async () => {
      try {
        const output = await runJudge({
          container,
          judgeCommand: challenge.judgeCommand,
          term,
        });
        const results = parseJudgeOutput(output);
        store.getState().setTestResults(results);
        if (session) {
          const passed = results?.filter((r) => r.pass).length ?? 0;
          void sessionRepo
            .addTelemetry(session.id, {
              at: Date.now(),
              type: "tests-run",
              detail: results ? `${passed}/${results.length}` : "parse-failed",
            })
            .catch(() => {});
        }
      } catch (err) {
        store
          .getState()
          .setPhase(
            "error",
            `Test run failed: ${err instanceof Error ? err.message : String(err)}`,
          );
      } finally {
        store.getState().setRunningTests(false);
      }
    })();
  }, [challenge, session, store]);

  const onRefreshTree = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    setRefreshing(true);
    void walkContainerFs(container)
      .then((files) => store.getState().setFiles(files))
      .catch(() => {})
      .finally(() => setRefreshing(false));
  }, [store]);

  const onPreviewReload = useCallback(() => {
    if (session) {
      void sessionRepo
        .addTelemetry(session.id, {
          at: Date.now(),
          type: "preview-reload",
        })
        .catch(() => {});
    }
  }, [session]);

  // ---------- render ----------
  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-sm text-red-400">{loadError}</p>
        <Link href="/" className="text-sm text-sky-400 underline">
          Back to dashboard
        </Link>
      </div>
    );
  }
  if (!session || !challenge) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-zinc-500">
        Loading session…
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* header */}
      <div className="flex h-11 shrink-0 items-center gap-3 border-b border-zinc-800 bg-zinc-900 px-3">
        <Link
          href="/"
          className="text-xs text-zinc-500 hover:text-zinc-200"
          title="Back to dashboard"
        >
          ← Exit
        </Link>
        <span className="truncate text-sm font-medium text-zinc-100">
          {challenge.title}
        </span>
        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">
          {challenge.kind === "project" ? "build challenge" : "algorithm"}
        </span>
        {phase !== "ready" && phase !== "error" && (
          <span className="flex items-center gap-1.5 text-xs text-zinc-500">
            <span className="h-3 w-3 animate-spin rounded-full border border-zinc-600 border-t-emerald-400" />
            {phaseMessage || phase}
          </span>
        )}
        {phase === "error" && (
          <span className="truncate text-xs text-red-400" title={phaseMessage}>
            {phaseMessage}
          </span>
        )}
        <div className="ml-auto flex items-center gap-3">
          <TimerBadge session={session} onExpire={onExpire} />
          <button
            onClick={() => void finishSession("submitted")}
            disabled={readonly || session.status !== "active"}
            className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            Submit challenge
          </button>
        </div>
      </div>

      {/* body */}
      <div className="flex min-h-0 flex-1">
        <div className="w-[300px] shrink-0 border-r border-zinc-800">
          <InstructionsPane readme={challenge.readme} />
        </div>
        <div className="w-[210px] shrink-0 border-r border-zinc-800">
          <FileTree onRefresh={onRefreshTree} refreshing={refreshing} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <EditorPane onChangeFile={onChangeFile} />
          </div>
          <div className="h-52 shrink-0 border-t border-zinc-800">
            <TerminalPane onReady={onTermReady} />
          </div>
        </div>
        <div className="w-[34%] min-w-[320px] shrink-0">
          {challenge.kind === "project" ? (
            <PreviewPane onReload={onPreviewReload} />
          ) : (
            <TestResultsPane onRunTests={onRunTests} />
          )}
        </div>
      </div>

      {/* end-of-session overlay */}
      {ended && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70">
          <div className="w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 p-6 text-center shadow-2xl">
            <h2 className="text-lg font-semibold text-zinc-100">
              {ended === "submitted" ? "Challenge submitted" : "Time's up"}
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              {ended === "submitted"
                ? "Your workspace was snapshotted. Next: a mock interview about what you built."
                : "The timer ran out, so the session was locked and your work snapshotted — exactly like the real thing. You can still do the interview on what you finished."}
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                onClick={() => {
                  setEnded(null);
                }}
                className="rounded-md border border-zinc-700 px-4 py-2 text-xs text-zinc-300 hover:border-zinc-500"
              >
                Review workspace
              </button>
              <button
                onClick={() => router.push(`/interview/${session.id}`)}
                className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Start mock interview →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
