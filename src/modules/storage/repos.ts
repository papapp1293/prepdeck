import type { Challenge } from "@/lib/schema/challenge";
import type { Session, TelemetryEvent, FsSnapshot } from "@/lib/schema/session";
import type { InterviewReport } from "@/lib/schema/report";
import { newId } from "@/lib/id";
import { dbGet, dbGetAll, dbPut, dbDelete } from "./db";
import { CHALLENGE_LIBRARY } from "@/modules/challenges/library";

/** Keep at most this many auto snapshots per session (final is always kept). */
const MAX_AUTO_SNAPSHOTS = 20;

// ---------- challenges ----------

export const challengeRepo = {
  /** Curated library + user-generated challenges from IndexedDB. */
  async getAll(): Promise<Challenge[]> {
    const generated = await dbGetAll("challenges");
    return [...CHALLENGE_LIBRARY, ...generated];
  },

  async get(id: string): Promise<Challenge | undefined> {
    const fromLibrary = CHALLENGE_LIBRARY.find((c) => c.id === id);
    if (fromLibrary) return fromLibrary;
    return dbGet("challenges", id);
  },

  async save(challenge: Challenge): Promise<void> {
    await dbPut("challenges", challenge);
  },

  async remove(id: string): Promise<void> {
    await dbDelete("challenges", id);
  },
};

// ---------- sessions ----------

export const sessionRepo = {
  async get(id: string): Promise<Session | undefined> {
    return dbGet("sessions", id);
  },

  async getAll(): Promise<Session[]> {
    const all = await dbGetAll("sessions");
    return all.sort((a, b) => b.startedAt - a.startedAt);
  },

  async findActiveForChallenge(
    challengeId: string,
  ): Promise<Session | undefined> {
    const all = await dbGetAll("sessions");
    return all.find(
      (s) =>
        s.challengeId === challengeId &&
        s.status === "active" &&
        Date.now() < s.deadlineAt,
    );
  },

  async start(challengeId: string, durationMinutes: number): Promise<Session> {
    const now = Date.now();
    const session: Session = {
      id: newId(),
      challengeId,
      startedAt: now,
      deadlineAt: now + durationMinutes * 60_000,
      status: "active",
      snapshots: [],
      telemetry: [],
    };
    await dbPut("sessions", session);
    return session;
  },

  async save(session: Session): Promise<void> {
    await dbPut("sessions", session);
  },

  async addSnapshot(sessionId: string, snapshot: FsSnapshot): Promise<Session> {
    const session = await dbGet("sessions", sessionId);
    if (!session) throw new Error(`Session ${sessionId} not found`);
    session.snapshots.push(snapshot);
    const autos = session.snapshots.filter((s) => s.label === "auto");
    if (autos.length > MAX_AUTO_SNAPSHOTS) {
      const toDrop = new Set(
        autos.slice(0, autos.length - MAX_AUTO_SNAPSHOTS).map((s) => s.id),
      );
      session.snapshots = session.snapshots.filter((s) => !toDrop.has(s.id));
    }
    await dbPut("sessions", session);
    return session;
  },

  async addTelemetry(sessionId: string, event: TelemetryEvent): Promise<void> {
    const session = await dbGet("sessions", sessionId);
    if (!session) return;
    session.telemetry.push(event);
    // Cap telemetry so a long session can't grow unbounded.
    if (session.telemetry.length > 500) {
      session.telemetry = session.telemetry.slice(-500);
    }
    await dbPut("sessions", session);
  },

  latestSnapshot(session: Session): FsSnapshot | undefined {
    if (session.finalSnapshotId) {
      const final = session.snapshots.find(
        (s) => s.id === session.finalSnapshotId,
      );
      if (final) return final;
    }
    return session.snapshots[session.snapshots.length - 1];
  },
};

// ---------- reports ----------

export const reportRepo = {
  async get(sessionId: string): Promise<InterviewReport | undefined> {
    return dbGet("reports", sessionId);
  },

  async getAll(): Promise<InterviewReport[]> {
    const all = await dbGetAll("reports");
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },

  async save(report: InterviewReport): Promise<void> {
    await dbPut("reports", report);
  },
};
