/** Session and snapshot types persisted in IndexedDB (local-first, no server). */

export interface FsSnapshot {
  id: string;
  at: number;
  label: "auto" | "final";
  /** path -> sha256(content). Blob contents are stored content-addressed. */
  manifest: Record<string, string>;
}

export type TelemetryType =
  | "file-save"
  | "terminal-command"
  | "tests-run"
  | "preview-reload"
  | "submit";

export interface TelemetryEvent {
  at: number;
  type: TelemetryType;
  detail?: string;
}

export type SessionStatus = "active" | "submitted" | "expired";

export interface Session {
  id: string;
  challengeId: string;
  startedAt: number;
  /**
   * Absolute wall-clock deadline. The timer keeps counting while the tab is
   * closed — reopening resumes from real elapsed time, like the real thing.
   */
  deadlineAt: number;
  status: SessionStatus;
  snapshots: FsSnapshot[];
  finalSnapshotId?: string;
  telemetry: TelemetryEvent[];
}

export function remainingMs(session: Session, now = Date.now()): number {
  return Math.max(0, session.deadlineAt - now);
}

export function isExpired(session: Session, now = Date.now()): boolean {
  return now >= session.deadlineAt;
}

export function formatRemaining(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
