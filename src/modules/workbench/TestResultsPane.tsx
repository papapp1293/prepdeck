"use client";

import { useWorkbenchStore } from "./store";

interface TestResultsPaneProps {
  onRunTests: () => void;
}

export function TestResultsPane({ onRunTests }: TestResultsPaneProps) {
  const testResults = useWorkbenchStore((s) => s.testResults);
  const runningTests = useWorkbenchStore((s) => s.runningTests);
  const readonly = useWorkbenchStore((s) => s.readonly);
  const phase = useWorkbenchStore((s) => s.phase);

  const passed = testResults?.filter((r) => r.pass).length ?? 0;
  const total = testResults?.length ?? 0;

  return (
    <div className="flex h-full flex-col border-l border-zinc-800 bg-zinc-900">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-zinc-800 px-3">
        <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
          Test cases
        </span>
        <button
          onClick={onRunTests}
          disabled={runningTests || readonly || phase !== "ready"}
          className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
        >
          {runningTests ? "Running…" : "▶ Run tests"}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {testResults === null ? (
          <p className="text-xs text-zinc-500">
            Run the tests to see visible results. Hidden cases are judged but
            only report pass/fail — just like the real thing.
          </p>
        ) : (
          <>
            <div
              className={`mb-3 rounded-md border px-3 py-2 text-sm font-medium ${
                passed === total
                  ? "border-emerald-700 bg-emerald-950/50 text-emerald-300"
                  : "border-amber-700 bg-amber-950/40 text-amber-300"
              }`}
            >
              {passed}/{total} test cases passed
            </div>
            <ul className="space-y-2">
              {testResults.map((result) => (
                <li
                  key={result.name}
                  className="rounded-md border border-zinc-800 bg-zinc-950 p-2"
                >
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={
                        result.pass ? "text-emerald-400" : "text-red-400"
                      }
                    >
                      {result.pass ? "✓" : "✗"}
                    </span>
                    <span className="flex-1 truncate text-zinc-200">
                      {result.name}
                    </span>
                    {result.hidden && (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-500">
                        hidden
                      </span>
                    )}
                    <span className="text-[10px] text-zinc-600">
                      {result.ms}ms
                    </span>
                  </div>
                  {result.error && (
                    <p className="mt-1 font-mono text-[11px] text-red-400">
                      {result.error}
                    </p>
                  )}
                  {!result.pass && !result.hidden && !result.error && (
                    <div className="mt-1 space-y-0.5 font-mono text-[11px]">
                      <p className="text-zinc-500">
                        expected:{" "}
                        <span className="text-emerald-300">
                          {result.expected}
                        </span>
                      </p>
                      <p className="text-zinc-500">
                        actual:{" "}
                        <span className="text-red-300">
                          {result.actual ?? "undefined"}
                        </span>
                      </p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
