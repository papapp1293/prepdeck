import type { ProjectChallenge } from "@/lib/schema/challenge";
import { STANDARD_RUBRIC } from "@/lib/schema/challenge";
import { makeProjectStarter, mulberry32, pick } from "../template";

const AIRPORTS = [
  "JFK", "SFO", "ORD", "DEN", "SEA", "ATL", "LAX", "BOS", "MIA", "IAD",
] as const;
const AIRLINES = ["Meridian", "Northline", "Pacifica", "Atlas Air", "Vector"] as const;
const STATUSES = ["on-time", "delayed", "boarding", "departed", "cancelled"] as const;

function makeFlights(): string {
  const rng = mulberry32(20260723);
  const flights = Array.from({ length: 180 }, (_, i) => {
    const origin = pick(rng, AIRPORTS);
    let destination = pick(rng, AIRPORTS);
    while (destination === origin) destination = pick(rng, AIRPORTS);
    const status = pick(rng, STATUSES);
    const hour = Math.floor(rng() * 24);
    const minute = Math.floor(rng() * 12) * 5;
    const delay =
      status === "delayed" ? 15 + Math.floor(rng() * 18) * 5 : 0;
    return {
      id: `FL-${1000 + i}`,
      airline: pick(rng, AIRLINES),
      flightNumber: `${pick(rng, ["MR", "NL", "PC", "AT", "VC"])}${100 + Math.floor(rng() * 900)}`,
      origin,
      destination,
      scheduledDeparture: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      status,
      delayMinutes: delay,
      gate: `${pick(rng, ["A", "B", "C", "D"])}${1 + Math.floor(rng() * 28)}`,
      passengers: 40 + Math.floor(rng() * 180),
    };
  });
  return JSON.stringify({ flights }, null, 2);
}

const APP_TSX = `import { useEffect, useState } from "react";
import { fetchJson } from "./api";
import type { Flight, FlightsResponse } from "./types";

/**
 * Starting point. It fetches the data and dumps it raw — everything else
 * (layout, filtering, sorting, states) is yours to design.
 */
export default function App() {
  const [flights, setFlights] = useState<Flight[] | null>(null);

  useEffect(() => {
    fetchJson<FlightsResponse>("/data/flights.json").then((res) =>
      setFlights(res.flights)
    );
  }, []);

  return (
    <div style={{ padding: 24 }}>
      <h1>Flight Operations Desk</h1>
      <pre>{JSON.stringify(flights?.slice(0, 3), null, 2)}</pre>
    </div>
  );
}
`;

const TYPES_TS = `export type FlightStatus =
  | "on-time"
  | "delayed"
  | "boarding"
  | "departed"
  | "cancelled";

export interface Flight {
  id: string;
  airline: string;
  flightNumber: string;
  origin: string;
  destination: string;
  /** "HH:MM" local time */
  scheduledDeparture: string;
  status: FlightStatus;
  delayMinutes: number;
  gate: string;
  passengers: number;
}

export interface FlightsResponse {
  flights: Flight[];
}
`;

const README = `# Flight Operations Desk

You are building an internal tool for airport operations staff who monitor
today's departures and react to problems (delays, cancellations) quickly.

## The brief

Ops staff currently work from a raw data dump. Build them a **departures
board** they could actually use during a shift:

1. **Show today's departures** in a scannable table or board.
2. **Filtering** — at minimum by status and by origin airport; free-text
   search across flight number / airline is a plus.
3. **Sorting** — at least by scheduled departure time and by delay.
4. **Make problems visible.** Delayed and cancelled flights are what staff
   care about most — the UI should surface them without the user hunting.
5. **Handle the real world.** The API is slow and **occasionally fails**
   (see \`src/api.ts\` — do not modify it). Loading, error, and empty states
   are part of the job.

## Constraints & notes

- Data: \`GET /data/flights.json\` via the provided \`fetchJson\` helper.
- No component libraries — the UI is yours. Plain CSS / inline styles are fine.
- You may add dependencies if you need them (\`npm install ...\` works), but
  be prepared to justify each one.
- Prioritize ruthlessly. A polished subset beats a broken superset. Leave
  \`// TODO\` notes or a short section in this README for what you'd do with
  more time.

## What we look at

How you organize information for the user, the quality and clarity of the UI,
code structure and readability, and how the app behaves when the backend
misbehaves.
`;

const INTERVIEWER_NOTES = `Strong solutions typically:
- Derive filtered/sorted rows with useMemo from raw data + filter state, not by mutating a copy in state.
- Debounce or at least cheaply handle the free-text search.
- Encode status as a visual system (color + label, not color alone) and surface delayed/cancelled via sorting defaults, a summary strip, or pinned sections.
- Wrap the flaky fetch with retry and/or a clear error state with a retry affordance; distinguish first-load failure from refresh failure.
- Split App into Table/Filters/StatusBadge-level components with typed props.
Common shortcuts to probe:
- Fetch logic inline in the component with no cancellation or failure handling (the 8% failure rate makes this visible — ask if they noticed).
- Sorting by string compare on "HH:MM" (works here — do they know why? what if times crossed midnight?).
- Filter state as several useStates vs one reducer/object — either is fine; probe whether the choice was deliberate.
- Accessibility: is the table a real <table>? Are controls labeled?
Good probes: why this default sort; how would this scale to 10k rows (virtualization); where would client state break down and push you to a server-driven approach; what breaks if the API returns malformed rows.`;

export const flightDesk: ProjectChallenge = {
  id: "flight-desk",
  kind: "project",
  title: "Flight Operations Desk",
  archetype: "data-table",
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
    dataAssets: { "flights.json": makeFlights() },
    flakyApi: true,
  }),
};
