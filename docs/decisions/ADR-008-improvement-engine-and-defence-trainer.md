# ADR-008: The double-dummy improvement engine and the solo defence trainer

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-005/006/007 (the differentiated learning loop); `docs/strategy/bridge-moat.md` Tier 1
**Deciders:** Prakhar Bansal (founder)

## Context

`docs/strategy/bridge-moat.md` named four Tier-1 moat features. The founder
asked for the first two — the **double-dummy improvement engine** and the
**solo defence trainer** — to exist in the platform before the pilot, so early
users feel a real differentiator. Both were assessed as 50–60% latent in the
codebase (the vendored double-dummy solver, `analysis.ts`, the Decision Lab,
`defenseBot.ts`, `bothSides()`). This ADR records how they were built,
additively, in vertical slices.

## Decision

### 1. A shared core: score any seat, and name the mistake

`analyzeDeal(deal, tricks, { seats })` now scores an arbitrary set of seats
against the solver (the default is still declarer + dummy, so placement is
untouched). A new `mistakeThemes.ts` classifies each suboptimal play into
zero, one or two theme slugs — `finesse-wrong-card`,
`didnt-establish-long-suit`, `opened-a-new-suit`, `didnt-cash-a-winner`,
`wrong-card-within-the-suit`, `weak-discard`, `second-hand-too-high`,
`third-hand-too-low` — each carrying a label, a coaching line and a pillar
(declarer / defence). The classifier is deliberately conservative: a play it
cannot categorise confidently gets no tag rather than a wrong one.

Rejected: an LLM classifier. The taxonomy has to be stable and explainable —
it feeds a per-decision corpus that aggregates over months.

### 2. The improvement engine — a weakness profile

`getWeaknessProfile(learnerId)` aggregates every card-play mistake across a
learner's completed placement deals (lazily analysing and caching up to eight
not-yet-solved deals per call, reporting the rest as pending) into a profile by
theme — occurrences, tricks bled, deals affected — alongside their bidding
review rate by concept, and a short "work on this next" list.
`GET /api/improve`; the `/improve` ("My game") page renders it.

The proprietary asset is the growing per-decision error corpus. This slice is
the read model over it; the generative-drill loop (drills synthesised from a
learner's own top themes) is **deferred** — the profile has to earn its keep in
the pilot first.

Rejected: a `PlayDecisionRecord` table written on every deal completion. The
cached `dealAnalysis` on `PlacementAssessment` already holds everything the
profile needs; a write path and a migration would have been dead weight until
the corpus spans more than placement.

### 3. The solo defence trainer

The learner sits **West** and defends a full deal. **East** is the signalling
defence bot (`defenseBot.ts`, already competent — second-hand-low,
third-hand-high, attitude, partner-signal reading). **North/South** are played
**double-dummy** (`solveBoard`), so the learner's defence is always measured
against best declarer play, not a weak bot they can beat by luck. On completion
`analyzeDeal` scores the two defenders' seats; the result records
`defenderTricks`, whether the contract was beaten, and par.

- **Stateful** (`DefenceAttempt`, one row per attempt), unlike the stateless
  Decision Lab — purely so each double-dummy card is solved once instead of
  being re-solved on every re-post. A full deal is ~13–16 solves total, spread
  across the turn-by-turn requests, plus one end-of-hand post-mortem.
- **The inference layer** is the partner bot's own rationale surfaced verbatim
  ("Partner played the ♦2 — a low card discouraging ♦"). No new logic; the bot
  already produces the right sentence.
- A small heuristic `declarerBot.ts` exists for the non-DD moments but never
  drives the grade.
- Corpus: **two authored deals** for v1, each pinning `parDefenderTricks` and
  validated by a test that plays the deal out. More deals, and a proper defence
  curriculum (attitude → count → suit-preference → counting declarer → the
  killing switch), are **deferred** to instructor-authored content.

Rejected: routing defence deals through `evaluateDecisionPoint`. Its decision
types are seat-specific to N/S; the trainer grades on the double-dummy
post-mortem and the contract result instead, and uses a placeholder decision
point only to keep the partner bot off declarer's strong suit.

## Consequences

**Better.** A learner can see exactly which card-play errors cost them tricks
and how many, and can practise defence — the skill no product lets you train
alone — against a perfect declarer, with a double-dummy post-mortem.

**Worse.** Two more surfaces to keep bridge-correct; a new table and migration;
`analyzeDeal`'s `TrickPlayAnalysis` widened (`seat: Seat`, `handRole` gains
`"defender"`, optional `themes[]`), rippling to the client type and one
commentary string.

**Unchanged.** Placement, the Decision Lab, practice and bidding are untouched
in behaviour. 472 Vitest tests pass (up from 455 across this session's slices);
typecheck / typecheck:test / lint / production build clean.

## Not covered — deferred

- **Generative targeted drills** from a learner's weakness themes — the
  headline of the improvement-engine vision. The profile ships first.
- **Improvement engine beyond placement** — practice deals and (later) defence
  attempts should feed the same corpus; needs the write path this ADR skipped.
- **The defence curriculum and a real deal corpus** — v1 has two deals. Defence
  themes, progression, and Both-Sides defence deals are instructor-authored
  content work.
- **A stronger declarer** for the non-DD path, and a defence trainer where the
  partner is also double-dummy (too slow per-turn today).
- **The other two Tier-1 features** — async partnership practice + living
  convention card, and the youth-first product + open rating ladder — remain as
  `docs/strategy/bridge-moat.md` describes them.

## Follow-up — 2026-08-30, gaps closed on the same branch

A gap review of the two features found they were not compounding and were
thin. Closed, additively:

1. **Cross-feed.** The improvement engine now aggregates the learner's own
   suboptimal plays from **placement + the defence trainer + assigned practice
   deals** through one shared fold. New `CardPlayPracticeAssignment.dealAnalysis`
   column (migration `20260830100000`) + `getPracticeDealAnalysis`, lazily
   solved and cached like placement. `cardPlay.bySource` reports the mix.
2. **Generative drills.** The profile tracks each theme's single worst instance
   and emits a `drills` list that deep-links to replay that exact position (the
   history Rewind & Retry, the practice replay, or the trainer). Not a
   synthesised deal — "replay your own hand" is the v1.
3. **Defence corpus 2 → 4**, each `parDefenderTricks` now asserted by a test to
   equal the tricks best West defence takes against the bots. New deals:
   hold-up-the-ace, choose-the-opening-lead. (Single-dummy techniques — second
   hand low, cover-an-honour — stay out of scope: the DD declarer never guesses.)
4. **Defence progression.** Each deal has a `rung` (1–4) and skill family; the
   ladder is ordered and shows the learner's best result per rung.
5. **Interactive signals.** A partner spot-card signal becomes a
   `SignalCheckpoint` self-check (encouraging / discouraging / forced) instead
   of a caption.
6. **Smaller.** One-line `auctionNote` per defence deal; `GET /api/defence/:id`
   resumes an in-progress attempt after a reload; the profile returns a
   tricks-bled `trend` (improving / holding / slipping).

Still deferred: count and suit-preference signals, a genuinely synthesised
drill deal, the deep defence curriculum, and the other two Tier-1 features.
477 Vitest tests; typecheck / typecheck:test / lint / build clean.
