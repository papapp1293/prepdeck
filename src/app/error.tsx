"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Route-level error boundary. Without this, an uncaught render error shows a
 * blank page in production. It also gives a readable message for values that
 * aren't real Errors (a failed Worker or aborted stream throws an Event, which
 * otherwise stringifies to the useless "[object Event]").
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[prepdeck] unhandled error:", error);
  }, [error]);

  const message =
    error?.message && error.message !== "[object Event]"
      ? error.message
      : "Something in the browser sandbox failed to load (this is usually a worker or preview stream that was torn down). Your work is snapshotted every two minutes and on submit.";

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-lg font-semibold text-zinc-100">
        Something went wrong
      </h1>
      <p className="max-w-md text-sm leading-relaxed text-zinc-400">{message}</p>
      {error?.digest && (
        <p className="font-mono text-[11px] text-zinc-600">
          digest: {error.digest}
        </p>
      )}
      <div className="mt-2 flex gap-3">
        <button
          onClick={reset}
          className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          Try again
        </button>
        <Link
          href="/"
          className="rounded-md border border-zinc-700 px-4 py-2 text-xs text-zinc-300 hover:border-zinc-500"
        >
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
