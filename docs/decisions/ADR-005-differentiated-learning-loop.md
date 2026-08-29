# ADR-005: The differentiated learning loop — Decision Lab, real defenders, authored deals

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** the pilot-readiness review (product-vision.md §5–6; the "wow / differentiation" gap analysis)
**Deciders:** Prakhar Bansal (founder)

## Context

The pilot-readiness review found the learning loop was *wired* end to end but running
on a thin substrate: a placement that was byte-identical on every retake, a defender
that always played its lowest legal card, ~5 practice deals, and the one genuinely
differentiating asset — the double-dummy trick-by-trick analysis — shown once and
buried. A test user completing the loop would not feel anything BBO + a PDF + Zoom
doesn't already give them.

This ADR records the decisions taken to close that (P0 items 1–5 of the review) and
the ones deliberately deferred. No schema migration, no email/payments/video work;
`src/web` stays the only deployable.

## Decision

### 1. The Decision Lab — every deal ends in a scored, rewindable replay

Every completed placement deal (later, every practice deal) ends in the existing
trick-by-trick replay, now with **"Rewind & Retry"**: on any trick where a North/South
play was not double-dummy optimal, the learner rewinds to that trick and plays the
rest of the hand their own way, the defenders responding, and the branch is re-scored
against double-dummy and shown next to the original result.

- **Stateless.** `POST /api/learner-quiz/retry` takes `{ assessmentId, fromTrick,
  moves }` and the client re-posts the growing `moves` list each turn (chess-puzzle
  style). No new table, no schema change; a retry cannot corrupt the real result.
- **Rate-limited** at 40/hour per learner — each completed retry runs a real
  (multi-second) DDS solve.
- Faithful: replaying the original cards through the sandbox reproduces the original
  score exactly, so any change in a retry is genuinely the learner's changed play.

Rejected: persisting retry branches (a table + migration for throwaway sandbox state);
trusting the browser's move validation (the engine re-validates every card).

### 2. A competent, deterministic, tiered defender

`defenseBot.ts` replaces the "lowest legal card" stub with a teaching-grade player:
second hand low, third hand high, fourth hand cheapest winner, lead through dummy's
strength, top of a sequence, attitude discards, reads partner's signal; plays the
declaring side for guided-defence deals.

- **Deterministic — no RNG.** A replayed or retried deal is byte-identical, which is
  what makes Rewind & Retry meaningful.
- **Instructor-dialable tiers** (`club` / `sectional` / `regional`), defaulting to
  `sectional`. Only the engine parameter exists today; surfacing it in the assignment
  UI is deferred (below).
