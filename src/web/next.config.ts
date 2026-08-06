import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces .next/standalone — a minimal, self-contained server bundle
  // (its own node_modules subset included) — so the Docker runtime image
  // doesn't need a full `npm install`, matching src/backend's Dockerfile's
  // multi-stage reasoning.
  output: "standalone",
};

export default nextConfig;
