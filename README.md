# BridgeOS

A Contract Bridge learning/marketplace platform — learners find instructors and
hosts, book weekly slots, attend real video classes, and pay for it, all
backed by a real API (not a click-through prototype).

## Layout

```
BridgeOS/
├── docs/                      Non-code documentation
│   ├── founder-book/          Product vision, architecture, PRD, GTM, business
│   │                          model, investor deck, and ADR-001 (which records
│   │                          why the shipped backend deviates from Volume 2's
│   │                          cohort-based architecture — read this first).
│   └── design/                Spec audit + earlier design-stage reference
│                               material (superseded wireframes/hi-fi, kept
│                               for history, not built against anymore).
│
├── src/
│   ├── backend/                Express + TypeScript + Prisma + PostgreSQL API.
│   │                            Real auth (Argon2id, DB-backed sessions),
│   │                            instructor/host profiles + verification,
│   │                            booking + attendance, video access control,
│   │                            a simulated payment layer with real commission
│   │                            bookkeeping, and an admin surface. See
│   │                            src/backend/README.md for setup, Docker, and
│   │                            deploy instructions.
│   │
│   └── frontend/                Hand-built HTML/CSS/vanilla-JS screens that
│                                 call the backend's real API (shared/api.js).
│                                 No framework — see the note on scope below.
```

## Frontend stack note

The frontend is plain HTML/JS, not React. There's no ADR or design doc in
this repo committing to React — if that was decided elsewhere, treat it as a
separate, larger follow-on project (a full rewrite of ~20 screens), not
something folded silently into a restructuring pass.

## Getting started

See [`src/backend/README.md`](src/backend/README.md) — it covers local setup,
running the frontend + backend together (Docker Compose or host-level dev
servers), running tests, and demo/seed accounts.
