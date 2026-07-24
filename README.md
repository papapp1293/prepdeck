# PrepDeck

[![CI](https://github.com/papapp1293/prepdeck/actions/workflows/ci.yml/badge.svg)](https://github.com/papapp1293/prepdeck/actions/workflows/ci.yml)

**Practice the take-home *and* the conversation after it.**

Take-home interviews have two halves: a timed build challenge on a platform
like HackerRank, and a follow-up call where an engineer probes your approach,
tradeoffs, and judgment. Every prep tool targets the first half. PrepDeck
simulates both:

1. **A HackerRank-style IDE in your browser** — file tree, Monaco editor, a
   real terminal, real `npm install`, a live-running Vite dev server, and a
   90-minute wall-clock timer that keeps counting if you close the tab.
2. **An AI interviewer** that diffs your submission against the starter,
   extracts discussion points *grounded in your actual code*, runs a mock
   45-minute conversation, and grades your answers against a rubric — with
   quoted evidence and "what a stronger answer sounds like" examples.

No accounts, no backend database: everything runs client-side and persists in
your browser. Deployable to Vercel for free.

## How it works

```mermaid
flowchart LR
    A[Pick / generate<br/>challenge] --> B[Build in the<br/>in-browser IDE]
    B --> C[Submit or<br/>time out]
    C --> D[Analyzer reads<br/>your diff]
    D --> E[Mock interview<br/>chat or voice]
    E --> F[Graded report<br/>per rubric dimension]
```

- **Code execution:** [WebContainers](https://webcontainers.io) — a Node.js
  runtime compiled to WASM running in the tab. `npm install` and the dev
  server are real; no server infrastructure exists at all.
- **Challenges:** a curated library (data-dense internal tools: departures
  board, service-health dashboard, case triage queue — plus two OA-style
  algorithm problems with hidden test cases), and an LLM generator that
  produces novel briefs, datasets, and interviewer notes against a fixed
  known-good React + TypeScript template. Everything is Zod-validated before
  it reaches your workspace.
- **The interviewer** runs three LLM passes: *analyze* (talking points must
  cite `file:line` in your real submission — citations are verified against
  the snapshot, uncited claims are dropped), *interview* (a conversation
  state machine: walkthrough → deep dives → tradeoffs → "where did AI
  help/hurt you" → "what would you do with more time"), and *grade*
  (rubric-anchored scoring at temperature 0, with few-shot anchor answers).
- **Sessions** persist locally in IndexedDB. The filesystem is snapshotted
  every 2 minutes (content-addressed, so unchanged files cost nothing) and on
  submit. The deadline is absolute wall-clock time — reopening the tab
  resumes from real elapsed time, exactly like the real platform.

## Modes

| Mode | What you get |
|------|--------------|
| **Mock (default)** | Works offline, free. Deterministic interviewer questions and transparent heuristic grading — good for rehearsing the loop. |
| **Claude** | Real challenge generation, code-specific questions, and evidence-quoting grades. Bring your own Anthropic API key (Settings → AI provider), or set `ANTHROPIC_API_KEY` server-side for local dev. Keys are forwarded per-request through a same-origin proxy and never stored server-side. |

### Protecting a hosted demo's API key

If you deploy with `ANTHROPIC_API_KEY` set, visitors can use Claude mode on
*your* credits, so the `/api/llm` proxy enforces an abuse guard (see
[`src/modules/quota`](src/modules/quota)):

- **Per-visitor quota** — an anonymous cookie gets ~2 full interview loops
  (`QUOTA_VISITOR_REQUESTS`, default 30), with a hashed-IP backstop so clearing
  cookies doesn't reset it.
- **Hard monthly spend cap** — every call's real token cost is metered from the
  Anthropic `usage` response; once the month's total hits `QUOTA_MONTHLY_USD_CAP`
  (default $100) the shared key is cut off for everyone.
- **Owner bypass** — set `OWNER_PASSCODE` and enter it in Settings to lift the
  per-visitor limits for yourself. The global cap still binds you — it's there
  to prevent a runaway bill.
- **BYO-key requests skip the guard** — visitors who paste their own key spend
  their own credits and are never metered.

Counters live in **Upstash Redis** (free tier) in production so they survive
serverless cold starts; without it the guard falls back to per-process memory
and logs a warning. All knobs are documented in [`.env.example`](.env.example).

## Running locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Chromium or Firefox recommended (WebContainers
need cross-origin isolation, which the dev server sets up via COOP/COEP
headers).

Optional, for Claude mode without pasting a key in the UI:

```bash
cp .env.example .env   # then add your ANTHROPIC_API_KEY
```

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm test` | Unit tests (vitest) — schema validation, diff engine, snapshot hashing, timer math, citation verification, judge-output parsing, and reference solutions proving every shipped algorithm test case is solvable |
| `npm run typecheck` | `tsc --noEmit` |

## Architecture

```
src/
  app/                      # routes: dashboard, pre-brief, session (IDE),
                            # interview, report, /api/llm proxy
  modules/
    workbench/              # WebContainer glue, boot pipeline, Monaco/xterm
                            # panes, timer, submit flow
    challenges/             # schema-validated library + LLM generator
    runner/                 # judge-output contract for algorithm mode
    interview/              # analyzer / interviewer / grader / voice
    storage/                # IndexedDB repos, content-addressed snapshots
    settings/               # provider settings (mock vs Claude, BYO key)
  lib/                      # zod schemas, diff engine, LLM client
```

Design decisions and their rationale live in [DESIGN.md](DESIGN.md).

### Decisions worth noting

- **WebContainers over server-side sandboxes** — full fidelity (`npm
  install`, terminal, dev server) with zero infrastructure, which is what
  makes a free public demo possible. Cost: COOP/COEP headers everywhere, so
  all assets are self-hosted and Monaco is bundled locally instead of loaded
  from its CDN.
- **The LLM is never trusted.** Generated challenges, talking points, and
  grades are all schema-validated with one repair retry; talking-point
  citations are checked against the actual snapshot before an interviewer is
  allowed to use them.
- **Mock mode is a first-class provider,** not a stub: the entire product
  loop works offline, which also makes it testable in CI without an API key.
- **`kind: "project" | "algorithm"`** is the only fork in the data model —
  the IDE shell, timer, snapshots, and the whole interview engine are shared;
  algorithm mode swaps the preview pane for a test-results panel.

## Deploying

Vercel: import the repo, add nothing. The COOP/COEP headers are set in
`next.config.ts`. Leave `ANTHROPIC_API_KEY` unset to run the demo in
BYO-key mode (visitors' keys pass through the proxy per-request and are
never stored or logged).

To let visitors try Claude mode on your key, set `ANTHROPIC_API_KEY` **and**
configure the abuse guard — at minimum a durable store
(`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) so the monthly spend
cap actually holds. See [Protecting a hosted demo's API key](#protecting-a-hosted-demos-api-key).

## License

MIT
