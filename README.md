# BridgeGuru

A Contract Bridge learning/marketplace platform — learners find instructors and
hosts, book weekly slots, attend real video classes, and pay for it, all
backed by a real API (not a click-through prototype).

## Layout

```
BridgeGuru/
├── docs/                      Non-code documentation
│   ├── founder-book/          Product vision, architecture, PRD, GTM, business
│   │                          model, investor deck, and two ADRs: ADR-001
│   │                          (why the shipped backend deviates from Volume 2's
│   │                          cohort-based architecture) and ADR-002 (the
│   │                          frontend's move to Next.js, including its
│   │                          Stage B fold-in of the API — read both first).
│   └── design/                Spec audit + earlier design-stage reference
│                               material (superseded wireframes/hi-fi, kept
│                               for history, not built against anymore).
│
└── src/
    └── web/                    Next.js (App Router) + TypeScript — one
                                 deployable. Every screen of the product AND
                                 its real API (auth, marketplace, booking,
                                 video access control, a simulated payment
                                 layer with real commission bookkeeping, an
                                 admin surface) live here. The earlier
                                 static-HTML prototype (src/frontend/) and a
                                 separate Express API (src/backend/) have both
                                 been fully ported and retired; see ADR-002.
```

## Getting started

See [`src/web/README.md`](src/web/README.md) — it covers local setup,
running the app (Docker Compose or a host-level dev server), running tests,
and demo/seed accounts.
