import type { ProjectChallenge } from "@/lib/schema/challenge";
import { STANDARD_RUBRIC } from "@/lib/schema/challenge";
import { makeProjectStarter, mulberry32, pick } from "../template";

function makeMetrics(): string {
  const rng = mulberry32(9241);
  const services = ["gateway", "auth", "ingest", "search", "billing"];
  const now = Date.UTC(2026, 6, 23, 12, 0, 0);
  const series = services.map((service) => {
    let latency = 80 + rng() * 120;
    let errorRate = rng() * 0.5;
    const points = Array.from({ length: 48 }, (_, i) => {
      latency = Math.max(20, latency + (rng() - 0.48) * 30);
      errorRate = Math.min(12, Math.max(0, errorRate + (rng() - 0.47) * 0.8));
      // Give one service a visible incident window.
      const inIncident = service === "ingest" && i >= 30 && i <= 38;
      return {
        t: new Date(now - (47 - i) * 30 * 60_000).toISOString(),
        latencyMs: Math.round(inIncident ? latency * 3.2 : latency),
        errorRatePct: Number(
          (inIncident ? errorRate + 9 : errorRate).toFixed(2),
        ),
        requestsPerMin: Math.round(400 + rng() * 900),
      };
    });
    return { service, points };
  });
  return JSON.stringify({ series }, null, 2);
}

function makeIncidents(): string {
  const rng = mulberry32(551);
  const incidents = [
    {
      id: "INC-2101",
      service: "ingest",
      severity: "critical",
      title: "Ingest latency spike after deploy 2026.07.23-a",
      openedAt: "2026-07-23T09:05:00Z",
      status: "investigating",
    },
    {
      id: "INC-2098",
      service: "billing",
      severity: "minor",
      title: "Intermittent 429s from payment provider",
      openedAt: "2026-07-22T21:40:00Z",
      status: "monitoring",
    },
    {
      id: "INC-2093",
      service: "search",
      severity: "major",
      title: "Reindex job stuck, stale results for EU tenants",
      openedAt: "2026-07-22T14:12:00Z",
      status: "resolved",
    },
  ].map((incident) => ({
    ...incident,
    acknowledgedBy: pick(rng, ["dana", "miguel", "priya", null] as const),
  }));
  return JSON.stringify({ incidents }, null, 2);
}

const TYPES_TS = `export interface MetricPoint {
  /** ISO timestamp, 30-minute buckets */
  t: string;
  latencyMs: number;
  errorRatePct: number;
  requestsPerMin: number;
}

export interface ServiceSeries {
  service: string;
  points: MetricPoint[];
}

export interface MetricsResponse {
  series: ServiceSeries[];
}

export type Severity = "minor" | "major" | "critical";

export interface Incident {
  id: string;
  service: string;
  severity: Severity;
  title: string;
  openedAt: string;
  status: "investigating" | "monitoring" | "resolved";
  acknowledgedBy: string | null;
}

export interface IncidentsResponse {
  incidents: Incident[];
}
`;

const APP_TSX = `import { useEffect, useState } from "react";
import { fetchJson } from "./api";
import type { MetricsResponse, IncidentsResponse } from "./types";

/**
 * Starting point: both endpoints fetched, nothing designed. The dashboard —
 * what to show, how to show it, what matters most — is up to you.
 */
export default function App() {
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [incidents, setIncidents] = useState<IncidentsResponse | null>(null);

  useEffect(() => {
    fetchJson<MetricsResponse>("/data/metrics.json").then(setMetrics);
    fetchJson<IncidentsResponse>("/data/incidents.json").then(setIncidents);
  }, []);

  return (
    <div style={{ padding: 24 }}>
      <h1>Service Health</h1>
      <p>{metrics ? \`\${metrics.series.length} services loaded\` : "loading metrics…"}</p>
      <p>{incidents ? \`\${incidents.incidents.length} incidents loaded\` : "loading incidents…"}</p>
    </div>
  );
}
`;

const README = `# Service Health Dashboard

Build a health dashboard for an on-call engineer. They open it when paged and
need to answer, in seconds: **which service is unhealthy, how bad is it, and
is anyone on it?**

## The brief

1. **Per-service health at a glance** — 5 services report latency, error
   rate, and throughput in 30-minute buckets over the last 24h
   (\`/data/metrics.json\`). Design an overview that makes the unhealthy one
   obvious. There *is* an anomaly in the data.
2. **Trends, not just numbers.** Show how metrics moved over the window.
   No chart libraries — a hand-rolled sparkline (SVG or divs) is plenty; how
   you choose to visualize is part of the exercise.
3. **Open incidents** (\`/data/incidents.json\`) belong on the same screen,
   connected to their service. Unacknowledged + severity should drive
   prominence.
4. **Drill-in**: selecting a service should reveal detail (its full series,
   related incidents).

## Constraints & notes

- Use the provided \`fetchJson\` helper; handle loading and error states.
- No chart/component libraries. Other deps: allowed, but justify them.
- Not everything above has to be finished — pick what serves the on-call
  user most and note what you'd do next.

## What we look at

Information hierarchy under pressure, visual encoding choices, component
structure, and whether the code stays readable as the UI gets denser.
`;

const INTERVIEWER_NOTES = `Strong solutions typically:
- Lead with a compact status row/grid (service, current latency, error %, trend sparkline) with the anomalous "ingest" service visually dominant — derived from the *latest* points, not averages that dilute the spike.
- Hand-roll an SVG sparkline (polyline with normalized scales) as a small reusable component with typed props.
- Join incidents to services and use severity + acknowledgedBy=null to rank prominence.
- Keep selection state minimal (selected service id) and derive everything else.
Common shortcuts to probe:
- Averaging the whole 24h window (hides the incident) — ask what "current health" should mean.
- Sparkline scales: per-series vs shared y-scale — tradeoff between comparability and readability; was it a decision?
- Color-only severity encoding (accessibility).
- Two independent fetches with no combined loading/error strategy.
Good probes: how would this update live (polling vs SSE/WebSocket, and what changes in the code); why these thresholds for "unhealthy"; how the drill-in state would map to URL routing; what they'd measure to know the dashboard works for on-call users.`;

export const opsDashboard: ProjectChallenge = {
  id: "ops-dashboard",
  kind: "project",
  title: "Service Health Dashboard",
  archetype: "metrics-dashboard",
  difficulty: "mid",
  durationMinutes: 90,
  readme: README,
  rubric: STANDARD_RUBRIC,
  interviewerNotes: INTERVIEWER_NOTES,
  source: "library",
  devServer: { command: "npm run dev", port: 5173 },
  starterFiles: makeProjectStarter({
    appTsx: APP_TSX,
    extraFiles: { "src/types.ts": TYPES_TS },
    dataAssets: {
      "metrics.json": makeMetrics(),
      "incidents.json": makeIncidents(),
    },
  }),
};
