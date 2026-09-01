# BridgeGuru

A Contract Bridge **learning** platform — learners learn the rules, get placed by
real card play, follow a recommended path, learn with a human instructor from
grounded lesson material, practise decisions in an interactive deal, and track
progress. Booking, payments and video are supporting infrastructure, not the point.

## Layout

```
BridgeGuru/
├── docs/                     Non-code documentation — start at docs/README.md
│   ├── product/              THE SOURCE OF TRUTH: MVP product vision, technical spec,
│   │                         living implementation status, release audit.
│   ├── decisions/            ADR-001…019 — the chain of architecture decisions that
│   │                         took the build from the original vision to what ships
│   │                         today. Each ADR names what it supersedes. Read these
│   │                         before changing backend scope, the frontend framework,
│   │                         or anything in lib/server/payments/.
│   ├── deploy/               Production deployment runbook (VPS + Caddy + backups).
│   └── history/              Everything superseded — the original BridgeOS cohort
│                             vision, design-stage prototypes, a removed placement
│                             proposal, old handoff prompts. Context only, not scope.
│
└── src/
    └── web/                  Next.js (App Router) + TypeScript — one deployable.
                              Every screen of the product AND its real API (auth,
                              marketplace, booking, video access control, a real
                              Bridge engine, a webhook-authoritative payment layer,
                              an admin surface) live here. The earlier static-HTML
                              prototype (src/frontend/) and a separate Express API
                              (src/backend/) were both ported here and retired — see
                              docs/decisions/ADR-002-frontend-nextjs.md.
```

## Getting started

See [`src/web/README.md`](src/web/README.md) — local setup, running the app (Docker
Compose or a host dev server), running tests, and demo/seed accounts.
