# ADR-012: A cron endpoint, the materialised ladder, co-op defence, targeted practice

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-011 (the daily-loop hub + async partnership practice)
**Deciders:** Prakhar Bansal (founder)

## Context

ADR-011 shipped the daily-loop hub and async partnership practice with four
things left open, each explicitly listed as deferred. The founder asked for
all four to be finished end to end:

1. the scheduled reminder send (needs a scheduler the platform doesn't have),
2. a materialised weekly-ladder total so `/today` doesn't scan every learner,
3. synchronous partnership co-play,
4. partnership practice on a *shared weakness* rather than a random deal.

## Decision

### 1 + the scheduler gap — a cron endpoint

The app has no in-process job runner. Rather than add one (a queue, a
worker), the two scheduled jobs are exposed as one authenticated endpoint:

`POST /api/cron/:job`, auth = `Authorization: Bearer $CRON_SECRET`
(constant-length compare; **always 401 when `CRON_SECRET` is unset**, so the
jobs cannot run by accident). `lib/server/cron/jobs.ts` dispatches two jobs:

- **`daily-reminders`** — for every learner-role account with a contact
  channel that has been active in the loop in the last 30 days, call
  `sendDailyLoopReminder` (a no-op if their loop is already done today).
- **`ladder-sweep`** — recompute the materialised `LadderScore` row for
  everyone active this week.

An external scheduler calls the endpoint on a schedule. `DEPLOY.md` §9
documents both a `crontab` line and a k8s `CronJob` (the homelab/Argo
target), and `.env.local.example` gains `CRON_SECRET`. The reminder only
actually *sends* if `SENDGRID_API_KEY` is configured; otherwise it hits the
console-log stub, same as every other email.

Rejected: an in-process `setInterval` scheduler. It doesn't survive a
restart, fires N times with N replicas, and couples the web process to a
background concern. An endpoint + external trigger is the standard
serverless-cron shape and keeps the web process stateless.

### 2 — the materialised ladder

New model `LadderScore` `@@unique([userId, weekStart])`, index
`[weekStart, points]` (migration `20260830290000`).
`lib/server/habit/ladder.ts` now owns the single points formula plus:

- `recomputeLadderScore(userId)` — aggregates that one learner's rows (all
  indexed by `userId`) for the current week and upserts their row.
- `getLadderView(userId)` — refreshes the caller's own row, then reads the
  leaderboard from `LadderScore` (one indexed query), returns top-10 + rank
  + total.
- `sweepLadder()` — the cron path: recompute everyone active this week.

`getDailyLoop` dropped its full three-table scan across all learners; the
`/today` response shape is unchanged. Freshness: a learner's own row is
current whenever they open `/today`; everyone else's is current as of the
last `ladder-sweep`.

Rejected: incrementally bumping the score from inside `playDaily` /
`gradePrinciple` / `finishRush`. Three invasive hooks and a consistency
risk, versus one cheap per-user recompute on read.

### 3 — co-op defence (turn-based synchronous)

`PartnershipPractice` gains `kind` (`solo_declarer` | `coop_defence`) and a
`meta` jsonb (migration `20260830300000`). For `coop_defence`: one deal,
South declares (the bot, double-dummy), **West and East are the two
partners**. There is a single shared play log in `meta.sharedLog`;
`meta.seats` maps each `userId` to W or E. A partner may only play when
their seat is on turn; `playCoopDefence` applies their card then drives
N/S double-dummy until a defender is on turn again. On completion,
`analyzeDeal(deal, tricks, { seats: ["W", "E"] })` grades **the pair's**
defence — tricks vs par and every sub-optimal defensive card, whichever
partner played it.

`POST /api/partnership/practice/coop` + `/:id/defend`. The play view is
turn-gated and polls every 4s while it's the partner's or the bot's turn —
"synchronous" without websockets. It reuses the defence-play primitives
(`playEngine`, `ddBestCard`, `analyzeDeal`); no new engine.

Rejected: real-time websocket co-play. Turn-based-with-polling is the
honest primitive for two people who are hard to get to the table at the
same time (the whole reason partnerships lapse), and it needs no new
transport.

### 4 — targeted practice on a shared weakness

`startPractice(userId, { targeted: true })` fetches both partners'
`getWeaknessProfile`, intersects the `cardPlay.themes` slugs, and picks the
one with the highest combined tricks-bled that a **declarer** skeleton
covers; `generateRatedDeal` builds the hand from that skeleton. `meta`
records the theme + label (shown as a badge). It **409s cleanly** when the
partners share no card-play weakness yet — the UI offers "deal a plain
hand" instead.

## Consequences

**Better.** The reminder email is one authenticated call from real; the
`/today` ladder is O(1) indexed reads instead of an all-learner scan;
partners can defend a hand *together* (the first genuinely cooperative
surface) and can aim a practice hand at a mistake they both make.

**Worse.** Two new tables/columns and three migrations; a `CRON_SECRET` +
external scheduler is now a deployment step for the reminders to run; the
co-op play view polls (a light, bounded 4s interval) rather than pushing.

**Unchanged.** Everything through ADR-011. 565 Vitest tests (up from 557);
typecheck / typecheck:test / lint / build clean. All four browser-verified.

## Not covered — deferred

- **A real job runner** — if more scheduled work appears, the single
  endpoint pattern stops scaling and a proper queue/worker is worth it.
- **Websocket co-play** — a genuinely live shared board (both cursors, no
  poll) if the turn-based version proves popular.
- **Co-op *declarer* practice** — only defence is cooperative today
  (declarer play is one person by nature; the solo+compare mode covers it).
- **Ladder seasons beyond the week**, and the roadmap's
  daily-deal → rated-events → camps progression (item 13), still unstarted.
- **Teams** — still the big missing [Graph] piece.