- **Every card carries a one-line rationale** ("led ♥5 through dummy's A‑Q toward
  declarer") for the Decision Lab to narrate.
- It never *voluntarily* leads the deal's teaching-decision suit, preserving the
  contract `decisionPoint.ts` relies on.

### 3. Placement variety without a per-question adaptive engine

A foundation-tier learner now gets a fresh, procedurally-built count-and-establish 3NT
deal (feeds the new `count-winners-losers` concept); developing/advanced keep the
finesse deal. A fairness guard reshuffles any deal where a defender could run a long
ace-headed suit. The four bidding calls are drawn fresh from two curated pools
(8 "core", 8 "stretch"), weighted by tier, and pinned to the assessment row so a
historic result stays interpretable.

"Adaptive" continues to mean: the prior observed level chooses the deal shape and the
core/stretch mix and nudges the scoring thresholds — **not** an item-response engine.
Result recommendation and progress evidence are now decision-type aware (an establish
deal feeds `count-winners-losers-v1`, a finesse deal feeds `finesse-v1`).

### 4. Foundations 12 → 18, including "systems and conventions"

The reviewed spine gained the scaffolding a beginner needs to actually sit down and
play — how an auction runs, choosing the opening lead, part-scores/games/slams, when
the opponents bid too, counting winners and losers first — and one concept the founder
specifically asked for: **what a bidding system and a convention are** (natural bidding
as a shared language; a convention as an agreed artificial meaning; Stayman /
transfers / Blackwood as the gadgets the learner will meet). Concepts 1–8 are now a
genuine "you can play a full hand" set.

### 5. Practice deals as skill ladders + a reviewed authoring format

- `PracticeDealSummary` gained `ladder` / `rung` / `bothSidesOf`. Deals are grouped
  into named ladders (finesse, declarer-planning, following-suit, defence-signals,
  opening-leads, counting, both-sides).
- New `opening_lead` decision type (grader, automated-player handling, guided-defence
  presentation) — the guided opening leader's first card must be an exact suit+rank.
- **A reviewed deal spec is the authoring unit.** `parseHand("AK4 AQ5 A73 6532")`
  reads a hand the way bridge players write it; `defineDeal(spec)` parses and fully
  validates (52 cards, 13 per hand, no duplicates) with a clear error on anything
  malformed. `bothSides(deal, defenceDecision)` turns any such deal into a **Both
  Sides drill** — the identical 52 cards, seats rotated so the learner's partnership
  (always N/S here) holds what the opponents held, against the same contract, with a
  defensive decision for the other side. Pure function, no play-engine change.
- `generateGroundedLesson` attaches exactly one practice deal per lesson concept — the
  entry rung of its ladder. Instructors add harder rungs and the Both Sides mirror by
  hand, assigned like any ladder.

Corpus: 4 → 9 deals across 6 concepts. Every new deal has a reachability + grading
smoke test.

## Consequences

**Better.** The loop now has a headline the learner will screenshot ("you made 4 —
here's you making 7 by playing it right"); card play is a real contest, not solitaire;
placement retakes differ; a beginner can genuinely play a hand after the foundations;
adding a themed deal or a Both Sides drill is an ~8-line reviewed spec, not deal
construction code.

**Worse.** More moving parts: a retry endpoint + its limiter, a ~230-line defender, a
second placement deal type, an authoring/validation layer. The DDS solver is now on
two learner-facing paths (result + each completed retry) instead of one.

**Unchanged.** No schema migration. No email/payments/video change. `src/web` is still
the only deployable. Mock providers are still the defaults. The pilot-mode kill switch
(ADR-004) is untouched.

## Not covered — deliberately deferred

- **The full ~15–20 practice deal corpus.** With the ladder framework, the
  opening-lead grader and the spec authoring format in place, each further deal is a
  reviewed spec + a smoke test. This is authored-content work that wants a trusted
  instructor's bridge review before the immutable `-v1` versions harden — an engineer
  should not be inventing the bridge.
- **An in-app form for instructors to author deal specs.** The MVP already defers
  "corpus authoring and the two-reviewer gate" (technical-spec.md §6). Today a reviewer
  hands over four hand strings and a decision; wiring it in is a few lines.
- **Learner-facing "play the other side" self-serve flip.** Practice assignments are
  instructor-created; a Both Sides drill is assigned as the two rungs of its ladder,
  consistent with the assignment model. `bothSidesVersionId` is exposed on the
  practice API so a future UI can surface the pairing.
- **Surfacing the defender tier in the assignment UI.** The `club` / `sectional` /
  `regional` parameter exists in the engine; instructors cannot pick it yet.
- **LLM commentary on retry branches.** The rule-based `commentary.ts` covers every
  branch; `llmCommentary.ts` enrichment still runs only when `ANTHROPIC_API_KEY` is
  set, same as before.
- **Two-way finesses and "duck the king" defensive decisions.** The `finesse` grader
  is hard-coded to "South plays the queen"; positions where South does not hold the
  queen, or where the graded decision is a smooth duck, need a new decision type.
- **The `messaging.test.ts` "most recently active first" flake.** Pre-existing,
  unrelated to this work (messages created in the same millisecond tie on ordering);
  re-runs green in isolation. Flagged for an operational-hardening slice.
