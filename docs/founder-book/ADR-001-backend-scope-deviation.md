# ADR-001 — Backend MVP scope deviates from Volume 2's cohort model

**Status:** Accepted (frontend-framework reasoning below superseded by [ADR-002](ADR-002-frontend-nextjs.md) — the product-shape decision otherwise still stands)
**Date:** 2026-08-05
**Deciders:** Prakhar Bansal (founder)

## Context

`src/frontend/screens/` is a working, click-through prototype that has been built and iterated over several sessions. It implements an **individual-instructor-booking** product: a learner browses instructors or partner hosts, books a 1:1 or small-group weekly slot for a term, pays, attends dated class sessions, and an instructor marks attendance. This model — including its data shapes (`BOOKINGS`, `INSTRUCTORS`, `HOSTS`, `REGIONS`/`REG_FEE`/`FEE_SEEKER`, `CHILDREN`, class-session generation, attendance) — lives entirely in `shared/data.js` and has been exercised end-to-end in the browser, including real bugs found and fixed (booking-gate mismatches, timezone-shifted class dates, redundant registration steps).

`docs/founder-book/BridgeOS_Volume_2_Technical_Architecture.md` is a separate, independently complete architecture specification, written earlier, for a different product shape: 4–8 person **cohorts** running fixed 12-session terms, a Knowledge Graph corpus, a Deal Engine with double-dummy solving, an AI Gateway with five generative surfaces, installment billing with tranched instructor payouts, and a 16-week build order (Next.js App Router, Prisma, Postgres 16 + pgvector, a Python `endplay` worker, Auth.js v5, Razorpay + Route, self-hosted Jitsi, Railway + Neon). Volume 2 §1.1 states it is "binding on the MVP build."

These two describe different products. Building a backend now requires picking one.

## Decision

**Build the backend for the product that has actually been built and validated: the individual-booking model in `shared/data.js`.** Volume 2 is treated as a valuable reference — several of its practices are adopted below because they are cheap and clearly good, independent of which product they serve — but it is **not binding** for this backend effort. Specifically:

- **Stack:** Node.js + TypeScript + Express (not Next.js App Router) + Prisma + PostgreSQL, run locally via Docker Compose first. Prisma and Postgres are kept from Volume 2's recommendation; Next.js is not, since there is no reason to couple the API to a specific frontend framework when the existing frontend is static HTML/JS.
- **Practices borrowed from Volume 2** because they cost little and are simply good engineering: DB-revocable sessions rather than stateless JWTs (§8.2 — matters directly for the guardian/child accounts already in the prototype), Argon2id password hashing (§8.2), an append-only audit log for state changes (§3.12 G-2), state-machine methods rather than a generic `updateStatus` for booking/attendance transitions (§7.1), and this ADR practice itself (§10.5).
- **Explicitly deferred, not built:** the Knowledge Graph, Deal Engine, AI Gateway, cohort forming/confirm/postpone state machine, installment billing, tranched payouts, and the Python DDS-solving worker. None of this is needed to persist and serve the product that exists.

## Consequences

- The backend will not, on its own, be a stepping stone toward Volume 2's cohort-based product — if BridgeOS later pivots toward that vision, the `cohort`, `knowledge`, `deals`, `twin`, and `ai-gateway` modules described in Volume 2 would be new work, not an extension of what this ADR produces. That tradeoff is accepted because the cohort product has not been validated the way the individual-booking product has.
- Volume 2's identity/auth patterns (roles, guardianship, consent, DB sessions) transfer directly, so that portion of the investment is not lost.
- Volume 2 remains the reference document if/when the product direction changes; this ADR does not retire it, only scopes the current build away from it.
