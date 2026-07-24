/**
 * The fixed Vite + React + TS starter template every project challenge builds
 * on. Challenges (curated or LLM-generated) only vary the README, the App
 * stub, extra source files, and the mock data — never the build setup, which
 * stays known-good so a generated challenge can't produce a broken workspace.
 */

export interface ProjectTemplateOptions {
  /** Contents of src/App.tsx — the challenge-specific starting point. */
  appTsx: string;
  /** Extra files, path -> content (e.g. "src/types.ts"). */
  extraFiles?: Record<string, string>;
  /** Mock API payloads served from /data/<name>.json. */
  dataAssets?: Record<string, string>;
  /**
   * When true, src/api.ts simulates an unreliable backend (~8% failures) —
   * challenges that set this say so in the README and expect error handling.
   */
  flakyApi?: boolean;
}

const PACKAGE_JSON = `{
  "name": "challenge-app",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.5",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.1",
    "typescript": "^5.5.4",
    "vite": "^5.4.8"
  }
}
`;

const VITE_CONFIG = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
});
`;

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": false,
    "noUnusedParameters": false
  },
  "include": ["src"]
}
`;

const INDEX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Challenge App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

const MAIN_TSX = `import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`;

const STYLES_CSS = `* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  background: #f6f7f9;
  color: #1c2127;
}

#root {
  min-height: 100vh;
}
`;

function apiTs(flaky: boolean): string {
  return `/**
 * Mock API layer. Treat this like a real backend client: it is slow${
   flaky ? " and\n * occasionally fails (~8% of requests)" : ""
 }.
 * Do not modify this file — build your app to cope with it.
 */
export async function fetchJson<T>(path: string): Promise<T> {
  const latency = 250 + Math.random() * 500;
  await new Promise((resolve) => setTimeout(resolve, latency));
${
  flaky
    ? `  if (Math.random() < 0.08) {
    throw new Error("502 Bad Gateway (simulated upstream failure)");
  }
`
    : ""
}  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(\`Request failed: \${res.status} \${res.statusText}\`);
  }
  return res.json() as Promise<T>;
}
`;
}

export function makeProjectStarter(
  options: ProjectTemplateOptions,
): Record<string, string> {
  const files: Record<string, string> = {
    "package.json": PACKAGE_JSON,
    "vite.config.ts": VITE_CONFIG,
    "tsconfig.json": TSCONFIG,
    "index.html": INDEX_HTML,
    "src/main.tsx": MAIN_TSX,
    "src/styles.css": STYLES_CSS,
    "src/api.ts": apiTs(options.flakyApi ?? false),
    "src/App.tsx": options.appTsx,
  };
  for (const [path, content] of Object.entries(options.extraFiles ?? {})) {
    files[path] = content;
  }
  for (const [name, content] of Object.entries(options.dataAssets ?? {})) {
    files[`public/data/${name}`] = content;
  }
  return files;
}

/** Deterministic PRNG so curated datasets are stable across builds. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}
