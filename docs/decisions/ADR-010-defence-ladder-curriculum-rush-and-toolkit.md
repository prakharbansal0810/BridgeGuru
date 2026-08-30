# ADR-010: The defence ladder, the curriculum spine, rush modes, and the creator toolkit

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-008 (the Tier-1 moat slice), ADR-009 (partnerships v1);
`docs/strategy/roadmap.md` §3 items 8, 9, 11, 12
**Deciders:** Prakhar Bansal (founder)

## Context

With the NOW slice (items 1–6) and the first NEXT item (7, partnerships)
built, the founder asked for the rest of the NEXT/LATER learning-loop items —
**8** (curriculum spine + spaced repetition), **9** (defence trainer, properly),
**11** (rush modes) and **12** (the creator & classroom toolkit) — skipping
**10** (a licensed "strong table" engine), which needs a component we don't
have.

Each shipped as a coherent v1. Where an item's roadmap line implies a volume
of authored Bridge content (item 9's "4 deals → 40+", item 8's "principles of
the classic books"), this ADR builds the *framework* and seeds it with what
can be verified by the solver or is a universally-agreed teaching maxim; the
content fill stays instructor work, consistent with ADR-008.

## Decision

### Item 9 — the defence ladder + Both-Sides

`DEFENCE_RUNGS` is the nine-rung skill progression in the classic teaching
order (opening lead → cash-out → partnership defence → entries → count
signals → suit-preference → signalling under competition → counting declarer
→ the killing switch). `listDefenceDeals` returns a per-rung rollup
(`attempted`, `atPar`, `mastered`, `comingSoon`), and the trainer UI groups
by rung, showing the not-yet-authored rungs as "coming". A rung is
**mastered** when every authored deal in it is at par.

**Both-Sides.** A deal flagged `bothSides` can be replayed from declarer's
chair after it's defended ("Now make it →"). This needed a full-deal declarer
player for an arbitrary `Deal`; rather than reshape the daily deal, a new
**`lib/server/bridge/soloDeclarerPlay.ts`** is a stateless engine (like the
guest daily deal — the client holds the play log, the server replays,
validates, drives East/West with the bot, scores vs double-dummy par). It
also backs the declarer rush mode (item 11). `POST /api/defence/both-sides`
+ `/both-sides/play`.

**Corpus.** Stays at the four solver-verified deals (rungs 1–4), two now
flagged `bothSides`. Two draft deals for rungs 5 and 9 were written and
rejected — the double-dummy par came back at 2 and 1 defender tricks, i.e.
the contract romps and the "lesson" never bites — confirming that authoring a
deal that *creates* a named teaching situation is not reliable blind. Filling
rungs 5–9, and count / suit-preference signal checkpoints (which need
`defenseBot` to actually give those signals), stay instructor + bot content
work.

Rejected: an LLM to author the missing deals. A mislabeled teaching deal is
worse than an empty rung.

### Item 8 — the curriculum spine + spaced repetition

**`lib/server/curriculum/principles.ts`** — 24 durable principles (the
one-line rules of thumb every classic text repeats), grouped into six stages
(opening, responding, declarer planning, leads, defence, counting). Each is a
statement + a "why" + a one-question check. These are widely-agreed maxims;
they carry no `reviewed` flag of their own but are added to
`/admin/content-review` as a new `principle` kind so two reviewers still sign
them off.

**`lib/server/curriculum/spacedRepetition.ts`** — an **SM-2-lite** scheduler:
four grades (again / hard / good / easy) move `ease` (clamped 1.3–2.8),
`intervalDays` (capped at a year) and `dueAt`. New principles enter the queue
at most **5 per calendar day** so the daily review stays a habit; a UTC-day
review streak. Model `PrincipleReview` `@@unique([userId, principleKey])`
(migration `20260830250000`). `GET /api/curriculum`, `GET`/`POST
/api/curriculum/review`. The `/curriculum` page is a summary bar + a review
session (statement → check → reveal why → grade) + the spine by stage.

Rejected: full SM-2 with an explicit quality-0..5 recall score. The four-button
model (Anki's) is what learners can actually answer honestly in a 10-second
card.

### Item 11 — rush modes

A 3-minute sprint of one-decision positions that ramps with your streak, in
two modes (declarer / defence). Positions are generated from the deal
skeletons + `driveToDecision` + the solver — which is **seconds per
position**, too slow to do at session start — so they are cached in
`RushPosition` and **reused across sessions**: this is a reflex drill, not a
fresh-deal drill. `ensureRushPool` generates a few per call, so the pool
warms up over the first runs. Serving is fast (restore the pre-played log);
grading is instant against the stored `bestCardKeys` (all double-dummy-optimal
cards). Points scale with the difficulty band and what the worst card would
cost; the level ramps every three-in-a-row and drops on a miss, and the
served band follows the level.

The **clock is client-side**; the server checks elapsed against `startedAt`
with 20s slack and auto-finishes. A **rush rating** per mode = `1000 + (mean
of last 3 scores − 40) × 6`, banded (Warming up → Lightning), computed from
finished sessions like the skill rating — explicitly separate from it.

Models `RushPosition` + `RushSession` (migration `20260830260000`).
`GET`/`POST /api/rush`, `GET /api/rush/:id`, `POST /api/rush/:id/answer`,
`POST /api/rush/:id/finish`. `/rush` page: two mode cards, a live run
(countdown HUD, tap-to-answer with a right/wrong flash), a result card.

Rejected: generating the whole run's positions up front (20–60s "loading");
and authoring a fixed rush pool (same authoring problem as item 9).

### Item 12 — the creator & classroom toolkit

**Shareable puzzles.** `lib/server/puzzle/puzzleService.ts` turns any
one-decision position into a public link (`/puzzle/:slug`) plus an iframe
embed (`/embed/puzzle/:slug`), both **login-free**. The double-dummy answer
is solved once at creation and stored on `Puzzle` (migration
`20260830270000`); `POST /api/puzzles` takes a position payload, `POST
/api/puzzles/generate` builds a fresh rated one in a click, and the public
`GET /api/puzzles/:slug` never returns the answer. `POST
/api/puzzles/:slug/solve` grades a card and bumps `solveCount` /
`solvedCount` (IP rate-limited). Slugs are 8 chars from an alphabet with no
ambiguous glyphs. Public pages live outside the `(shell)` route group so they
render chrome-free. Learners and instructors can create.

**Class dashboard.** `lib/server/classroom/classDashboard.ts` +
`GET /api/instructors/me/class` + `/class`: one table of every active student
— principles started/known, reviews due, rush best, coach drills sent/done,
last active — that links into the per-student cockpit (ADR-008 item 3) for
detail. It's the roster-level rollup the cockpit's master-detail view didn't
have.

Deferred: a "share as puzzle" button wired into `/analyse` (needs the analyse
service to return a full four-seat play log) and the rush result; a real
"deal → lesson" one-click (the lesson builder exists but isn't wired to an
arbitrary deal); "deal → animated clip" (the animation studio exists);
per-class grouping beyond "all my active students".

## Consequences

**Better.** The defence trainer shows the whole curriculum shape and lets a
learner see a deal from both sides. The daily habit loop gains a second,
lighter surface (spaced-repetition principles) alongside the deal of the day.
Rush is the first speed/retention surface. Puzzles are the first thing a
learner or instructor can send *outside* the platform — the distribution hook
— and the class dashboard is the instructor's at-a-glance view.

**Worse.** Four new surfaces and five new tables/migrations
(`principle_reviews`, `RushPosition`, `rush_sessions`, `puzzles`); the rush
pool is a background-generated cache that a fresh deployment starts empty (the
first few runs are slower and thinner); `soloDeclarerPlay.ts` duplicates
~120 lines of play/score logic the daily deal also has (dedup is a follow-on).

**Unchanged.** Everything through ADR-009. Placement, the Decision Lab,
practice, bidding, partnerships and the daily deal are untouched in behaviour.
549 Vitest tests (up from 529); typecheck / typecheck:test / lint /
production build clean. Each item browser-verified end to end.

## Not covered — deferred

- **Defence corpus rungs 5–9** and count / suit-preference signal checkpoints
  — instructor + `defenseBot` content work.
- **Rush pool seeding** — a `prisma:seed` step (or a warm-up job) so a
  deployment doesn't start with an empty pool.
- **`soloDeclarerPlay` / daily-deal dedup.**
- **"Share as puzzle" from `/analyse` and the rush result**, "deal → lesson",
  "deal → clip", and named classes / groups within a roster.
- **Item 10** ("strong table" mode) — still needs Ben or a licensed engine.
