/** Judged test-case results for algorithm (OA) challenges. */

export const RESULTS_MARKER = "@@PREPDECK_RESULTS@@";

export interface TestResult {
  name: string;
  hidden: boolean;
  pass: boolean;
  ms: number;
  error: string | null;
  /** JSON strings; null for hidden cases (not revealed). */
  expected: string | null;
  actual: string | null;
}

/**
 * Extract the machine-readable results line from raw judge output.
 * Returns null when no marker line is present (e.g. the runner crashed).
 */
export function parseJudgeOutput(output: string): TestResult[] | null {
  const markerIndex = output.lastIndexOf(RESULTS_MARKER);
  if (markerIndex === -1) return null;
  const after = output.slice(markerIndex + RESULTS_MARKER.length);
  const line = after.split("\n")[0].trim();
  try {
    const parsed = JSON.parse(line) as { results?: unknown };
    if (!Array.isArray(parsed.results)) return null;
    return parsed.results as TestResult[];
  } catch {
    return null;
  }
}
