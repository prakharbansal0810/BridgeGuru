import type { NextConfig } from "next";

// Stage B: security headers helmet used to set on the standalone Express
// API (src/backend/src/app.ts). Applied globally now that this app also
// serves pages, not just /api — all of these are safe defaults that don't
// restrict anything the app actually does.
//
// Deliberately NOT porting helmet's Content-Security-Policy globally: it
// was only ever applied to an API with no pages to break, and this app's
// join-class page loads a real, tested external script
// (https://meet.jit.si/external_api.js, or https://8x8.vc/external_api.js
// once JaaS is configured — see lib/server/video/jaasProvider.ts) for the
// Jitsi embed — a strict script-src 'self' CSP would silently break that.
// A CSP scoped correctly for both the app's own assets and Jitsi's
// script/frame origins is a real piece of work deserving its own pass, not
// a default carried over by inertia from a context where it happened to
// be safe.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Download-Options", value: "noopen" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "X-XSS-Protection", value: "0" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Origin-Agent-Cluster", value: "?1" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Produces .next/standalone — a minimal, self-contained server bundle
  // (its own node_modules subset included) — so the Docker runtime image
  // doesn't need a full `npm install`, matching src/backend's Dockerfile's
  // multi-stage reasoning.
  output: "standalone",
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
