# BridgeGuru documentation

Start here.

## Current — the source of truth

| Folder | What's in it |
|---|---|
| [`product/`](product/) | The MVP that is being built and launched: product vision, technical spec, living implementation status, release audit. **If a doc anywhere else disagrees with `product/`, `product/` wins.** |
| [`decisions/`](decisions/) | Architecture Decision Records (ADR-001…008) — the chain of choices that took the codebase from the original vision to what ships today. Each ADR says what it supersedes or defers. |
| [`deploy/`](deploy/) | Production deployment runbook (VPS + Caddy + Postgres backups). |

## Exploratory — direction, not yet scope

| Folder | What's in it |
|---|---|
| [`strategy/`](strategy/) | Forward-looking strategy and research: [`bridge-moat.md`](strategy/bridge-moat.md) (the differentiation/moat brief) and [`roadmap.md`](strategy/roadmap.md) (the feature roadmap + front-door positioning it implies). **Nothing here governs the build** until it becomes a `product/` change or an ADR. |

## Historical — context only, not scope

Everything under [`history/`](history/) is superseded. It is kept for background and
provenance. **Nothing there defines what the product is today** — see
[`history/README.md`](history/README.md) for what each piece was.

## Also worth knowing

- App-level notes (run, test, API surface, gotchas): [`../src/web/README.md`](../src/web/README.md).
