import { newId } from "@/lib/id";
import type { FsSnapshot } from "@/lib/schema/session";
import { dbHasKey, dbPut, dbGet } from "./db";
import { buildManifest } from "./hash";

/**
 * Content-addressed snapshot store. A snapshot is just a manifest
 * (path -> hash); file contents are stored once per unique hash, so periodic
 * autosaves of a mostly-unchanged workspace are nearly free.
 */

export async function createSnapshot(
  files: Record<string, string>,
  label: FsSnapshot["label"],
): Promise<FsSnapshot> {
  const manifest = await buildManifest(files);
  const hashes = new Set(Object.values(manifest));
  const byHash = new Map<string, string>();
  for (const [path, hash] of Object.entries(manifest)) {
    if (!byHash.has(hash)) byHash.set(hash, files[path]);
  }
  await Promise.all(
    [...hashes].map(async (hash) => {
      if (!(await dbHasKey("blobs", hash))) {
        await dbPut("blobs", byHash.get(hash)!, hash);
      }
    }),
  );
  return { id: newId(), at: Date.now(), label, manifest };
}

export async function loadSnapshotFiles(
  snapshot: FsSnapshot,
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  await Promise.all(
    Object.entries(snapshot.manifest).map(async ([path, hash]) => {
      const content = await dbGet("blobs", hash);
      if (content !== undefined) files[path] = content;
    }),
  );
  return files;
}
