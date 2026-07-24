"use client";

import { useState } from "react";
import { useWorkbenchStore } from "./store";

interface PreviewPaneProps {
  onReload: () => void;
}

export function PreviewPane({ onReload }: PreviewPaneProps) {
  const serverUrl = useWorkbenchStore((s) => s.serverUrl);
  const phase = useWorkbenchStore((s) => s.phase);
  const phaseMessage = useWorkbenchStore((s) => s.phaseMessage);
  const [iframeKey, setIframeKey] = useState(0);

  const reload = () => {
    setIframeKey((k) => k + 1);
    onReload();
  };

  return (
    <div className="flex h-full flex-col border-l border-zinc-800 bg-zinc-900">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-zinc-800 px-2">
        <button
          onClick={reload}
          disabled={!serverUrl}
          className="rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
          title="Reload preview"
        >
          ⟳
        </button>
        <div className="flex-1 truncate rounded border border-zinc-700 bg-zinc-800 px-2 py-1 font-mono text-[11px] text-zinc-400">
          {serverUrl ?? "waiting for dev server…"}
        </div>
        {serverUrl && (
          <a
            href={serverUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            title="Open in new tab"
          >
            ↗
          </a>
        )}
      </div>
      <div className="min-h-0 flex-1 bg-white">
        {serverUrl ? (
          <iframe
            key={iframeKey}
            src={serverUrl}
            className="h-full w-full border-0"
            title="App preview"
            allow="cross-origin-isolated"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-zinc-950 text-sm text-zinc-500">
            {phase === "error" ? (
              <>
                <span className="text-red-400">Boot failed</span>
                <span className="max-w-[80%] text-center text-xs">
                  {phaseMessage}
                </span>
              </>
            ) : (
              <>
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-emerald-400" />
                <span className="text-xs">
                  {phaseMessage || "Preparing preview…"}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
