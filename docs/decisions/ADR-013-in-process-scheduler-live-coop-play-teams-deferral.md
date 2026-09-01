# ADR-013: In-process job scheduler, live co-op play, and deferring teams

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-011 / ADR-012 (the daily-loop hub + async partnership practice
and its follow-ons)
**Deciders:** Prakhar Bansal (founder)

## Context

ADR-012 left three things deferred: a real job runner "if more scheduled
work appears", fully-live (websocket) co-op play, and co-op *declarer*
practice. The founder asked for all three to be finished, and for **teams**
(still the big missing [Graph] piece) to be deferred with a recorded plan
rather than built now.

## Decision

### 1. Scheduled jobs run in-process, once per period

There is no separate worker process; the project already runs an in-process
timer for the payment-reaper sweep off `instrumentation.ts`, and its design
note ("safe in every replica because the operation is idempotent") is the
established pattern. The two cron jobs join it:

- `instrumentation.ts` ticks a **scheduler** every 5 minutes.
- Each job claims a `CronRun` row for its period — `daily-reminders:<utc-day>`
  (fires once a day at/after `CRON_REMINDER_HOUR_UTC`, default 17) or
  `ladder-sweep:<utc-hour>` (hourly) — via a unique-constraint `INSERT`. A
  racing replica or a repeated tick sees the conflict and skips. The reminder
  email (not idempotent) is thereby sent at most once per day; the sweep
  (idempotent) is guarded for free.
- `POST /api/cron/:job` stays as a manual/external trigger, still gated on
  `CRON_SECRET`; it **forces past** the period lock so an operator can always
  run a job. `CRON_IN_PROCESS=0` turns the in-process scheduler off for
  deployments that prefer an external k8s CronJob to own the timing.

Model `CronRun` `@@unique([job, runKey])` (migration `20260830310000`);
`lib/server/cron/jobs.ts` (`runJobOnce`, `schedulerTick`, `currentRunKey`).

Rejected: a queue + dedicated worker (BullMQ / a second container). Two
jobs, no retries-with-backoff, no fan-out, sub-second work — a queue is
weight with no payoff. The claim-row pattern gives the one property that
mattered (send-once) without new infrastructure.

### 2. Live co-op play via Server-Sent Events

`lib/server/partnership/practiceEvents.ts` is a bare in-process
`EventEmitter`; `playCoopCard` / `playPractice` emit a change for the
practice id. `GET /api/partnership/practice/:id/stream` is an SSE stream
that pushes the new state on every move (instant on the same replica) and
re-checks the DB every 4 s (so a mutation on another replica still lands
within seconds), plus a 20 s keep-alive. The
`/partnership/practice/:id` page holds one `EventSource` instead of
polling.

Rejected: raw WebSockets. Next 16's App Router route handlers don't expose
the HTTP upgrade; a WS server means a custom `server.js` and a second
transport. Co-op play is turn-based — one small JSON push per move — which
SSE carries fine, and SSE is plain HTTP (works through the existing Caddy /
proxy setup untouched). Cross-replica fan-out, if it's ever needed, is a
Postgres `LISTEN`/`NOTIFY` swap behind the same `subscribePractice`
interface.

### 3. Co-op declarer practice

"Declarer play is one person" is true for a single seat, but a partnership
holds two — declarer's hand and dummy. `kind = "coop_declarer"` splits
them: the creator sits **South** (the declarer), the partner sits **North**
(dummy), and they take turns playing their own hand while the **bot defends
double-dummy**. Both partners see both declaring hands (it's a planning
exercise, not a real table). `analyzeDeal` grades the pair's declarer play
on completion — the same shared line + shared post-mortem as co-op defence.

The two co-op kinds are one code path: `humanSeatsFor(kind)` →
`["S","N"]` or `["W","E"]`, `driveBotSeats(deal, state, humans)` plays
everything else double-dummy, and one `coopView` / `playCoopCard` serves
both. `startCoop` drives the bots up to the first human turn (for
coop_declarer the opening lead is a bot).

### 4. Teams — deferred, with a plan

Teams stay unbuilt. When they're built, the shape:

- **`Team`** — a named group; **`TeamMembership`** — a user + a role
  (`captain` | `player`). A team groups 2+ **`Partnership`s** (the pair is
  still the primitive; ADR-009).
- **Shared surfaces**, all aggregates over data that already exists per
  member or per pair: a team weakness view (union of members'
  `getWeaknessProfile`), a team ladder (sum of members' `LadderScore`), a
  team practice feed (the pairs' `PartnershipPractice` rows), and a shared
  deal set the captain assigns (a `TeamAssignment` pointing at a skeleton or
  a puzzle, materialised per member as the existing practice/puzzle rows).
- **No new play engine** — team practice is members doing the same
  partnership/solo drills, tagged with a `teamId`, rolled up.
- **Invites** reuse the partnership invite pattern (by email / username).

This is a data-model + read-model job on top of everything through ADR-013;
it needs no engine or transport work, which is why it's safe to defer.

## Consequences

**Better.** The reminder email and ladder sweep now run with zero
deployment config (the endpoint + `CRON_SECRET` remain for anyone who wants
external timing). Co-op play is genuinely live — a partner's move lands on
your board without a poll. Partnerships can now practise declarer play
together, not just defence.

**Worse.** One more table (`cron_runs`); an open SSE connection per active
co-op viewer (bounded, cheap, but a long-lived request the proxy must not
buffer — `Cache-Control: no-transform` is set); the in-process scheduler
and the SSE emitter both assume a single replica for *instant* behaviour
(both degrade to "converges within seconds", not "breaks", on multi-replica).

**Unchanged.** Everything through ADR-012. 570 Vitest tests (up from 565);
typecheck / typecheck:test / lint / build clean. All three items
browser-verified, including an SSE push landing on a partner's open stream.

## Not covered — deferred

- **Teams** — plan above.
- **Multi-replica instant delivery** — Postgres `LISTEN`/`NOTIFY` for the
  SSE emitter; a leader lock for the scheduler (the claim-row already makes
  it correct, just not perfectly efficient).
- **Websocket co-play** — if turn-based SSE proves limiting (e.g. a live
  shared cursor / "thinking…" indicator).
