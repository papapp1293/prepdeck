import { openDB, type IDBPDatabase } from "idb";
import type { Challenge } from "@/lib/schema/challenge";
import type { Session } from "@/lib/schema/session";
import type { InterviewReport } from "@/lib/schema/report";

/**
 * Local-first persistence. Everything lives in the browser: generated
 * challenges, sessions (with snapshot manifests), content-addressed file
 * blobs, and interview reports. No accounts, no server database.
 */

const DB_NAME = "prepdeck";
const DB_VERSION = 1;

interface StoresShape {
  challenges: Challenge;
  sessions: Session;
  /** hash -> file content (content-addressed, deduped across snapshots) */
  blobs: string;
  reports: InterviewReport;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (typeof indexedDB === "undefined") {
    throw new Error("IndexedDB is only available in the browser");
  }
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore("challenges", { keyPath: "id" });
        db.createObjectStore("sessions", { keyPath: "id" });
        db.createObjectStore("blobs");
        db.createObjectStore("reports", { keyPath: "sessionId" });
      },
    });
  }
  return dbPromise;
}

export async function dbGet<K extends keyof StoresShape>(
  store: K,
  key: string,
): Promise<StoresShape[K] | undefined> {
  const db = await getDb();
  return db.get(store, key);
}

export async function dbGetAll<K extends keyof StoresShape>(
  store: K,
): Promise<StoresShape[K][]> {
  const db = await getDb();
  return db.getAll(store);
}

export async function dbPut<K extends keyof StoresShape>(
  store: K,
  value: StoresShape[K],
  key?: string,
): Promise<void> {
  const db = await getDb();
  await db.put(store, value, key);
}

export async function dbDelete(
  store: keyof StoresShape,
  key: string,
): Promise<void> {
  const db = await getDb();
  await db.delete(store, key);
}

export async function dbHasKey(
  store: keyof StoresShape,
  key: string,
): Promise<boolean> {
  const db = await getDb();
  return (await db.getKey(store, key)) !== undefined;
}
