"use client";

import { useMemo, useState } from "react";
import { useWorkbenchStore } from "./store";

interface TreeNode {
  name: string;
  path: string;
  children?: TreeNode[]; // present = directory
}

function buildTree(paths: string[]): TreeNode[] {
  interface DirMap {
    [name: string]: { dirs: DirMap; files: Set<string> };
  }
  const root: DirMap[string] = { dirs: {}, files: new Set() };

  for (const path of paths) {
    const parts = path.split("/");
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      node.dirs[parts[i]] ??= { dirs: {}, files: new Set() };
      node = node.dirs[parts[i]];
    }
    node.files.add(parts[parts.length - 1]);
  }

  function toNodes(node: DirMap[string], prefix: string): TreeNode[] {
    const dirs = Object.keys(node.dirs)
      .sort()
      .map((name) => ({
        name,
        path: prefix ? `${prefix}/${name}` : name,
        children: toNodes(node.dirs[name], prefix ? `${prefix}/${name}` : name),
      }));
    const files = [...node.files].sort().map((name) => ({
      name,
      path: prefix ? `${prefix}/${name}` : name,
    }));
    return [...dirs, ...files];
  }

  return toNodes(root, "");
}

function FileIcon({ name }: { name: string }) {
  const ext = name.split(".").pop() ?? "";
  const color =
    ext === "tsx" || ext === "ts"
      ? "text-sky-400"
      : ext === "json"
        ? "text-amber-400"
        : ext === "css"
          ? "text-purple-400"
          : ext === "html"
            ? "text-orange-400"
            : "text-zinc-500";
  return <span className={`font-mono text-[10px] ${color}`}>▸</span>;
}

function TreeNodeRow({
  node,
  depth,
  collapsed,
  toggle,
}: {
  node: TreeNode;
  depth: number;
  collapsed: Set<string>;
  toggle: (path: string) => void;
}) {
  const activePath = useWorkbenchStore((s) => s.activePath);
  const openFile = useWorkbenchStore((s) => s.openFile);
  const isDir = node.children !== undefined;
  const isCollapsed = collapsed.has(node.path);

  return (
    <>
      <button
        onClick={() => (isDir ? toggle(node.path) : openFile(node.path))}
        className={`flex w-full items-center gap-1.5 truncate px-2 py-[3px] text-left text-xs hover:bg-zinc-800 ${
          node.path === activePath
            ? "bg-zinc-800 text-zinc-100"
            : "text-zinc-400"
        }`}
        style={{ paddingLeft: 8 + depth * 12 }}
        title={node.path}
      >
        {isDir ? (
          <span className="text-[10px] text-zinc-500">
            {isCollapsed ? "▸" : "▾"}
          </span>
        ) : (
          <FileIcon name={node.name} />
        )}
        <span className="truncate">{node.name}</span>
      </button>
      {isDir &&
        !isCollapsed &&
        node.children!.map((child) => (
          <TreeNodeRow
            key={child.path}
            node={child}
            depth={depth + 1}
            collapsed={collapsed}
            toggle={toggle}
          />
        ))}
    </>
  );
}

interface FileTreeProps {
  onRefresh: () => void;
  refreshing: boolean;
}

export function FileTree({ onRefresh, refreshing }: FileTreeProps) {
  const files = useWorkbenchStore((s) => s.files);
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(["public"]),
  );

  const tree = useMemo(() => buildTree(Object.keys(files)), [files]);

  const toggle = (path: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  return (
    <div className="flex h-full flex-col bg-zinc-900/60">
      <div className="flex h-7 shrink-0 items-center justify-between border-b border-zinc-800 px-3">
        <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
          Files
        </span>
        <button
          onClick={onRefresh}
          disabled={refreshing}
          className="text-[11px] text-zinc-500 hover:text-zinc-200 disabled:opacity-50"
          title="Re-scan the container filesystem (picks up files created in the terminal)"
        >
          {refreshing ? "…" : "⟳"}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {tree.map((node) => (
          <TreeNodeRow
            key={node.path}
            node={node}
            depth={0}
            collapsed={collapsed}
            toggle={toggle}
          />
        ))}
      </div>
    </div>
  );
}
