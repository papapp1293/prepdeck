import type { ProjectChallenge } from "@/lib/schema/challenge";
import { STANDARD_RUBRIC } from "@/lib/schema/challenge";
import { makeProjectStarter, mulberry32, pick } from "../template";

const CATEGORIES = ["fraud", "compliance", "access-request", "data-quality"] as const;
const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
const ANALYSTS = ["dana", "miguel", "priya", "sam", null, null] as const;

const SUMMARIES: Record<(typeof CATEGORIES)[number], string[]> = {
  fraud: [
    "Card testing pattern across 14 accounts",
    "Chargeback spike from single merchant",
    "Login velocity anomaly, shared device fingerprint",
    "Refund abuse loop flagged by rules engine",
  ],
  compliance: [
    "KYC document mismatch on business account",
    "Sanctions screening near-match requires review",
    "Transaction report overdue for filing",
    "PEP status change on existing customer",
  ],
  "access-request": [
    "Analyst requests elevated dataset access",
    "Third-party auditor needs read-only export",
    "Expired credential renewal for service account",
    "Cross-team data share approval pending",
  ],
  "data-quality": [
    "Duplicate entity records after import",
    "Address normalization failures in batch 8817",
    "Missing timestamps on ingest stream",
    "Schema drift detected in vendor feed",
  ],
};

function makeCases(): string {
  const rng = mulberry32(77123);
  const now = Date.UTC(2026, 6, 23, 12, 0, 0);
  const cases = Array.from({ length: 60 }, (_, i) => {
    const category = pick(rng, CATEGORIES);
    const priority = pick(rng, PRIORITIES);
    const ageHours = Math.floor(rng() * 96);
    const notes = Array.from(
      { length: Math.floor(rng() * 3) },
      (_, noteIdx) => ({
        author: pick(rng, ANALYSTS.filter(Boolean) as string[]),
        at: new Date(now - (ageHours - noteIdx) * 3_600_000).toISOString(),
        text: pick(rng, [
          "Requested additional documents from customer.",
          "Escalated to L2 for secondary review.",
          "Pattern matches previous cluster, linking cases.",
          "Waiting on upstream team, blocked.",
          "Initial triage done, needs deeper look.",
        ]),
      }),
    );
    return {
      id: `CASE-${3000 + i}`,
      category,
      priority,
      summary: pick(rng, SUMMARIES[category]),
      openedAt: new Date(now - ageHours * 3_600_000).toISOString(),
      assignee: pick(rng, ANALYSTS),
      status: pick(rng, ["open", "in-review", "blocked", "resolved"] as const),
      riskScore: Math.round(rng() * 100),
      notes,
    };
  });
  return JSON.stringify({ cases }, null, 2);
}

const TYPES_TS = `export type Category =
  | "fraud"
  | "compliance"
  | "access-request"
  | "data-quality";
export type Priority = "low" | "medium" | "high" | "urgent";
export type CaseStatus = "open" | "in-review" | "blocked" | "resolved";

export interface CaseNote {
  author: string;
  at: string;
  text: string;
}

export interface Case {
  id: string;
  category: Category;
  priority: Priority;
  summary: string;
  openedAt: string;
  assignee: string | null;
  status: CaseStatus;
  riskScore: number;
  notes: CaseNote[];
}

export interface CasesResponse {
  cases: Case[];
}
`;

const APP_TSX = `import { useEffect, useState } from "react";
import { fetchJson } from "./api";
import type { Case, CasesResponse } from "./types";

/**
 * Starting point: the case list is fetched and dumped. Master/detail layout,
 * triage actions, and everything else is yours to design.
 */
export default function App() {
  const [cases, setCases] = useState<Case[] | null>(null);

  useEffect(() => {
    fetchJson<CasesResponse>("/data/cases.json").then((res) =>
      setCases(res.cases)
    );
  }, []);

  return (
    <div style={{ padding: 24 }}>
      <h1>Case Triage</h1>
      <p>{cases ? \`\${cases.length} cases loaded\` : "loading…"}</p>
    </div>
  );
}
`;

const README = `# Case Triage Queue

Analysts work through a queue of investigation cases. Build the tool they
triage in: a **master/detail** view where they scan the queue, open a case,
and act on it.

## The brief

1. **Queue (master)** — 60 open cases from \`/data/cases.json\`. Make the
   queue scannable: priority, age, category, assignment at a glance. Support
   at least filtering by status/category and a sort that reflects triage
   order (what *should* an analyst look at first?).
2. **Case detail** — selecting a case shows its full record, including notes.
3. **Actions (local state only, no persistence needed):**
   - assign / unassign to an analyst,
   - change status (open → in-review → resolved / blocked),
   - add a note.
   The queue must reflect these changes immediately.
4. **Empty & edge states** — unassigned cases, cases with no notes, filters
   matching nothing.

## Constraints & notes

- Use the provided \`fetchJson\` helper; handle loading and error states.
- No component libraries; other deps allowed with justification.
- Scope is deliberately more than 90 minutes — choose what matters most and
  write down what you cut.

## What we look at

State modeling (the actions mutate a list you also filter/sort — how do you
keep that sane?), layout and hierarchy of the two panes, and code structure
as the feature count grows.
`;

const INTERVIEWER_NOTES = `Strong solutions typically:
- Keep a single normalized source of truth (cases by id) and derive the visible queue via filter/sort; actions update the record, never a filtered copy.
- Use a reducer (or small custom hook) once actions multiply — assign/status/note as typed actions.
- Choose a deliberate triage sort (e.g. priority desc, then age desc, unassigned boosted) and can defend it in user terms.
- Handle selection edge cases: selected case filtered out, resolved case leaving the default view.
- Detail pane as its own component tree with narrow, typed props (case + action callbacks) rather than reaching into App state.
Common shortcuts to probe:
- Duplicating the selected case in state (object copy) so edits desync from the list — classic; ask how they'd catch it.
- Sorting inside render without memo (fine at 60 rows — do they know when it stops being fine?).
- Status transitions unconstrained (resolved → open allowed? was that considered?).
- Note timestamps/authors hardcoded.
Good probes: why reducer vs useState (or vice versa); how this maps to a real backend (optimistic updates, conflict handling); URL as state for selection/filters; how they'd test the reducer logic.`;

export const caseTriage: ProjectChallenge = {
  id: "case-triage",
  kind: "project",
  title: "Case Triage Queue",
  archetype: "master-detail",
  difficulty: "senior",
  durationMinutes: 90,
  readme: README,
  rubric: STANDARD_RUBRIC,
  interviewerNotes: INTERVIEWER_NOTES,
  source: "library",
  devServer: { command: "npm run dev", port: 5173 },
  starterFiles: makeProjectStarter({
    appTsx: APP_TSX,
    extraFiles: { "src/types.ts": TYPES_TS },
    dataAssets: { "cases.json": makeCases() },
  }),
};
