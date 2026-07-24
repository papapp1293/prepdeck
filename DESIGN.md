# PrepDeck — HackerRank-Style Interview Replicator

> Practice frontend take-home challenges in a realistic in-browser IDE, then get grilled by an
> AI interviewer on the decisions you made — the way a real follow-up call works.

**Status:** Design · **Target:** portfolio-quality open-source project · **Author:** [@papapp1293](https://github.com/papapp1293)

---

## 1. Problem & Goals

Interview processes like Palantir's frontend loop have two halves:

1. A **timed take-home** (90 min) on HackerRank: build a small React+TS app from a starter
   template, with a full editor, dependency installation, and a live-running app.
2. A **follow-up call** (45 min) where an engineer probes your approach, tradeoffs, and what
   you'd do with more time.

Existing prep tools cover neither well. LeetCode-style sites don't simulate *project* work under
time pressure, and nothing simulates the follow-up conversation — which is where most
candidates are actually weakest.

### Goals

| # | Goal | Priority |
|---|------|----------|
| G1 | In-browser IDE that faithfully replicates the HackerRank frontend project environment: file tree, editor, terminal, `npm install`, live preview, countdown timer | **Must** |
| G2 | Challenge library + LLM-generated challenges matching real take-home patterns (data-dense dashboards, CRUD UIs, API-driven views) | **Must** |
| G3 | AI interviewer that analyzes the submitted code, extracts discussion points, conducts a mock 45-min conversation, and grades the answers | **Must** |
| G4 | Session persistence: timer survives reloads, work is snapshotted, sessions are reviewable later | **Must** |
| G5 | OA / algorithm round mode (single-problem, test-case judged) reusing the same IDE shell | Plus |
| G6 | Voice-mode interview (speak your answers instead of typing) | Plus |
| G7 | Zero-cost public demo deployment | Should |

### Non-goals

- Multi-user accounts, teams, or a backend database (v1 is local-first).
- Replicating HackerRank pixel-for-pixel — we replicate the *workflow and pressure*, not the brand.
- Languages beyond TypeScript/JavaScript in v1 (the runner abstraction leaves room).

---

## 2. The Core Architectural Decision: Where Does User Code Run?

This decides everything else.

| Option | How | Verdict |
|--------|-----|---------|
| **A. WebContainers** (StackBlitz `@webcontainer/api`) | Full Node.js runtime compiled to WASM, running in the browser tab. Real `npm install`, real Vite dev server, real shell — no backend at all. | ✅ **Chosen** |
| B. Server-side Docker sandboxes | Spin a container per session, proxy a terminal over WebSocket. | ❌ Real infra cost, cold starts, security surface, can't host a free demo |
| C. Fake it (in-browser bundler like esbuild-wasm, no terminal) | Transpile + render in an iframe. | ❌ No `npm install`, no terminal — fails the fidelity requirement |

**Why WebContainers wins:** the take-home explicitly involves installing dependencies and
running the app locally. WebContainers gives that experience with *zero server infrastructure*,
which means the demo deploys free to Vercel and never has an idle-cost problem. It's also a
genuinely interesting piece of tech to discuss in interviews about this project itself.

**Constraints it imposes (accepted):**
- Requires cross-origin isolation (`COOP: same-origin`, `COEP: require-corp` headers) — set via
  Next.js headers config. All embedded third-party resources must be CORP-compatible.
- Chromium + Firefox + recent Safari only. Fine for a dev-tool audience.
- Free for open-source/personal use under StackBlitz's license (this repo qualifies).
- Node-only runtime — which is exactly why G5 (algorithm mode) starts TS/JS-only.

---

## 3. System Overview

```mermaid
flowchart LR
    subgraph Browser["Browser (client — all user code execution)"]
        Shell["IDE Shell\n(file tree · Monaco · xterm · timer)"]
        WC["WebContainer\n(npm install · vite dev · shell)"]
        Preview["Preview iframe"]
        Store["IndexedDB\n(sessions · snapshots · reports)"]
        Shell <--> WC
        WC --> Preview
        Shell --> Store
    end

    subgraph Next["Next.js server (thin)"]
        API["/api/llm proxy\n(streaming, key server-side)"]
    end

    subgraph LLM["Anthropic API"]
        Gen["Challenge generation"]
        Analyze["Code analysis"]
        Interview["Interviewer + grader"]
    end

    Shell -->|"generate / analyze / interview"| API --> LLM
```

Three subsystems, one app:

1. **Workbench** — the HackerRank-like IDE (client-only).
2. **Challenge Engine** — schema, curated library, LLM generation (client + LLM proxy).
3. **Interview Engine** — code analysis → mock interview → graded report (client + LLM proxy).

---

## 4. Tech Stack

| Concern | Choice | Why |
|---------|--------|-----|
| Framework | **Next.js 15 (App Router) + React 19 + TypeScript** | API routes give a server-side home for the LLM key; static-friendly; Vercel headers config for COOP/COEP |
| Code execution | **`@webcontainer/api`** | See §2 |
| Editor | **Monaco** (`@monaco-editor/react`) | The editor HackerRank actually embeds; first-class TS diagnostics |
| Terminal | **xterm.js** wired to WebContainer `spawn('jsh')` | Real interactive shell |
| Styling / UI | **Tailwind CSS + shadcn/ui** | Fast path to a polished, consistent UI (itself a portfolio signal) |
| IDE state | **Zustand** | Small, no-boilerplate stores for panes/tabs/timer |
| Persistence | **IndexedDB** via `idb` | FS snapshots are too big for localStorage; local-first, no DB to run |
| Validation | **Zod** | Challenge schema + LLM output validation (LLMs return JSON; never trust it unparsed) |
| LLM | **Anthropic API** (`claude-sonnet-5`) via streaming proxy route | Generation, analysis, interviewing, grading |
| Testing | **Vitest** (units: schema, timer, snapshot diff) + **Playwright** (smoke: boot IDE, run challenge) | |
| Deploy | **Vercel** | Free tier, header config, preview deploys |

**API key strategy:** the deployed demo runs in **BYO-key mode** — visitors paste their own
Anthropic key, held in memory/localStorage client-side and forwarded per-request through the
proxy (never logged). Locally, `.env` supplies the key. This keeps a public demo from burning
money while keeping the key out of client bundles in the normal case.

---

## 5. Data Model

```ts
// packages: src/lib/schema/ — all Zod-validated

type ChallengeKind = 'project' | 'algorithm';        // G5 extensibility point

interface ChallengeBase {
  id: string;
  kind: ChallengeKind;
  title: string;
  archetype: string;          // e.g. 'data-dashboard', 'booking-flow', 'crud-admin'
  difficulty: 'junior' | 'mid' | 'senior';
  durationMinutes: number;    // 90 for take-homes
  readme: string;             // markdown shown in the instructions pane
  rubric: RubricDimension[];  // used by the grader
  interviewerNotes: string;   // hidden: what a strong solution does; seeds interview questions
}

interface ProjectChallenge extends ChallengeBase {
  kind: 'project';
  starterFiles: Record<string, string>;  // path -> content; a full Vite+React+TS template
  dataAssets: Record<string, string>;    // mock JSON APIs / fixtures the app consumes
  devServer: { command: string; port: number };   // e.g. `npm run dev`, 5173
}

interface AlgorithmChallenge extends ChallengeBase {  // G5 (plus)
  kind: 'algorithm';
  starterFiles: Record<string, string>;  // solution stub + local runner
  testCases: { input: string; expected: string; hidden: boolean }[];
  judgeCommand: string;                  // e.g. `npm test -- --reporter=json`
}

interface Session {
  id: string;
  challengeId: string;
  startedAt: number;
  deadlineAt: number;                    // wall-clock; timer keeps counting when tab closed
  status: 'active' | 'submitted' | 'expired';
  snapshots: FsSnapshot[];               // periodic autosaves (every 2 min, debounced)
  finalSnapshot?: FsSnapshot;
  telemetry: TelemetryEvent[];           // file saves, terminal commands, preview reloads
}

interface RubricDimension {
  id: string;                            // 'ux-judgment' | 'code-structure' | 'tradeoffs' | ...
  description: string;
  weight: number;
}

interface InterviewReport {
  sessionId: string;
  talkingPoints: TalkingPoint[];         // extracted from code analysis, with file:line refs
  transcript: InterviewTurn[];
  scores: { dimensionId: string; score: 1|2|3|4|5; evidence: string; betterAnswer?: string }[];
  overall: { score: number; strengths: string[]; gaps: string[]; nextSteps: string[] };
}
```

The `kind` discriminator is the whole extensibility story: the IDE shell, timer, session
persistence, and interview engine are kind-agnostic; only the **runner** differs (see §6.3).

---

## 6. Subsystem Design

### 6.1 Workbench (the IDE)

Layout mirrors HackerRank's project environment:

```
┌────────────────────────────────────────────────── ⏱ 71:23 ─┐
│ Instructions │ Files │  Editor (Monaco, tabs)  │  Preview   │
│  (markdown,  │ tree  │                         │  (iframe)  │
│   resizable) │       ├─────────────────────────┤            │
│              │       │  Terminal (xterm.js)    │            │
└──────────────┴───────┴─────────────────────────┴────────────┘
                                            [ Submit challenge ]
```

**Boot sequence** (the critical path — target < 15 s to interactive):
1. Load challenge → `WebContainer.boot()` → `mount(starterFiles)`.
2. Spawn `npm install` streaming into the terminal (dependencies pre-pruned in templates to
   keep installs fast).
3. Spawn dev server; listen for WebContainer's `server-ready` event → point preview iframe at it.
4. Start timer only when the user clicks **Start** on the pre-brief screen (mirrors the real
   flow where opening the link starts the clock — the pre-brief warns them exactly like the
   real email does).

**Timer semantics (G4):** `deadlineAt` is absolute wall-clock time persisted in IndexedDB.
Closing the tab does not pause it — reopening resumes from real elapsed time, expired sessions
lock into review-only mode. This replicates the real "timer counts down even if you log out"
pressure, which is half the point of practicing.

**Snapshots:** the WebContainer FS is exported (`fs.export`-style walk, node_modules excluded)
every 2 minutes and on submit. Snapshots are stored content-addressed in IndexedDB so
unchanged files across snapshots cost nothing. Final snapshot + starter template = the diff
the interviewer works from.

### 6.2 Challenge Engine

Two sources, one schema:

- **Curated library (ships in-repo):** 4–6 hand-built challenges modeled on real take-home
  patterns — for the Palantir case specifically, data-dense archetypes: a filterable/sortable
  data table over a mock API, a metrics dashboard, an entity-detail master/detail view, a
  booking/scheduling flow. Each includes starter template, fixtures, rubric, interviewer notes.
  *(Deliberately no scraping of HackerRank content — ToS risk, and this repo is public.
  Patterns are reconstructed from public descriptions of these challenges.)*
- **LLM generation:** user picks archetype + difficulty + a theme ("logistics", "finance", …);
  the generator prompt produces `readme`, `dataAssets`, `rubric`, and `interviewerNotes`
  against a **fixed starter template** (we do not let the LLM write the build config — templates
  are known-good Vite+React+TS setups; the LLM only varies the problem, data, and docs).
  Output is Zod-validated; invalid generations retry once with the validation errors fed back.

### 6.3 Runner Abstraction (G5)

```ts
interface ChallengeRunner {
  boot(container: WebContainer, challenge: Challenge): Promise<void>;
  onSubmit(container: WebContainer): Promise<SubmissionArtifact>;
}
// ProjectRunner: dev server + preview iframe; artifact = FS snapshot + diff
// AlgorithmRunner (plus): "Run tests" button executes judgeCommand, parses JSON reporter
//   output into a visible/hidden test-case results panel; artifact = solution + results
```

The OA mode is therefore: same shell, no preview pane, test-results panel instead, single-file
focus. TS/JS only at first (WebContainer is a Node runtime); the interface leaves room for a
future Pyodide-based Python runner without touching the shell.

### 6.4 Interview Engine

Three phases, all driven off the `SubmissionArtifact` + challenge `rubric` + `interviewerNotes`:

```mermaid
sequenceDiagram
    participant S as Submission (diff + telemetry)
    participant A as Analyzer (LLM pass 1)
    participant I as Interviewer (LLM chat)
    participant G as Grader (LLM pass 3)

    S->>A: diff vs starter, file manifest, deps added, terminal history
    A->>I: 5–8 TalkingPoints (each: claim + file:line evidence + probe questions)
    I->>I: 45-min conversation state machine
    I->>G: full transcript + rubric
    G->>G: per-dimension scores with evidence + model answers
```

**Analyzer** produces *grounded* talking points — every point must cite `file:line` from the
actual diff (hallucination guard: cited ranges are verified to exist before being shown).
Typical points: state-management choice, component decomposition, data-fetch/error/loading
handling, accessibility, what was left unpolished, suspicious copy-paste.

**Interviewer** is a stateful chat, not a Q&A list. Conversation state machine:
`opening` ("walk me through your approach") → `deep-dive` (per talking point, with follow-ups
that push one level deeper each time the answer stays surface-level) → `tradeoffs` ("why X over
Y") → `ai-usage` ("where did AI help, where did it get in the way" — this is explicitly in the
real evaluation) → `more-time` → `wrap`. The engine tracks which rubric dimensions have
evidence so it steers questions toward uncovered ones. Optional 45-min soft timer.
*Plus (G6):* Web Speech API for voice-in/voice-out — answering out loud is materially harder
than typing, and closer to the real call.

**Grader** scores each rubric dimension 1–5 with quoted evidence from the transcript, a
"what a stronger answer sounds like" example per weak dimension, and concrete next steps.
Rendered as a report card; exportable as markdown. Grading prompts use few-shot anchor answers
(a 2/5 vs 5/5 sample answer per dimension) to stabilize scoring across runs.

---

## 7. App Structure & Routes

```
src/
  app/
    page.tsx                    # dashboard: library, generate, past sessions/reports
    challenge/[id]/page.tsx     # pre-brief: instructions, rules, [Start — timer warning]
    session/[id]/page.tsx       # the Workbench
    interview/[sessionId]/page.tsx
    report/[sessionId]/page.tsx
    api/llm/route.ts            # streaming Anthropic proxy (BYO-key aware)
  modules/
    workbench/                  # shell, panes, monaco/xterm/webcontainer glue, timer
    challenges/                 # schema, library/, generator/
    runner/                     # ChallengeRunner + project/, algorithm/
    interview/                  # analyzer/, interviewer/, grader/, prompts/
    storage/                    # IndexedDB repositories, snapshot store
  lib/                          # shared utils, zod schemas
```

Module boundaries are enforced socially + via ESLint import rules (`modules/*` may depend on
`lib`, never on each other's internals) — a small thing that reads well in code review.

---

## 8. Milestones

| Milestone | Scope | Definition of done |
|-----------|-------|--------------------|
| **M1 — Workbench core** | WebContainer boot, Monaco + tabs, xterm terminal, preview pane, one hardcoded challenge, timer | Complete a real 90-min practice run end-to-end locally |
| **M2 — Sessions** | IndexedDB persistence, wall-clock timer, snapshots, submit flow, expired-session lockout | Close tab mid-session, reopen, timer correct; submission diff viewable |
| **M3 — Challenge engine** | Schema, 4 curated challenges, LLM generator + validation, dashboard UI | Generate a novel valid challenge and complete it |
| **M4 — Interview engine** | Analyzer, interviewer chat, grader, report page | Full loop: build → interviewed → graded report with cited evidence |
| **M5 — Polish & ship** | Landing page, README with demo GIF, BYO-key mode, Vercel deploy, Playwright smoke suite | Public URL a stranger can use start-to-finish |
| **M6 (plus) — OA mode** | AlgorithmRunner, test-case panel, 3 sample problems | Solve a TS algorithm problem with hidden tests, then get interviewed on it |
| **M7 (plus) — Voice** | Speech-to-text answers, TTS questions | Complete an interview hands-free |

M1–M2 are the risk burn-down (all the WebContainer unknowns live there); M4 is the
differentiator; M5 is what makes it a resume piece.

---

## 9. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| COOP/COEP isolation breaks third-party embeds (fonts, images) | Self-host all assets; CI Playwright check that the container boots on the deployed URL |
| `npm install` slow in-browser (~30–60 s cold) | Prune template deps; show install progress in terminal as part of the "realism"; investigate WebContainer snapshot-mount of `node_modules` |
| LLM returns malformed challenge/grading JSON | Zod validation + one repair retry with errors fed back; never render unvalidated output |
| Interviewer hallucinates code references | Analyzer citations verified against the actual snapshot before use; uncited claims dropped |
| Grading inconsistency run-to-run | Few-shot anchor answers per dimension; temperature 0 for grading pass |
| Public demo API cost | BYO-key mode; no server-side key exposed on the demo |
| Snapshot size in IndexedDB | Exclude `node_modules`/build output; content-addressed dedupe; cap stored sessions with LRU eviction |
| WebContainer licensing | Free for open source; repo is MIT — revisit only if this ever commercializes |

---

## 10. What This Project Signals (resume framing)

- **Systems thinking:** browser-sandboxed code execution, cross-origin isolation, local-first
  persistence — not another CRUD app.
- **LLM engineering beyond "call the API":** schema-validated generation, grounded citation
  verification, conversation state machines, rubric-anchored LLM-as-judge.
- **Product judgment:** the tool exists because the *conversation* is the under-practiced half
  of take-home interviews — the README should lead with that story.
