import { describe, expect, it } from "vitest";
import {
  formatRemaining,
  isExpired,
  remainingMs,
  type Session,
} from "./session";

const baseSession: Session = {
  id: "s1",
  challengeId: "c1",
  startedAt: 1_000_000,
  deadlineAt: 1_000_000 + 90 * 60_000,
  status: "active",
  snapshots: [],
  telemetry: [],
};

describe("timer math", () => {
  it("remainingMs counts down against wall-clock time", () => {
    expect(remainingMs(baseSession, baseSession.startedAt)).toBe(90 * 60_000);
    expect(remainingMs(baseSession, baseSession.startedAt + 60_000)).toBe(
      89 * 60_000,
    );
  });

  it("remainingMs clamps at zero after the deadline", () => {
    expect(remainingMs(baseSession, baseSession.deadlineAt + 5_000)).toBe(0);
  });

  it("isExpired flips exactly at the deadline", () => {
    expect(isExpired(baseSession, baseSession.deadlineAt - 1)).toBe(false);
    expect(isExpired(baseSession, baseSession.deadlineAt)).toBe(true);
  });

  it("formatRemaining renders mm:ss and h:mm:ss", () => {
    expect(formatRemaining(90 * 60_000)).toBe("1:30:00");
    expect(formatRemaining(89 * 60_000 + 5_000)).toBe("1:29:05");
    expect(formatRemaining(9 * 60_000 + 5_000)).toBe("09:05");
    expect(formatRemaining(0)).toBe("00:00");
  });
});
