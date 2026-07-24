import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A stray lockfile exists in a parent folder; pin the tracing root here.
  outputFileTracingRoot: __dirname,
  // WebContainers require cross-origin isolation (SharedArrayBuffer).
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
        ],
      },
    ];
  },
  // WebContainer.boot() may only run once per page; StrictMode's double-invoked
  // effects fight that, so it is disabled deliberately.
  reactStrictMode: false,
};

export default nextConfig;
