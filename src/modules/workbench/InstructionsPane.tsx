"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function InstructionsPane({ readme }: { readme: string }) {
  return (
    <div className="flex h-full flex-col bg-zinc-900/60">
      <div className="flex h-7 shrink-0 items-center border-b border-zinc-800 px-3 text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        Instructions
      </div>
      <div className="prose-pane min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{readme}</ReactMarkdown>
      </div>
    </div>
  );
}
