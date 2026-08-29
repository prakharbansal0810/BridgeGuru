# ADR-007: P2 polish — wider placement evidence, dead code removed, an interactive auction bot

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-005 (the differentiated learning loop), ADR-006 (making it land); the pilot-readiness review's P2 items
**Deciders:** Prakhar Bansal (founder)

## Context

P0 (ADR-005) closed the gaps that let the loop test the thesis; P1 (ADR-006)
made the difference *felt*. The P2 items are lower-stakes: they either tighten
something already built or add a nice-to-have. This session took three of them —
two small, one large — on the same `feat/p0-differentiation` branch, additively,
with no schema change.

## Decision

### 8. Placement play feeds more of the foundations map (small)

`learning/progress.ts` mapped a completed placement deal to a narrow set of
concepts. It now also:

- marks `tricks-following-v1` and `auction-contract-v1` **positive on any
  completed deal** (finishing a deal *is* evidence you can follow suit and know
  the target), and
- routes the card-play outcome to `declarer-plan-v1` and
  `count-winners-losers-v1`, and to `finesse-v1` **only when the deal's
  decision was a finesse** — an establish-suit deal no longer nudges the
  finesse concept.

`StoredDimensionResults.cardPlay` carries `decisionType?` so the mapping can
tell which kind of deal was played. Evidence is still only ever `positive` or
`review`, never a hard fail.

Rejected: a full per-concept rubric over the play log. The placement deal
observes one decision; claiming fine-grained evidence about six concepts from
it would be dishonest. Two "you did complete a deal" positives plus one
decision-type-aware nudge is what the data actually supports.

### 9. Dead placement-questionnaire code deleted (small)

`lib/server/learnerQuiz/questions.ts` — 13 static trivia questions from the
removed multiple-choice placement test (superseded by
`docs/history/proposals/real-deal-play-placement-assessment-plan.md`) — had no
remaining importers. Deleted. No behaviour change; one less misleading file for
the next reader to trip over.

### 10. Interactive auction drills with a deterministic bidding bot (large)

Single-decision bidding practice asks for one call in a frozen auction. The new
**auction drills** let the learner bid a *whole* auction from one seat while a
rule-based bot takes the other three.

- **`bridge/biddingBot.ts`** — `chooseBotCall(hand, auctionState)` for the pilot
  natural system: opening (5-card majors, 15–17 1NT), responses (major raises,
  Stayman, Jacoby transfers), 1NT opener's answers, opener's game try after a
  raise, the responder's rebid after Stayman, simple overcalls and takeout
  doubles. Deterministic, **no RNG**; every call carries a one-line rationale.
  Passes whenever nothing clear applies, so a bot-driven auction is always legal
  and never wild. **Not instructor-reviewed** — flagged in the module header and
  surfaced in the UI disclaimer.
- **`bidding/auctionDrills.ts`** — three authored, immutable drills
  (`open-and-raise-v1`, `respond-with-stayman-v1`, `overcall-and-raise-v1`),
  each pinning a par contract and a plain-language `parExplanation`, each tied
  to a reviewed concept version.
- **`bidding/auctionDrill.ts` + `POST /api/bidding-practice/auction`** —
  **stateless client re-post** (same pattern as Rewind & Retry): the client
  sends the accumulated learner calls, the server replays the drill from
  scratch, runs the bot for the other seats, and returns the running auction,
  whose turn it is, and the legal calls. On completion it scores the contract
  against par and grades every learner call against what the bot would have
  called from that exact position — `preferred` (exact) / `acceptable` (same
  strain, level within one) / `review`. No new table.
- **`/bidding-practice/auction`** page + an "Auction drills" nav entry for
  learner and child. Reuses the existing bidding-box styling.

Rejected: a persisted auction state machine with a `BiddingAuction` row per
attempt. The auction is at most ~12 calls and fully determined by the drill id
plus the learner's calls; replaying is cheaper than storing, and it keeps the
"no schema change on this branch" line intact.

Rejected: wiring the bot into the *placement* auction. Placement deliberately
asks one graded call; a bot bidding the rest would blur what the score means.
The bot stays in its own practice surface.

## Consequences

**Better.** Placement completion now moves more of the foundations map, and
never mis-attributes a finesse to an establish-suit deal. Learners can rehearse
a full auction — Stayman all the way to 3NT — and see it scored against par
with the bot's reasoning shown. One dead file gone.

**Worse.** `biddingBot.ts` is ~230 lines of bidding heuristics that will need
instructor review before it can be called "correct" rather than "pilot-grade".
The `AuctionDrillRun` shape has optional completed-only fields the client must
narrow.

**Unchanged.** No migration. No email / payments / video work. 455 Vitest tests
pass across 55 files (up from 440; two new files — bot/drill unit tests and the
route test); typecheck / typecheck:test / lint / production build all green.

## Not covered — deferred

- **Instructor review of the bidding bot and the three drills.** Same standing
  gate as the rest of the launch corpus — the bot's rules and each drill's par
  line need two trusted instructors before pilot.
- **More drills and more of the system.** Three drills cover open-raise-game,
  Stayman and a simple competitive auction. Slam bidding, negative doubles,
  responder's second-round decisions after a suit opening, and defence to 1NT
  are not in the bot. Add against pilot demand.
- **Bot in other surfaces** (guided defence's auction, lesson demonstrations).
  Possible later; not needed to test the thesis.
- **Persisted auction attempts / analytics.** Auction drills record nothing.
  If the pilot shows learners lean on them, add a lightweight attempt row then.
- **Remaining pilot-readiness P2 items** not taken this session stay deferred
  pending pilot evidence, per the review.
