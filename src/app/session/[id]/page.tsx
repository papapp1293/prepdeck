"use client";

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";

// The workbench touches WebContainers, Monaco, and xterm — browser-only.
const Workbench = dynamic(() => import("@/modules/workbench/Workbench"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-zinc-500">
      Loading workbench…
    </div>
  ),
});

export default function SessionPage() {
  const params = useParams<{ id: string }>();
  return <Workbench sessionId={params.id} />;
}
