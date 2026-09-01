# ADR-019: A complete beginner arc in Foundations; bidding practice grades only the first answer

**Status:** Accepted
**Date:** 2026-08-31
**Builds on:** ADR-005 (foundations 12 → 18), ADR-014 (foundation depth: snippets + quizzes)
**Deciders:** Prakhar Bansal (founder)

## Context

After ADR-014 the reviewed foundation spine had 19 concepts, but a genuine
non-player walking it still could not sit down and play a full hand: there was no
standalone concept for the trump suit and ruffing, for the dummy coming down, for
counting a hand's high-card points, for bidding as description rather than a
price war, for the first opening / answering bids, or a capstone that names every
phase of a deal. The order also had rough spots — "Dummy comes down" before "How
an auction runs", the point-count concept before the game/slam concept it
depends on, and a competitive-level scoring concept stranded in the middle of the
beginner run.

Separately, bidding practice hid the bidding box the instant you made a call and
counted **every** attempt — so a learner exploring "what if I'd bid 2♥ instead"
was polluting their own progress data, and a misclick was unrecoverable.

## Decision

### 1. Foundations: 19 → 25 concepts, ordered as a strict path

Six new `level: "beginner"` concepts, each with the full reviewed shape
(objective / worked example / misconception / instructor note), 2–3 teaching
snippets and a five-question quiz in `foundationDepth.ts`; `trumps` and
`hand-strength` also carry a tap-a-card / pick-the-count interaction:

`trumps` · `dummy-and-play` · `hand-strength` · `bidding-as-language` ·
`first-bids` · `full-deal-walkthrough`.

The first fourteen concepts now form the "you can play a whole hand" arc, in
dependency order: table & partnership → cards → tricks → **trumps** → contract →
auction flow → **dummy** → scoring → games/slams → **hand strength** → **bidding
as a conversation** → **first bids** → opening lead → **full-deal walkthrough**.
Ordering fixes: `auction-flow` now precedes `dummy-and-play`;
`game-slam-targets` precedes `hand-strength`; the competitive
`duplicate-scoring` moved out of the beginner run to sit beside
`entries-timing` at the end. Prerequisite / next links are derived purely from
array position in `REVIEWED_CONCEPT_DEFINITIONS`, so reordering the array
reorders the learning path.

### 2. `systems-conventions` covers the families of system

Broadened from "what a convention is / why adopt one" to also name the main
system families — natural (Standard American / SAYC, 2-over-1, Acol) versus
strong-club (Precision) — and why the choice matters, with a fuller "Families of
system" snippet and two extra quiz questions. The concept's `explanation` is
kept under the 2000-character budget that the lesson builder's agenda-phase
`detail` (objective + explanation + misconception) is validated against — the
deeper material lives in the snippet, which is not length-capped.

### 3. Bidding practice: live box, 5-second undo, first answer graded

- The **bidding box stays visible** after a call; a result panel appears beside
  it and the learner can bid again to compare.
- **Only the first call for an item is graded.** `evaluateBiddingCall` checks for
  a prior `practice` attempt on the same `itemVersionId` and, if there is one,
  records the new attempt with `context: "retry"` (new enum value, migration
  `20260831000000_bidding_retry_context`). Retry attempts are excluded from
  `progress.ts`, so exploration no longer moves the learner's demonstrated
  status.
- A **5-second Undo** (`undoBiddingAttempt` → `DELETE
  /api/bidding-practice/attempts/[id]`) hard-deletes a just-created
  practice/retry attempt (owner-scoped, 30-second window) for a misclick.

## Rejected alternatives

- **Add the six concepts as extra depth on existing concepts.** They are
  distinct ideas a beginner needs named and checked on their own — folding
  "ruffing" into "tricks" or "HCP" into "scoring" is how the gap arose.
- **A separate "bidding systems" concept.** `systems-conventions` already
  existed at the right point in the path; widening it is less fragmenting than a
  near-duplicate.
- **Keep grading every bidding attempt but let the learner "reset".** Implicit is
  better than a button: the first answer is the measured one, everything after is
  visibly practice.
- **A longer undo window / full attempt history.** 5 seconds covers a misclick;
  anything longer invites gaming the grade.

## Consequences

**Better.** A newcomer who finishes the beginner arc has met trumps, the dummy,
point count, the purpose of bidding, their first bids and a whole-deal
walkthrough — enough to take a seat. Bidding practice is explorable without
cost to the learner's own data, and a misclick is recoverable.

**Worse.** One new enum value and migration. `foundationDepth.ts` grew by six
entries (still unreviewed — see below). `evaluateBiddingCall` does one extra
count query per call.

**Unchanged.** The foundation quiz pass mark (≥70%), the depth-content review
kind in `/admin/content-review`, and every concept's expert-reviewed
`explanation` / `example` / `misconception` for the pre-existing 19.

## Not covered — deferred

- **Content review of the six new concepts and the expanded
  `systems-conventions`** — added to the `/admin/content-review` `foundations`
  and `foundation_depth` sets; **not yet signed off by two instructors** (see
  `release-audit.md`).
- **Tying each concept to the drill that trains it** (roadmap item 8) — still
  separate.
- **Weak-twos and further competitive bidding items** — the item bank is
  unchanged here.
