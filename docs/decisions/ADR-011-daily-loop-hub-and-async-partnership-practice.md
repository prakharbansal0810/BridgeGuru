# ADR-011: The "Your day" hub, the weekly ladder, and async partnership practice

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-009 (partnerships v1), ADR-010 (curriculum spine, rush modes);
`docs/strategy/roadmap.md` §3 (the [Habit] pillar and item 7's second half)
**Deciders:** Prakhar Bansal (founder)

## Context

A gap review of the moat found two things: the [Habit] pillar had three
daily surfaces (deal of the day, curriculum review, rush) but nothing that
tied them into a *loop* — no unified view, no reminder, no reason to come
back beyond three separate streaks — and the [Graph] pillar's partnership
object (ADR-009) still had no way for two partners to actually *practise a
deal together*, only to fill in a system card. This ADR closes both.

## Decision

### 1. "Your day" — the daily loop hub

`lib/server/habit/dailyLoop.ts` `getDailyLoop(userId)` is a read model over
the three existing tables (`DailyDealAttempt`, `PrincipleReview`,
`RushSession`) — **no new table**. It returns:

- **Per-surface status**: for the deal of the day, curriculum review and
  rush — done today, a one-line detail, and a CTA. (Curriculum counts as
  "done" when nothing is due, so a learner with no principles isn't nagged.)
- **Loop streak**: consecutive UTC days on which the learner did *any* of
  the three. One number, alongside the three per-surface streaks that
  already existed.
- **The weekly ladder**: season points from Monday 00:00 UTC — deal of the
  day 12 (+4 for beating par), each principle reviewed 2, rush 1 per 25
  points — a full learner scan (fine at pilot scale), a rank, and a
  top-10. The named top-10 lists **adult learners only**; a child sees their
  own rank but is never named on someone else's board.

`GET /api/today`; the `/today` page (summary bar, three surface cards, the
ladder). The learner dashboard shows a **nudge** ("2 of 3 left — keep your
streak") linking to it whenever the loop isn't complete.

**Reminders.** `notify/transactional.ts` gains `sendDailyLoopReminder` +
`buildDailyLoopDigest`, wired to the existing email stub. The app has **no
cron / job runner**, so there is no scheduled send yet — the `/today` page
and the dashboard nudge deliver the same message in-app on the next visit.
The scheduled daily send is the one remaining infra piece, and it's now a
one-function call away.

Rejected: a `DailyActivity` table. Everything the loop needs is already
written by the three surfaces; a mirror table would be pure duplication.
Rejected: folding the ladder points into the skill rating — the ladder is a
*this-week, do-the-habit* metric, deliberately separate from the
performance rating.

### 2. Async full-deal partnership practice

The partnership deals one hand; **each partner plays it independently as
declarer** (they hold N/S, the bot plays E/W) through the stateless
`soloDeclarerPlay` engine from ADR-010. Each partner's growing play log and
their end-of-hand `analyzeDeal` result live on the `PartnershipPractice`
row keyed by `userId`; the practice completes when both have finished.

The payoff is the **comparison**: each partner's tricks made vs par, tricks
lost to double-dummy, and a per-trick list of every place their lines
diverged from the best play — the exact "where do we think we agree but
don't" idea of the system card, now on card play. A headline
("You nailed it; Ana lost 2 tricks" / "Both off the line — you −1, Ana −3")
gives the partnership something concrete to talk about.

Model `PartnershipPractice` (migration `20260830280000`), FK-cascaded from
`Partnership`. `GET`/`POST /api/partnership/practice`,
`GET /api/partnership/practice/:id`, `POST /api/partnership/practice/:id/play`.
`/partnership` gains a "Practice a deal together" section; the play /
waiting / comparison view is `/partnership/practice/:id`.

Rejected: real-time co-play (both partners at the table at once). Async is
the honest primitive for people in different time zones — the whole reason
partnerships are hard to keep — and it reuses the solo engine unchanged. A
synchronous mode can come later.

Rejected: a fresh constrained deal-gen call per practice. The date-seeded
`dealForDate` (fed a random key) already produces a balanced full deal with
South declaring, which is all this needs; the constrained generator is for
*targeted* drills.

## Consequences

**Better.** The daily loop is now one surface with one streak and a weekly
competitive hook — the retention pillar has a spine instead of three loose
parts. Partners can practise a real hand and see, tersely and specifically,
where their card play differs — the first thing on the platform that makes
two people better *as a pair*.

**Worse.** One new table (`partnership_practices`); the ladder does a
full-table scan of three tables per `/today` load (acceptable now, will need
a materialised weekly total before it's big); a scheduled reminder still
needs a cron the platform doesn't have.

**Unchanged.** Everything through ADR-010. 557 Vitest tests (up from 549);
typecheck / typecheck:test / lint / build clean. Both features
browser-verified end to end.

## Not covered — deferred

- **The scheduled reminder send** — needs a cron / job runner. The digest
  function is ready.
- **A materialised weekly ladder total** — for when the learner count makes
  the per-request scan too slow.
- **A visible ladder *beyond* the week** — the roadmap's "daily deal → rated
  events → BFI camps → national team" progression (item 13) is still
  unstarted; this is a one-week club ladder, not that.
- **Synchronous partnership co-play**, and partnership practice on a
  *targeted* deal (a shared weakness) rather than a random one.
- **Teams** — still the big missing [Graph] piece (ADR-009).
