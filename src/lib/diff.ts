/**
 * Minimal line-based diff (LCS) used to build unified diffs of the candidate's
 * work vs. the starter template. Dependency-free so it is trivially testable.
 */

export type DiffOp =
  | { type: "context"; line: string }
  | { type: "add"; line: string }
  | { type: "del"; line: string };

const MAX_LINES = 3000;

export function diffLines(oldText: string, newText: string): DiffOp[] {
  const a = oldText.split("\n");
  const b = newText.split("\n");

  // Guard against pathological inputs: fall back to whole-file replacement.
  if (a.length > MAX_LINES || b.length > MAX_LINES) {
    return [
      ...a.map((line): DiffOp => ({ type: "del", line })),
      ...b.map((line): DiffOp => ({ type: "add", line })),
    ];
  }

  // Trim common prefix/suffix to keep the DP table small.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);

  // LCS dynamic program over the trimmed middle.
  const n = midA.length;
  const m = midB.length;
  const table: Uint32Array = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[at(i, j)] =
        midA[i] === midB[j]
          ? table[at(i + 1, j + 1)] + 1
          : Math.max(table[at(i + 1, j)], table[at(i, j + 1)]);
    }
  }

  const ops: DiffOp[] = [];
  for (let i = 0; i < start; i++) ops.push({ type: "context", line: a[i] });
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (midA[i] === midB[j]) {
      ops.push({ type: "context", line: midA[i] });
      i++;
      j++;
    } else if (table[at(i + 1, j)] >= table[at(i, j + 1)]) {
      ops.push({ type: "del", line: midA[i] });
      i++;
    } else {
      ops.push({ type: "add", line: midB[j] });
      j++;
    }
  }
  while (i < n) ops.push({ type: "del", line: midA[i++] });
  while (j < m) ops.push({ type: "add", line: midB[j++] });
  for (let k = endA; k < a.length; k++)
    ops.push({ type: "context", line: a[k] });
  return ops;
}

/** Unified-diff formatting with hunk headers, like `git diff` output. */
export function unifiedDiff(
  path: string,
  oldText: string,
  newText: string,
  contextSize = 3,
): string {
  if (oldText === newText) return "";
  const ops = diffLines(oldText, newText);

  interface Hunk {
    startOld: number;
    startNew: number;
    countOld: number;
    countNew: number;
    lines: string[];
  }
  const hunks: Hunk[] = [];
  let current: Hunk | null = null;
  let oldLine = 1;
  let newLine = 1;
  let trailingContext = 0;

  const flush = () => {
    if (!current) return;
    // Trim excess trailing context beyond contextSize.
    while (trailingContext > contextSize) {
      current.lines.pop();
      current.countOld--;
      current.countNew--;
      trailingContext--;
    }
    hunks.push(current);
    current = null;
    trailingContext = 0;
  };

  const pending: { old: number; new: number; line: string }[] = [];

  for (const op of ops) {
    if (op.type === "context") {
      if (current) {
        current.lines.push(` ${op.line}`);
        current.countOld++;
        current.countNew++;
        trailingContext++;
        if (trailingContext > contextSize * 2) flush();
      } else {
        pending.push({ old: oldLine, new: newLine, line: op.line });
        if (pending.length > contextSize) pending.shift();
      }
      oldLine++;
      newLine++;
    } else {
      if (!current) {
        const lead = pending.splice(0, pending.length);
        current = {
          startOld: lead.length ? lead[0].old : oldLine,
          startNew: lead.length ? lead[0].new : newLine,
          countOld: lead.length,
          countNew: lead.length,
          lines: lead.map((p) => ` ${p.line}`),
        };
      }
      trailingContext = 0;
      if (op.type === "del") {
        current.lines.push(`-${op.line}`);
        current.countOld++;
        oldLine++;
      } else {
        current.lines.push(`+${op.line}`);
        current.countNew++;
        newLine++;
      }
    }
  }
  flush();

  if (hunks.length === 0) return "";
  const header = `--- a/${path}\n+++ b/${path}\n`;
  return (
    header +
    hunks
      .map(
        (h) =>
          `@@ -${h.startOld},${h.countOld} +${h.startNew},${h.countNew} @@\n` +
          h.lines.join("\n"),
      )
      .join("\n") +
    "\n"
  );
}

export interface FileChange {
  path: string;
  status: "added" | "modified" | "deleted";
  diff: string;
}

/** Compare two file maps (path -> content) and produce per-file changes. */
export function diffFileMaps(
  before: Record<string, string>,
  after: Record<string, string>,
): FileChange[] {
  const changes: FileChange[] = [];
  const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const path of [...paths].sort()) {
    const oldText = before[path];
    const newText = after[path];
    if (oldText === undefined && newText !== undefined) {
      changes.push({
        path,
        status: "added",
        diff: unifiedDiff(path, "", newText),
      });
    } else if (oldText !== undefined && newText === undefined) {
      changes.push({
        path,
        status: "deleted",
        diff: unifiedDiff(path, oldText, ""),
      });
    } else if (oldText !== newText) {
      changes.push({
        path,
        status: "modified",
        diff: unifiedDiff(path, oldText!, newText!),
      });
    }
  }
  return changes;
}
