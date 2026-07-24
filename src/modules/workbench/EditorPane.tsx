"use client";

import { useMemo } from "react";
import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { useWorkbenchStore } from "./store";

/**
 * Monaco is bundled locally (not from the CDN): the app is cross-origin
 * isolated for WebContainers, and CDN-loaded workers would violate COEP.
 */
if (typeof window !== "undefined") {
  interface MonacoWindow {
    MonacoEnvironment?: {
      getWorker: (workerId: string, label: string) => Worker;
    };
    __prepdeckMonacoConfigured?: boolean;
  }
  const w = self as unknown as MonacoWindow;
  if (!w.__prepdeckMonacoConfigured) {
    w.__prepdeckMonacoConfigured = true;
    w.MonacoEnvironment = {
      getWorker(_workerId: string, label: string): Worker {
        switch (label) {
          case "json":
            return new Worker(
              new URL(
                "monaco-editor/esm/vs/language/json/json.worker.js",
                import.meta.url,
              ),
            );
          case "css":
          case "scss":
          case "less":
            return new Worker(
              new URL(
                "monaco-editor/esm/vs/language/css/css.worker.js",
                import.meta.url,
              ),
            );
          case "html":
            return new Worker(
              new URL(
                "monaco-editor/esm/vs/language/html/html.worker.js",
                import.meta.url,
              ),
            );
          case "typescript":
          case "javascript":
            return new Worker(
              new URL(
                "monaco-editor/esm/vs/language/typescript/ts.worker.js",
                import.meta.url,
              ),
            );
          default:
            return new Worker(
              new URL(
                "monaco-editor/esm/vs/editor/editor.worker.js",
                import.meta.url,
              ),
            );
        }
      },
    };
    loader.config({ monaco });

    // The workspace's node_modules types aren't visible to the in-page TS
    // service, so semantic validation would drown users in false "cannot
    // find module react" errors. Syntax checking stays on.
    const diagnosticOptions = {
      noSemanticValidation: true,
      noSyntaxValidation: false,
    };
    monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions(
      diagnosticOptions,
    );
    monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions(
      diagnosticOptions,
    );
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
      jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
      target: monaco.languages.typescript.ScriptTarget.ES2020,
      esModuleInterop: true,
      allowNonTsExtensions: true,
    });
  }
}

const LANGUAGE_BY_EXT: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  css: "css",
  html: "html",
  md: "markdown",
  svg: "xml",
};

function languageFor(path: string): string {
  const ext = path.split(".").pop() ?? "";
  return LANGUAGE_BY_EXT[ext] ?? "plaintext";
}

interface EditorPaneProps {
  onChangeFile: (path: string, content: string) => void;
}

export function EditorPane({ onChangeFile }: EditorPaneProps) {
  const files = useWorkbenchStore((s) => s.files);
  const openPaths = useWorkbenchStore((s) => s.openPaths);
  const activePath = useWorkbenchStore((s) => s.activePath);
  const readonly = useWorkbenchStore((s) => s.readonly);
  const setActivePath = useWorkbenchStore((s) => s.setActivePath);
  const closeFile = useWorkbenchStore((s) => s.closeFile);

  const activeContent = activePath != null ? files[activePath] : undefined;
  const language = useMemo(
    () => (activePath ? languageFor(activePath) : "plaintext"),
    [activePath],
  );

  return (
    <div className="flex h-full min-w-0 flex-col bg-[#1e1e1e]">
      <div className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-zinc-800 bg-zinc-900">
        {openPaths.length === 0 && (
          <span className="self-center px-3 text-xs text-zinc-500">
            Open a file from the tree
          </span>
        )}
        {openPaths.map((path) => (
          <div
            key={path}
            className={`group flex cursor-pointer items-center gap-1.5 border-r border-zinc-800 px-3 text-xs ${
              path === activePath
                ? "bg-[#1e1e1e] text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
            onClick={() => setActivePath(path)}
            title={path}
          >
            <span className="max-w-[160px] truncate">
              {path.split("/").pop()}
            </span>
            <button
              className="rounded px-0.5 text-zinc-600 opacity-0 hover:bg-zinc-700 hover:text-zinc-200 group-hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation();
                closeFile(path);
              }}
              aria-label={`Close ${path}`}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {activePath != null && activeContent !== undefined ? (
          <Editor
            path={activePath}
            language={language}
            value={activeContent}
            theme="vs-dark"
            onChange={(value) => {
              if (value !== undefined && activePath != null) {
                onChangeFile(activePath, value);
              }
            }}
            options={{
              readOnly: readonly,
              fontSize: 13,
              minimap: { enabled: false },
              automaticLayout: true,
              tabSize: 2,
              scrollBeyondLastLine: false,
              renderWhitespace: "none",
              padding: { top: 8 },
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-zinc-600">
            Select a file to start editing
          </div>
        )}
      </div>
    </div>
  );
}
