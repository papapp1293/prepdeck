import { z } from "zod";
import {
  ChallengeSchema,
  STANDARD_RUBRIC,
  type Challenge,
  type ProjectChallenge,
} from "@/lib/schema/challenge";
import { newId } from "@/lib/id";
import { callLlmJson } from "@/lib/llm/client";
import { getLlmSettings } from "@/modules/settings/settings";
import { makeProjectStarter } from "./template";
import { CHALLENGE_LIBRARY } from "./library";

export interface GenerateOptions {
  archetype: "data-table" | "metrics-dashboard" | "master-detail";
  difficulty: "junior" | "mid" | "senior";
  /** Free-text domain, e.g. "logistics", "hospital operations". */
  theme: string;
}

/**
 * What the LLM is allowed to produce. Deliberately narrow: it varies the
 * problem, data, and docs — never the build setup, which comes from the
 * known-good template. Sizes are capped so a runaway generation can't
 * produce an unusable workspace.
 */
const GeneratedContentSchema = z.object({
  title: z.string().min(3).max(80),
  readme: z.string().min(200).max(8000),
  appTsx: z.string().min(100).max(6000),
  typesTs: z.string().min(50).max(4000),
  dataAssets: z
    .record(
      z.string().regex(/^[a-z0-9-]+\.json$/, "filenames must be kebab.json"),
      z.string().min(2).max(60_000),
    )
    .refine((assets) => Object.keys(assets).length <= 2, {
      message: "at most 2 data assets",
    }),
  interviewerNotes: z.string().min(100).max(4000),
  flakyApi: z.boolean(),
});

const GENERATOR_SYSTEM = `You generate frontend take-home challenges for interview practice, modeled on real 90-minute HackerRank build challenges (data-dense internal tools, Palantir-style).

You will receive an archetype, difficulty, and theme. Produce ONLY a JSON object with these fields:
- "title": short challenge title.
- "readme": markdown instructions. Structure: a one-paragraph user scenario, a numbered "The brief" list (4-5 requirements, concrete and UX-focused), "Constraints & notes" (mention the provided fetchJson helper, loading/error states, that scope exceeds 90 minutes and prioritization is expected), and "What we look at".
- "appTsx": contents of src/App.tsx — a MINIMAL starting point that fetches the data with fetchJson from "./api" and renders a raw placeholder. It must compile as-is with React 18 + TypeScript, import types from "./types", and leave all design work to the candidate.
- "typesTs": contents of src/types.ts — TypeScript types matching the data exactly.
- "dataAssets": 1-2 entries, filename -> JSON string. Each JSON payload: 40-120 realistic records consistent with the theme, with enough variety (statuses, priorities, nulls, an embedded anomaly) to make UX decisions interesting. Keys must match typesTs. The app fetches these as /data/<filename>.
- "interviewerNotes": what a strong solution does, common shortcuts to probe, and 4-6 good interview questions specific to this challenge.
- "flakyApi": true if the readme tells candidates the API occasionally fails (do this for roughly half of challenges).

Rules: the fetch path in appTsx must be "/data/<filename>" matching a dataAssets key. No extra dependencies — plain React + TS only. No markdown fences around the JSON. Respond with ONLY the JSON object.`;

export async function generateChallenge(
  options: GenerateOptions,
): Promise<Challenge> {
  const settings = getLlmSettings();
  const challenge =
    settings.provider === "anthropic"
      ? await generateWithLlm(options)
      : generateMock(options);
  // Belt and braces: whatever the source, it must satisfy the full schema.
  return ChallengeSchema.parse(challenge);
}

async function generateWithLlm(
  options: GenerateOptions,
): Promise<ProjectChallenge> {
  const generated = await callLlmJson(GeneratedContentSchema, {
    system: GENERATOR_SYSTEM,
    messages: [
      {
        role: "user",
        content: `archetype: ${options.archetype}\ndifficulty: ${options.difficulty}\ntheme: ${options.theme}`,
      },
    ],
    maxTokens: 12000,
    temperature: 0.8,
  });

  // Every data asset must be valid JSON — parse to verify, store pretty.
  const dataAssets: Record<string, string> = {};
  for (const [name, raw] of Object.entries(generated.dataAssets)) {
    dataAssets[name] = JSON.stringify(JSON.parse(raw), null, 2);
  }

  return {
    id: `gen-${newId().slice(0, 8)}`,
    kind: "project",
    title: generated.title,
    archetype: options.archetype,
    difficulty: options.difficulty,
    durationMinutes: 90,
    readme: generated.readme,
    rubric: STANDARD_RUBRIC,
    interviewerNotes: generated.interviewerNotes,
    source: "generated",
    devServer: { command: "npm run dev", port: 5173 },
    starterFiles: makeProjectStarter({
      appTsx: generated.appTsx,
      extraFiles: { "src/types.ts": generated.typesTs },
      dataAssets,
      flakyApi: generated.flakyApi,
    }),
  };
}

/**
 * Mock generation: clone the library challenge of the same archetype under a
 * themed name. Keeps the whole app usable offline; clearly labeled in the UI.
 */
function generateMock(options: GenerateOptions): ProjectChallenge {
  const base = CHALLENGE_LIBRARY.find(
    (c): c is ProjectChallenge =>
      c.kind === "project" && c.archetype === options.archetype,
  );
  if (!base) throw new Error(`No library archetype ${options.archetype}`);
  const themeLabel =
    options.theme.trim().length > 0 ? options.theme.trim() : "practice";
  return {
    ...base,
    id: `gen-${newId().slice(0, 8)}`,
    title: `${base.title} (${themeLabel} rerun)`,
    difficulty: options.difficulty,
    source: "generated",
    readme:
      `> **Mock-mode generation.** This is a rerun of the "${base.title}" challenge — ` +
      `switch the AI provider to Claude in Settings to generate genuinely novel ` +
      `challenges themed around "${themeLabel}".\n\n` + base.readme,
  };
}
