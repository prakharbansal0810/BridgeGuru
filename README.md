# BridgeGuru

A Contract Bridge learning/marketplace platform — learners find instructors and
hosts, book weekly slots, attend real video classes, and pay for it, all
backed by a real API (not a click-through prototype).

## Layout

```
BridgeOS/
├── docs/                      Non-code documentation
│   ├── founder-book/          Product vision, architecture, PRD, GTM, business
│   │                          model, investor deck, and two ADRs: ADR-001
│   │                          (why the shipped backend deviates from Volume 2's
│   │                          cohort-based architecture) and ADR-002 (the
│   │                          frontend's move to Next.js) — read both first.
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
│   └── web/                    Next.js (App Router) + TypeScript frontend,
│                                calling the backend's real API. Every screen
│                                of the product lives here — the earlier
│                                static-HTML prototype (src/frontend/) has
│                                been fully ported and retired; see ADR-002.
```

## Getting started

See [`src/backend/README.md`](src/backend/README.md) — it covers local setup,
running the frontend + backend together (Docker Compose or host-level dev
servers), running tests, and demo/seed accounts.
