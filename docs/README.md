# BridgeGuru documentation

Start here.

## Current — the source of truth

| Folder | What's in it |
|---|---|
| [`product/`](product/) | The MVP that is being built and launched: product vision, technical spec, living implementation status, release audit. **If a doc anywhere else disagrees with `product/`, `product/` wins.** |
| [`decisions/`](decisions/) | Architecture Decision Records (ADR-001…005) — the chain of choices that took the codebase from the original vision to what ships today. Each ADR says what it supersedes or defers. |
| [`deploy/`](deploy/) | Production deployment runbook (VPS + Caddy + Postgres backups). |

## Historical — context only, not scope

Everything under [`history/`](history/) is superseded. It is kept for background and
provenance. **Nothing there defines what the product is today** — see
[`history/README.md`](history/README.md) for what each piece was.

## Also worth knowing

- App-level notes (run, test, API surface, gotchas): [`../src/web/README.md`](../src/web/README.md).
