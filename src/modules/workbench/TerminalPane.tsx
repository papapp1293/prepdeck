"use client";

import { useEffect, useRef } from "react";
import "@xterm/xterm/css/xterm.css";
import type { TermApi } from "./boot";

interface TerminalPaneProps {
  onReady: (term: TermApi) => void;
}

export function TerminalPane({ onReady }: TerminalPaneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const readyFiredRef = useRef(false);

  useEffect(() => {
    if (!hostRef.current || readyFiredRef.current) return;
    readyFiredRef.current = true;

    let disposed = false;
    const inputHandlerRef: { current: ((data: string) => void) | null } = {
      current: null,
    };
    const resizeHandlerRef: {
      current: ((cols: number, rows: number) => void) | null;
    } = { current: null };

    let cleanup: (() => void) | undefined;

    void (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import("@xterm/xterm"),
        import("@xterm/addon-fit"),
      ]);
      if (disposed || !hostRef.current) return;

      const term = new Terminal({
        convertEol: true,
        cursorBlink: true,
        fontSize: 12.5,
        fontFamily:
          '"Cascadia Code", "Fira Code", Consolas, "Courier New", monospace',
        theme: {
          background: "#111113",
          foreground: "#d4d4d8",
          cursor: "#34d399",
          selectionBackground: "#3f3f46",
        },
      });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(hostRef.current);
      fit.fit();

      term.onData((data) => inputHandlerRef.current?.(data));

      const observer = new ResizeObserver(() => {
        try {
          fit.fit();
          resizeHandlerRef.current?.(term.cols, term.rows);
        } catch {
          // host momentarily zero-sized during layout
        }
      });
      observer.observe(hostRef.current);

      cleanup = () => {
        observer.disconnect();
        term.dispose();
      };

      onReady({
        write: (data) => term.write(data),
        setInputHandler: (handler) => {
          inputHandlerRef.current = handler;
        },
        setResizeHandler: (handler) => {
          resizeHandlerRef.current = handler;
        },
        cols: () => term.cols,
        rows: () => term.rows,
      });
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex h-full flex-col bg-[#111113]">
      <div className="flex h-7 shrink-0 items-center border-b border-zinc-800 px-3 text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        Terminal
      </div>
      <div ref={hostRef} className="min-h-0 flex-1 pl-2 pt-1" />
    </div>
  );
}
