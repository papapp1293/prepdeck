"use client";

import { useEffect, useRef, useState } from "react";
import {
  formatRemaining,
  remainingMs,
  type Session,
} from "@/lib/schema/session";

interface TimerBadgeProps {
  session: Session;
  onExpire: () => void;
}

export function TimerBadge({ session, onExpire }: TimerBadgeProps) {
  const [remaining, setRemaining] = useState(() => remainingMs(session));
  const expiredFiredRef = useRef(false);

  useEffect(() => {
    const interval = setInterval(() => {
      const ms = remainingMs(session);
      setRemaining(ms);
      if (ms <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpire();
      }
    }, 500);
    return () => clearInterval(interval);
  }, [session, onExpire]);

  const minutes = remaining / 60_000;
  const tone =
    session.status !== "active" || remaining <= 0
      ? "border-zinc-700 bg-zinc-800 text-zinc-400"
      : minutes > 10
        ? "border-emerald-800 bg-emerald-950/60 text-emerald-300"
        : minutes > 3
          ? "border-amber-700 bg-amber-950/60 text-amber-300"
          : "border-red-700 bg-red-950/60 text-red-300 animate-pulse";

  return (
    <span
      className={`rounded-md border px-2.5 py-1 font-mono text-sm tabular-nums ${tone}`}
      title="Wall-clock deadline — closing the tab does not pause it"
    >
      ⏱ {session.status === "active" ? formatRemaining(remaining) : "ended"}
    </span>
  );
}
