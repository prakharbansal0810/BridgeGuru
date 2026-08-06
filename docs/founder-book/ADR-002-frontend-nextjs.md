# ADR-002 — Frontend moves to Next.js (React); ADR-001's stack section partially superseded

**Status:** Accepted — Stage A complete (2026-08-06); Stage B complete (2026-08-07): the Express API is folded into Next.js Route Handlers, `src/backend/` is retired, and `src/web` is the only deployable.
**Date:** 2026-08-06
**Deciders:** Prakhar Bansal (founder)

## Context

[ADR-001](ADR-001-backend-scope-deviation.md) chose Node.js + TypeScript + Express (not Next.js App Router) for the backend, reasoning that "there is no reason to couple the API to a specific frontend framework when the existing frontend is static HTML/JS." That reasoning was sound *given* the premise — but the premise (frontend stays static HTML/JS indefinitely) has now been revisited. `src/frontend/screens/` is hand-written HTML + vanilla JS calling `fetch()` against the Express API. It works and is fully tested end-to-end, but it isn't what a production consumer-facing product should ship long-term, and `docs/founder-book/BridgeOS_Volume_2_Technical_Architecture.md` (§2.2) already specified Next.js for exactly this reason before ADR-001 scoped it out.

Separately, "should this be React?" and "should this be Next.js?" are not the same question — Next.js is a framework built on React (routing, SSR, API routes/Server Actions, deployment tooling), not an alternative to it. Adopting React without Next.js buys a component model but not the rest of what a small team needs, at similar cost.

## Decision

**Adopt Next.js (App Router), TypeScript, for the frontend.** The backend's Express API and service layer (`identityService`, `bookingService`, `paymentService`, etc. — plain TypeScript functions over Prisma, framework-agnostic) are **not** touched by this decision; ADR-001's choice of Express + Prisma + PostgreSQL for the backend stands.

Migration path, in two stages:

- **Stage A (near-term):** Stand up a Next.js app that calls the existing Express API over `fetch`, the same way the current vanilla-JS frontend does today. React components replace hand-written DOM-string HTML screens one at a time. Zero changes to the backend; the 103 existing backend tests are unaffected.
- **Stage B (later, once justified by real usage):** Fold the Express routes into Next.js Route Handlers/Server Actions, calling the same service-layer functions directly — one deployable instead of two, no HTTP hop for same-origin calls. Deferred because it is a real migration (session/cookie handling, middleware) better done without time pressure, and because Stage A alone already delivers the modern frontend.

Target hosting/cost profile for a near-zero-cost, low-ops posture (see also Volume 2 §2.2, which this broadly re-confirms independent of product shape):

| Layer | Choice |
|---|---|
| Frontend + API (one deployable, post-Stage B) | Next.js on Vercel (Hobby tier — $0 until real traffic) |
| Database | Neon (serverless Postgres, scales to zero) |
| ORM | Prisma (unchanged from ADR-001) |
| Auth | Auth.js v5, DB sessions via Prisma adapter (keeps guardian/child data self-hosted, per Volume 2 §2.2's DPDP reasoning) |
| Payments | Razorpay (+ Route for split payouts later) |
| Video | Jitsi Meet, self-hosted (unchanged) |
| Email/SMS | Resend (email) + existing Twilio stub (SMS) |
| Observability | Sentry (free tier) + Vercel Analytics |
| CI | GitHub Actions |

## Consequences

- `src/frontend/` (HTML/JS) is superseded going forward; new screen work lands as a Next.js app rather than new HTML files. It stayed in place as the working reference through the port and has now been deleted — every screen it had (visitor-home, auth, all four registration wizards, all four dashboards, both admin screens, discovery, profiles/booking, join-class, both earnings pages) exists in `src/web` and was verified live against the real backend before the old copy was removed.
- The backend kept its current shape (Express + Prisma + Postgres, `src/backend/`) through Stage A; no test or route rewrite was required there — the 103 backend tests were untouched during Stage A.
- Docker Compose's `frontend` service built and ran `src/web` (its own multi-stage Dockerfile, `next build`'s `output:"standalone"`) instead of nginx serving static files, on port 3000 (was 8901), through Stage A.
- This ADR does not revisit ADR-001's product-shape decision (individual-booking model over Volume 2's cohort model) — that remains in force. Only the frontend-framework portion of ADR-001's reasoning is superseded.

### Stage B (2026-08-07)

Completed same-session as Stage A rather than deferred to "once justified by real usage" — the migration turned out low-risk enough (Next's App Router resolves static-vs-dynamic route collisions automatically; every service-layer function was already framework-agnostic Prisma calls) to do immediately rather than carry two deployables for an unbounded interim.

- Prisma schema/migrations, `db.ts`, `logger.ts` moved into `src/web` (`git mv`, history preserved).
- Session handling, rate limiting, and security headers were reimplemented for Route Handlers, not copied — Express's `res.cookie` maxAge is milliseconds, `NextResponse.cookies` is seconds; Route Handlers have no raw socket for client-IP-based rate limiting, so `clientIp()` reads `x-forwarded-for` with a documented single-bucket fallback when no reverse proxy sets it; `express-rate-limit`/`helmet`/`cors`/`cookie-parser` were replaced with small hand-rolled equivalents rather than new dependencies for a handful of call sites.
- No global Content-Security-Policy was added to the new security headers — the join-class page loads `https://meet.jit.si/external_api.js` for the Jitsi embed, and a strict `script-src 'self'` would silently break that; a correctly-scoped CSP is deliberately left as a separate, not-yet-done task rather than shipped broken.
- All 34 API routes (auth, marketplace, booking, video, payments, admin) now live under `src/web/app/api/**/route.ts`; `lib/api/client.ts`'s `BASE_URL` is the literal same-origin `"/api"` — no `NEXT_PUBLIC_API_URL`, no CORS policy, nothing to configure.
- All 103 backend tests were migrated (100 kept — 3 CORS-specific tests dropped as inapplicable now the app is same-origin) to call Route Handlers directly: `tests/helpers/testRequest.ts` constructs a `NextRequest` and dispatches it by walking `app/api/**` the same way Next's own router resolves paths, rather than running a real listening server.
- Docker Compose collapsed from three services (`postgres`, `backend`, `frontend`) to two (`postgres`, `web`) — one image serves UI and API.
- `src/backend/` is deleted. `src/web` is the only deployable this project has.
