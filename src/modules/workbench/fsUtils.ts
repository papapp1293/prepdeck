import type { FileSystemTree, WebContainer } from "@webcontainer/api";

/** Directories never mirrored into the editor or snapshots. */
const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  ".cache",
]);

/** Files above this size are skipped when walking (keeps snapshots sane). */
const MAX_FILE_CHARS = 300_000;

/** Convert a flat path->content map into WebContainer's nested tree format. */
export function toFileSystemTree(files: Record<string, string>): FileSystemTree {
  const root: FileSystemTree = {};
  for (const [path, contents] of Object.entries(files)) {
    const parts = path.split("/").filter(Boolean);
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const dirName = parts[i];
      const existing = node[dirName];
      if (existing && "directory" in existing) {
        node = existing.directory;
      } else {
        const dir: FileSystemTree = {};
        node[dirName] = { directory: dir };
        node = dir;
      }
    }
    node[parts[parts.length - 1]] = { file: { contents } };
  }
  return root;
}

/**
 * Walk the container filesystem into a flat path->content map (paths without
 * a leading slash, matching challenge starterFiles). Skips ignored dirs,
 * binary-looking files, and oversized files.
 */
export async function walkContainerFs(
  container: WebContainer,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};

  async function recurse(dir: string): Promise<void> {
    const entries = await container.fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = dir === "/" ? `/${entry.name}` : `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) await recurse(full);
        continue;
      }
      try {
        const content = await container.fs.readFile(full, "utf-8");
        if (content.length > MAX_FILE_CHARS) continue;
        if (content.includes("\u0000")) continue; // binary-looking, skip
        out[full.replace(/^\//, "")] = content;
      } catch {
        // unreadable entry — skip
      }
    }
  }

  await recurse("/");
  return out;
}

export async function writeContainerFile(
  container: WebContainer,
  path: string,
  content: string,
): Promise<void> {
  const clean = path.replace(/^\//, "");
  const dir = clean.split("/").slice(0, -1).join("/");
  if (dir) {
    await container.fs.mkdir(dir, { recursive: true }).catch(() => {});
  }
  await container.fs.writeFile(clean, content);
}
