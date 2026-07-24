"use client";

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";

const InterviewRoom = dynamic(
  () => import("@/modules/interview/InterviewRoom"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-zinc-500">
        Loading interview…
      </div>
    ),
  },
);

export default function InterviewPage() {
  const params = useParams<{ sessionId: string }>();
  return <InterviewRoom sessionId={params.sessionId} />;
}
