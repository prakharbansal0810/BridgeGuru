# BridgeGuru MVP Implementation Status

**Status:** Living implementation record
**Updated:** 2026-08-30
**Scope authority:** `product-vision.md` and `technical-spec.md`

This document records what the current product actually does. It does not expand MVP scope. A capability is described as complete only when its learner/instructor workflow, role boundary and automated release gates exist.

## Current product loop

The following connected loop is functional:

1. Learners complete short, versioned Bridge foundations.
2. Placement samples reviewed bidding decisions and rules-correct card play.
3. The learner receives an explainable concept path and next action.
4. An instructor generates and edits a grounded, version-pinned lesson.
5. The instructor can attach a reviewed deal or an auction-to-card-play journey.
6. The learner completes the assigned decision practice and replay.
7. The instructor reviews the evidence, keeps a private teaching note and publishes separate learner feedback.
8. Instructor follow-up becomes explicit evidence in the learner path and pilot dashboard.
9. After each eligible session, the learner records rating, confidence change, pace and renewal intent; the instructor sees that learner's feedback while founders see aggregates only.

## P0 capability status

| MVP capability | Status | Current implementation | Remaining launch work |
|---|---|---|---|
| Rules and foundations | Functional | Reviewed, versioned lessons with objectives, explanations, examples, misconceptions, checks and prerequisite links | Human beginner usability pass and corpus review |
| Bidding | Functional foundation | System-labelled bidding box, legal calls, reviewed grading, independent practice, placement items and assigned complete-hand journeys. Item bank broadened from 12 to 20 items: added Stayman and Jacoby-transfer coverage for the already-taught 1NT opening, plus the first competitive-auction items (simple overcall, takeout double and its response, raising partner's overcall) exercising double/redouble legality that the auction engine already enforced but no content had exercised | Continue broadening the reviewed item bank (weak twos, further competitive sequences) as pilot demand indicates; do not attempt a universal bidding engine for MVP |
| Proficiency placement | Functional | Bidding stage plus fixed-contract 3NT card-play calibration, dimensional result and replay | Human calibration with instructors; confidence wording |
| Foundational content library | Functional starter corpus | Reviewed concepts, deal catalogue, topic/level grounding and immutable version IDs | Two-instructor review of every launch concept and item |
| Instructor session builder | Functional | Generated grounded drafts, revisions, outcome capture, per-instructor annotations and animation attachments | Reordering/duplication ergonomics and pilot usage feedback |
| Animated teaching snippets | Functional authoring MVP | Instructor supplies a teaching angle, receives a deterministic scene draft, edits/annotates it and pins a private revision into a lesson | Pilot the authoring flow; later add provider-backed rendering only after demand |
| Interactive deal player | Functional | Shared legal-play engine, constrained bots, declarer and guided-defence perspectives, decision feedback and replay | Increase reviewed deal variety and run instructor correctness review |
| Learner path and progress | Functional v2 | Explainable rules over foundations, bidding, placement, lessons, practice and instructor follow-up | Validate recommendation ordering with pilot instructors |
| Flexible teaching container | Operational approximation | Existing bookings support 1:1 and group formats without forcing cohort size | Consolidating into a new `LearningGroup` model is deferred unless pilot workflows require it |

## 2026-08-30 — differentiation slice (branch `feat/p0-differentiation`, unmerged)

Closes the "wow / differentiation" gaps from the pilot-readiness review. Full
rationale and the list of deferred decisions are in
[`../decisions/ADR-005-differentiated-learning-loop.md`](../decisions/ADR-005-differentiated-learning-loop.md).

- **Decision Lab — "Rewind & Retry".** Every completed placement deal ends in the
  trick-by-trick double-dummy replay; on a non-optimal trick the learner rewinds and
  replays the rest of the hand their way, the defenders responding, and the branch is
  re-scored and shown next to the original. Stateless (`POST /api/learner-quiz/retry`,
  no schema change), rate-limited 40/hr.
- **Competent defender.** `defenseBot.ts` now plays real rules of thumb (second hand
  low, third hand high, lead through strength, signals), deterministic, with
  instructor-dialable tiers and a one-line rationale per card.
- **Placement variety.** Foundation tier gets a procedural count-and-establish deal;
  bidding items rotate from two curated pools weighted by tier and pinned to the row.
- **Foundations 12 → 18.** Added auction flow, opening leads, game/slam targets,
  competitive auctions, counting winners and losers, and an explicit
  systems-and-conventions concept.
- **Practice-deal ladders + authoring format.** `ladder` / `rung` / `bothSidesOf`
  metadata; new `opening_lead` decision type; `defineDeal(spec)` parses+validates a
  reviewed deal written in bridge notation; `bothSides()` auto-mirrors any deal into a
  Both Sides drill. Corpus 4 → 9 deals across 6 concepts.

Tests: 435 pass (one pre-existing `messaging.test.ts` timestamp-ordering flake, green
in isolation). typecheck / lint / production build green. Not yet done: scaling the
practice corpus to ~15–20 deals and an in-app deal-authoring form — see ADR-005
"Not covered".

### P1 follow-on (same branch) — [`../decisions/ADR-006-making-the-differentiation-land.md`](../decisions/ADR-006-making-the-differentiation-land.md)

- **Lesson templates.** `generateGroundedLesson` now produces a timed teaching
  arc (`agenda`) — warm-up → teach per concept → demonstrate → checkpoint →
  assign — plus a worked `demonstration` deal and `checkpoints` from the
  concepts' own check questions. The instructor builder renders an editable
  "Lesson plan" panel.
- **Do-it foundations.** Four first-session concepts (following suit, partner
  seat, trick target, the finesse) check by interaction — pick a card / seat /
  number — grading through the same `selectedIndex` path as the multiple-choice.
- **Animation player.** `cards` / `auction` / `table` scenes now render real
  card faces, a N/E/S/W auction grid and the compass, not `items` text.

440 tests pass; typecheck / lint / build green.

### P2 polish (same branch) — [`../decisions/ADR-007-p2-polish-and-the-auction-bot.md`](../decisions/ADR-007-p2-polish-and-the-auction-bot.md)

- **Wider placement evidence.** A completed placement deal now also marks
  following-suit and know-the-target positive, and routes the card-play outcome
  to declarer-plan and count-winners-losers — nudging the finesse concept only
  when the deal's decision actually was a finesse.
- **Dead code removed.** `learnerQuiz/questions.ts` (13 orphaned trivia
  questions from the removed MCQ placement) deleted; no importers, no behaviour
  change.
- **Auction drills.** New `/bidding-practice/auction` surface: the learner bids
  a whole auction from one seat, a deterministic rule-based bot
  (`bridge/biddingBot.ts`, pilot natural system, **not instructor-reviewed**)
  takes the other three. Three authored drills with pinned par; the contract is
  scored against par and every learner call graded against the bot's choice
  from that position. Stateless re-post (`POST /api/bidding-practice/auction`),
  no schema change.

455 tests pass; typecheck / typecheck:test / lint / production build green.

**Content follow-ups (same branch).** `systems-conventions-v1` reworked to lead
with *why* conventions exist and the test for adopting one. New
`duplicate-scoring-v1` concept (foundations now 19) — how a raw score becomes
matchpoints, IMPs or Victory Points, and how the scoring form changes what to
bid and play for. Text/content only; no schema change.

### Tier-1 moat slice (same branch) — [`../decisions/ADR-008-improvement-engine-and-defence-trainer.md`](../decisions/ADR-008-improvement-engine-and-defence-trainer.md)

First two of the four Tier-1 features from `../strategy/bridge-moat.md`, built
so early pilot users feel a differentiator.

- **Shared core.** `analyzeDeal` scores an arbitrary set of seats (default
  unchanged); `mistakeThemes.ts` classifies each suboptimal play into 0–2
  labelled theme slugs with a coaching line and a pillar.
- **Double-dummy improvement engine.** `/improve` ("My game") — every card-play
  mistake across a learner's completed placement deals, aggregated by theme
  (tricks bled / occurrences / deals), plus bidding review rate by concept and
  a "work on this next" list. `GET /api/improve`, rate-limited. Generative
  drills from a learner's own themes are deferred.
- **Solo defence trainer.** `/defence` — the learner sits West and defends a
  full deal; East is the signalling bot, North/South play double-dummy, and the
  finished defence is scored against the solver with a per-trick post-mortem.
  Stateful (`DefenceAttempt` + migration) so each solver call runs once.

**Gap-closure follow-up (same day, ADR-008 "Follow-up" section).** The engine
now feeds on **placement + defence + practice** deals, not just placement
(shared aggregation; `dealAnalysis` cached on practice rows via migration
`20260830100000`). **Generative drills** deep-link to replay the exact hand a
mistake came from. Defence corpus **2 → 4 deals** with `par` solver-asserted,
a **1–4 rung progression**, an **interactive partner-signal self-check**, a
one-line **auction note** per deal, **mid-deal resume** (`GET /api/defence/:id`),
and a tricks-bled **trend** on `/improve`.

477 tests pass; typecheck / typecheck:test / lint / production build green.

**"Your game" engine v2 — in progress (branch `feat/p0-differentiation`, roadmap
NOW item 1).** Not yet an ADR.

- **Deal-generation engine** (`lib/server/bridge/dealGen.ts`). A declarative
  `Skeleton` (per-seat / per-suit length + honour + HCP / shape constraints) and
  `generateDeal(skeleton, seed)` — a deterministic constrained rejection-sampler,
  no Python sidecar. `verifyDeal(deal)` runs the WASM double-dummy solver from
  the opening lead (par, contract margin, opening-lead sensitivity);
  `rateDifficulty` turns that into a 1–5 band with named factors;
  `generateRatedDeal(skeleton, seed, opts)` scans seeds for a playable deal in a
  target band. Two starter skeletons, pilot content. **Not yet wired into
  `/improve`** — that is the next slice (replace "replay your old hand" with a
  fresh targeted deal, while keeping replay-from-the-mistake as its own path).
- **Weakness taxonomy 8 → 25.** `mistakeThemes.ts` now publishes 25 named
  weaknesses (`MISTAKE_THEME_SLUGS`), each with pillar + a `detection` tier:
  ~14 `"auto"` (classifier tags them from the trick log + double-dummy analysis,
  never a guess) and ~11 `"instructor"` (real named weaknesses that need a human
  read — surfaced for manual tagging in the cockpit / analyse-any-hand, never
  auto-emitted). New auto rules: broke-a-new-suit-on-defence,
  didnt-return-partners-suit, drew-trumps-too-soon, didnt-draw-trumps,
  didnt-cover-an-honour, wrong-or-missing-signal. **The whole table is pilot
  content — instructor sign-off is a launch gate (see `release-audit.md`).**

- **Per-weakness progress over time.** Each theme on `/improve` now carries a
  deal-by-deal series of the tricks bled to *that* weakness plus a direction
  (improving / holding / slipping / too_new), measured from the first deal it
  appeared in — rendered as a per-theme sparkline.
- **Generated drill wired into `/improve`.** The profile now returns
  `generatedDrill`: for the learner's costliest weakness a skeleton covers, the
  deal-gen engine builds one fresh difficulty-matched hand
  (`generateRatedDeal`, band chosen from the bleed rate, seed deterministic per
  learner+theme so it is stable until the weakness shifts). The replay-the-exact-
  mistake `drills[]` are unchanged and sit alongside it.

- **Generated hands are now playable end-to-end** (migration
  `20260830200000_generated_drills`). Both surfaces:
  - **Defence** (`learnerSeat: W`): `defence_attempts` gained `dealData` +
    `generatedMeta`; a `dealVersionId` of `gen:<skeleton>:<seed>` makes the
    trainer read the deal off the row instead of an authored spec. New
    `startGeneratedDefenceDeal` + `POST /api/defence/generate`; `/defence`
    lists a learner's "Generated drills" alongside the authored ladder.
  - **Declarer** (`learnerSeat: N/S`): `card_play_practice_assignments` gained
    an `origin` column and nullable `lessonAssignmentId` / `instructorId` /
    `conceptVersionId`, so a `self_drill` row reuses the `/practice/[id]`
    player with no lesson, instructor or concept. New `startSelfDrill` +
    `POST /api/practice-assignments/self-drill`. Completions feed the weakness
    profile exactly like assigned practice.
  - `/improve`'s "A fresh hand, built for this weakness" card now deals the
    hand (deterministic per learner+theme) and drops the learner straight into
    the right player.
  Postgres treats the NULL `lessonAssignmentId` as distinct, so the existing
  `@@unique([lessonAssignmentId, dealVersionId])` still guards instructor rows
  and does not block repeated self-drills.

**Item 1 plumbing is complete and browser-verified end-to-end** — self-drill
create → `/practice/[id]` → play → completion → feeds the weakness profile;
defence generated drill create → `/defence` "Generated drills" → resume inline →
play → scored vs par. A manual click-through fixed one bug (the `/improve` →
defence path used a non-existent `/defence/<id>` page route; now
`/defence?resume=<id>`, handled on mount) and tightened
`skel-finesse-direction-3nt-v1` + added a `decisionSuitSwings` gate to
`generateRatedDeal`.

**Guided one-decision drill (2026-08-30).** Generated declarer drills are no
longer free-play. `driveToDecision(deal, skeleton)` plays every seat
double-dummy until the learner's seat is on the DD line to play the decision
suit *and* the card choice there swings ≥ 1 trick; `startSelfDrill` pre-plays to
that point and creates the row already `in_progress` with the learner on turn.
The learner plays one card, the rest is driven double-dummy, and the verdict is
the DD truth about that card (`wasOptimal` / `tricksLost` / `betterCards`),
surfaced as `drillDecision` — "you lost N tricks here / best card" — with a "Try
this decision again" button (same deal, same decision → replay from the
mistake). Only `finesse_direction` skeletons feed this (a finesse is a pure card
choice the solver grades immediately; `establish` / `cash_out` / `hold_up` are
tempo decisions it can't). Two skeletons now: `skel-finesse-direction-3nt-v1`
(hearts A-Q-J) and `skel-finesse-direction-spades-3nt-v1` (A-J vs K two-way);
`startSelfDrill` rotates them per learner+theme.

**Remaining Item-1 follow-on** (tracked; not plumbing bugs):

1. **Skeleton-library breadth.** `finesse-wrong-card` is the only auto-detected
   theme with a skeleton, so `/improve`'s generated-drill card only shows for
   that weakness. Adding skeletons for other themes needs bridge-correct deal
   design where the decision is a clean card choice — instructor-authored
   content, and only for decision kinds the solver can grade.
2. **The archive importer** (§4) as the second deal source.

### NOW roadmap item 2 — counting trainer (2026-08-30, branch `feat/p0-differentiation`)

`lib/server/counting/countingTrainer.ts` + `/counting`. One deal is dealt at
random, played out double-dummy, and frozen at eight points in the play; at each
the learner answers a number — how many of a suit a named defender holds now,
how many of a suit are still out, how many tricks their side has won, how many
they will take in all with best play. Answers are deterministic from the deal +
play log, graded exactly, each with a one-line explanation. The plan varies the
type mix per session and skips giveaways (a defender void from the start, one
side sweeping every trick) and exact prompt repeats.

- Model `CountingSession` (migration `20260830210000_counting_sessions`); the
  public projection never sends an unanswered question's answer.
- `GET/POST /api/counting`, `GET /api/counting/:id`,
  `POST /api/counting/:id/answer`; `countingTrainerLimiter` (120/hr).
- Landing: a **day streak** (consecutive UTC days with a finished drill), best
  score, today's count; an in-progress drill resumes and a second start returns
  the same session. Nav link for learner + child.

The strain and level vary (3NT, 4 of a major, 5 of a minor; declarer stays
South), weighted toward suit contracts — a trump contract earns a dedicated
`trumps_out` question ("how many trumps are still out?") and phrases the
trump-suit `suit_count` as "how many trumps does West hold now?".

Browser-verified end to end. 502 tests. Not yet an ADR. Follow-on: a "count as
a defender" mode (learner sits E/W, partner hidden).

### NOW roadmap item 3 — instructor cockpit v1 (2026-08-30)

`/instructor-cockpit` + `lib/server/improve/instructorCockpit.ts`. One screen:
the coach's active students (roster + drill counts), and for a selected student
their double-dummy weakness profile, the themes a generated drill exists for,
and the drills already sent. Two clicks — pick a weakness, add a note — send a
targeted guided drill into the student's game.

- Migration `20260830220000_coach_drill` adds `coachNote`; a new origin
  `coach_drill` (instructorId set, no lesson). `createGeneratedDrill()` was
  factored out of `startSelfDrill` and is shared by `assignCoachDrill()`, so
  coach drills are the same guided one-decision puzzles.
- Routes under `/api/instructors/me/cockpit`, booking-checked;
  `instructorCockpitLimiter`.
- The student sees the drill on `/improve` ("From your instructor") and the
  coach's note inside the replay; completion feeds the weakness profile and
  shows as done in the cockpit. Nav link for instructors.
- Browser-verified end to end (coach → student → note in replay → done).

### NOW roadmap item 4 — analyse any hand (2026-08-30)

`/analyse` + `lib/server/bridge/handImport.ts` + `lib/server/improve/analyseHand.ts`.
Paste a BBO/RealBridge **LIN**, a **PBN** block, or type the four hands (any of
`AKQ.JT9…`, `AKQ JT9…`, `S:AKQ H:JT9…`), optionally with the card play. The
importer normalises all three to one `ImportedDeal` (52-card validation,
contract/declarer/lead derivation); `analyseHand` replays the cards through the
engine and runs `analyzeDeal` over the declaring side (or the defenders,
toggle) → par + per-play `wasOptimal / tricksLost / betterCards / commentary /
themes` + an aggregate weakness-tag list. Par-only when no play is supplied.
`POST /api/analyse`, `analyseHandLimiter` (40/hr). Nav link for learner +
instructor. 513 tests. Not yet an ADR. Follow-on: RealBridge JSON, and surfacing
the optional LLM commentary here too.

### NOW roadmap item 5 — deal of the day (2026-08-30)

`/daily` + `lib/server/daily/dailyDeal.ts`; migration
`20260830230000_daily_and_review`. One deterministic deal per calendar day
(date-seeded), South declares (strain/level vary), E/W by the bot. On
completion: tricks vs. double-dummy par, a **percentile** among everyone who has
finished today, a consecutive-day **streak**, and a Wordle-style **shareable
result card** (🟩 par-and-made · 🟦 over par, copy button). Model
`DailyDealAttempt`, one attempt per user per day; `GET/POST /api/daily`,
`/api/daily/play`, `/api/daily/result`; `dailyDealLimiter`. The home
"Play Today's Deal" CTA now points at `/daily`; nav link added. Browser-verified
end to end.

**Guest mode (2026-08-30, roadmap §4).** A logged-out visitor plays the day's
deal statelessly — the client holds the play log, the server replays and
validates every move (`dailyGuestLimiter` by IP), and the result screen prompts
sign-in to save a streak and a percentile. `GET /api/daily/public`,
`POST /api/daily/public/play`; no DB rows for a guest. Both hero CTAs and the
visitor nav now reach it.

### NOW roadmap item 6 — visible rating + content-review gate (2026-08-30)

**Rating.** `lib/server/improve/skillRating.ts` + `GET /api/rating`, shown at the
top of `/improve`: one honest number on a chess-like scale (not Elo — there is
no opponent) built only from what the learner has done — declarer play (tricks
bled per deal), defence (par-reach rate), counting (score fraction), bidding
(preferred-call rate). Each pillar carries its own value, a one-line "why", and
a trend; the overall is their weighted blend, banded ("Finding your feet" …
"Tournament-ready").

**Content-review gate.** Model `ContentReview`; `/admin/content-review` (admin
only) lists every reviewable launch item — 19 foundations, the 25 mistake
themes, the deal skeletons, the defence corpus, the 20 bidding items — with a
pending/reviewed/flagged toggle, a note and the reviewer. The card-play kinds
(mistake taxonomy, skeletons, defence corpus) are the launch gate; the summary
reports when it is clear. This operationalises the standing content-review risk
in `release-audit.md`. Nav link added.

All six NOW roadmap items are built (branch `feat/p0-differentiation`); NOW
items 1–2 are recorded in [`../decisions/ADR-008-improvement-engine-and-defence-trainer.md`](../decisions/ADR-008-improvement-engine-and-defence-trainer.md),
items 3–6 here.

### NEXT roadmap item 7 — partnerships as a first-class object, v1 (2026-08-30) — [`../decisions/ADR-009-partnerships-as-a-first-class-object.md`](../decisions/ADR-009-partnerships-as-a-first-class-object.md)

`/partnership` + `lib/server/partnership/{systemCard,partnershipService}.ts`;
model `Partnership`, migration `20260830240000_partnerships`. A learner invites
one partner by **email or username** → on accept, both share a **system card**:
16 authored agreements (1NT range, major/minor length, 2♣, weak twos, Stayman /
transfers, 1NT-forcing, jump shifts, Drury, negative doubles, Blackwood,
carding, leads). Each partner answers on their own; the app marks every row
`incomplete` / `split` (both answered, differ — shown amber) / `agreed`, and
either partner pins the settled answer in an **Agreed** column. One
pending-or-active partnership per learner (service-enforced); ending it archives
the card. `cardRevision` / `cardUpdatedById` recorded for a later change feed.
`GET /api/partnership`, `/invite`, `/:id/respond`, `/:id/end`, `/agreements`;
`partnershipLimiter`. Nav link for learner + child. Browser-verified end to end
with two demo learners.

**Pair-first, team-aware.** The card lives on the partnership row, so a later
`Team` model grouping `Partnership`s is an aggregate view, not a reshape.
Deferred (ADR-009): async full-deal partnership practice, teams and their
shared surfaces, custom agreements, the change feed, and content review of the
16 agreement questions.

### NEXT / LATER roadmap items 8, 9, 11, 12 (2026-08-30) — [`../decisions/ADR-010-defence-ladder-curriculum-rush-and-toolkit.md`](../decisions/ADR-010-defence-ladder-curriculum-rush-and-toolkit.md)

Item **10** ("strong table" mode) is explicitly skipped — it needs a licensed
or neural bidding engine we don't have.

- **Item 9 — defence ladder + Both-Sides.** `DEFENCE_RUNGS` (nine skill
  families in teaching order); `listDefenceDeals` returns a per-rung rollup
  (attempted / atPar / mastered / comingSoon) and the `/defence` UI groups by
  rung, empty rungs shown as "coming". A `bothSides` deal replays from
  declarer's chair ("Now make it →") via a new stateless
  `lib/server/bridge/soloDeclarerPlay.ts` (learner plays declarer + dummy,
  E/W by bot, scored vs par); `POST /api/defence/both-sides[/play]`. Corpus
  stays at the 4 solver-verified deals (two `bothSides`); rungs 5–9 and
  count/suit-preference checkpoints are instructor + `defenseBot` work.
- **Item 8 — curriculum spine + spaced repetition.** 24 principle cards
  (`lib/server/curriculum/principles.ts`) in six stages; an SM-2-lite
  scheduler (`spacedRepetition.ts`) with four grades, ≤5 new/day, a UTC-day
  streak. Model `PrincipleReview` (migration `20260830250000`);
  `GET /api/curriculum`, `GET`/`POST /api/curriculum/review`; `/curriculum`
  page (summary + review session + spine). New `principle` kind in
  `/admin/content-review`.
- **Item 11 — rush modes.** 3-minute one-decision sprint, declarer / defence,
  difficulty ramps with the streak. Positions generated from the skeletons +
  solver and **cached** in `RushPosition` (reused across sessions — a reflex
  drill); `RushSession` holds a run. Client clock, server-checked with slack.
  A rush rating per mode, separate from the skill rating. Migration
  `20260830260000`; `GET`/`POST /api/rush`, `/rush/:id`, `/:id/answer`,
  `/:id/finish`; `/rush` page.
- **Item 12 — creator & classroom toolkit.** Shareable one-decision
  **puzzles**: `Puzzle` model (migration `20260830270000`), `POST
  /api/puzzles` + `/generate` + `GET /api/puzzles`, and the **login-free**
  `GET /api/puzzles/:slug` + `POST /api/puzzles/:slug/solve`. Public
  `/puzzle/:slug` (chrome-free) + `/embed/puzzle/:slug` (iframe); `/puzzles`
  creator page with copyable link + embed. **Class dashboard**:
  `GET /api/instructors/me/class` + `/class` — one table per active student
  (principles, reviews due, rush best, drills, last active). Nav: Puzzles for
  learner/child/instructor, Class for instructor.

549 tests. Follow-ons (ADR-010): defence rungs 5–9, rush-pool seeding,
`soloDeclarerPlay`/daily-deal dedup, "share as puzzle" from `/analyse` and
rush, deal→lesson / deal→clip, named classes.

### Moat deepening — daily loop hub + async partnership practice (2026-08-30) — [`../decisions/ADR-011-daily-loop-hub-and-async-partnership-practice.md`](../decisions/ADR-011-daily-loop-hub-and-async-partnership-practice.md)

- **"Your day" hub.** `lib/server/habit/dailyLoop.ts` (read model over the
  three existing daily tables, no new table): per-surface done-today status,
  a combined loop streak, and a weekly ladder (season points from Monday
  UTC; adult learners named in the top-10, children ranked privately).
  `GET /api/today`; `/today` page + a learner-dashboard nudge. Nav link for
  learner + child. `notify/transactional.ts` gains
  `sendDailyLoopReminder` / `buildDailyLoopDigest`, wired to the email stub
  and ready for a scheduler (the app has no cron yet — the /today page
  delivers the nudge in-app meanwhile).
- **Async partnership practice.** `lib/server/partnership/partnershipPractice.ts`
  + model `PartnershipPractice` (migration `20260830280000`). One deal, each
  partner plays it independently as declarer (bot plays E/W, via
  `soloDeclarerPlay`); when both finish, a comparison shows each partner's
  tricks vs par, tricks lost to double-dummy, and every trick where their
  lines diverged. `GET`/`POST /api/partnership/practice`, `/:id`,
  `/:id/play`. `/partnership` gains a practice section; `/partnership/practice/:id`
  is the play / waiting / comparison view. This is roadmap item 7's second
  half.

557 tests.

### Closing ADR-011's open threads (2026-08-30) — [`../decisions/ADR-012-cron-jobs-materialised-ladder-coop-defence-targeted-practice.md`](../decisions/ADR-012-cron-jobs-materialised-ladder-coop-defence-targeted-practice.md)

- **Cron endpoint.** `POST /api/cron/:job` (Bearer `CRON_SECRET`, always
  401 when unset). Jobs: `daily-reminders` (the streak email — no-op if the
  loop is done) and `ladder-sweep`. `lib/server/cron/jobs.ts`;
  `.env.local.example` + DEPLOY.md §9 (crontab / k8s CronJob).
- **Materialised ladder.** Model `LadderScore` (migration `20260830290000`).
  `lib/server/habit/ladder.ts` — one points formula, `recomputeLadderScore`
  (per-user, indexed), `getLadderView` (refresh caller + read the table),
  `sweepLadder` (cron). `/today` no longer scans every learner.
- **Co-op defence.** `PartnershipPractice.kind = "coop_defence"` (migration
  `20260830300000` adds `kind` + `meta`). One deal, bot declares
  double-dummy, West + East are the partners; shared play log, turn-gated,
  `analyzeDeal` grades the pair's defence. `POST /api/partnership/practice/coop`
  + `/:id/defend`; the play view polls every 4s while waiting.
- **Targeted practice.** `startPractice(userId, { targeted: true })` builds
  the hand from a declarer skeleton for a card-play weakness both partners
  share (409s cleanly when there's no overlap yet).

### Closing ADR-012's open threads (2026-08-30) — [`../decisions/ADR-013-in-process-scheduler-live-coop-play-teams-deferral.md`](../decisions/ADR-013-in-process-scheduler-live-coop-play-teams-deferral.md)

- **In-process job scheduler.** `instrumentation.ts` ticks every 5 min; each
  job claims a `CronRun` row per period (migration `20260830310000`) via a
  unique INSERT, so the reminder email sends at most once a day across
  replicas/ticks. `POST /api/cron/:job` stays as a forced manual trigger.
  `CRON_IN_PROCESS=0` / `CRON_REMINDER_HOUR_UTC` env. No external scheduler
  needed.
- **Live co-op play (SSE).** `lib/server/partnership/practiceEvents.ts` (in-
  process EventEmitter) + `GET /api/partnership/practice/:id/stream` — pushes
  state on every move, 4s DB re-check fallback, 20s keep-alive. The practice
  page holds one `EventSource` instead of polling.
- **Co-op declarer.** `kind = "coop_declarer"` — partners hold S + N, the bot
  defends double-dummy; same turn-gated shared line + post-mortem as co-op
  defence. The two co-op kinds share one code path
  (`humanSeatsFor` / `driveBotSeats` / `coopView` / `playCoopCard`).
  `POST /api/partnership/practice/coop-declarer` + `/:id/coop`.
- **Teams: deferred with a plan** (ADR-013 §4) — `Team` / `TeamMembership`
  over 2+ `Partnership`s, shared surfaces as read-models; no engine/transport
  work.

### Foundation depth + a core-platform audit (2026-08-30) — [`../decisions/ADR-014-foundations-depth-and-a-platform-audit.md`](../decisions/ADR-014-foundations-depth-and-a-platform-audit.md)

- **Foundation concepts got depth.** `ReviewedConcept` gains `snippets`
  (ordered teaching passages, read first) + `quiz` (multi-question, completes
  the concept at ≥70%). Content for all 19 concepts in `foundationDepth.ts`
  (kept separate — not expert-reviewed; new `foundation_depth` kind, 19
  items, in `/admin/content-review`). `answerFoundationQuiz` +
  `POST /api/foundations/quiz`; `/foundations` renders snippets then the quiz.
- **Core platform audit — no regressions.** 16 platform test files (151
  tests) green; live checks confirm the instructor/host directory, region
  fees, computed class occurrences on the dashboard, the payment-reaper
  sweep, and video-join guarding. None of the ADR-008..013 work touched the
  booking / marketplace / scheduling / payments tables.
- **Discoverability audit — everything reachable.** Every `(shell)` feature
  page is in `lib/nav.ts` for the right role or the avatar menu; the rest
  are dynamic detail routes reached from a parent. Note (not a gap): the
  learner rail is ~20 items and would benefit from grouping later.

574 tests. Branch `feat/p0-differentiation`, unmerged.

### Video call-length hardening + instructor class notes (2026-08-31) — [`../decisions/ADR-015-video-call-hardening-and-class-notes.md`](../decisions/ADR-015-video-call-hardening-and-class-notes.md)

- **Video 5-minute cap — cause confirmed, hardened.** The drop is
  `meet.jit.si`'s anti-abuse policy for iframe embeds; no client fix while
  pointed there. New `VIDEO_JITSI_DOMAIN` env points the embed at a
  self-hosted Jitsi (uncapped); `VideoAccess` / `JoinAccess` carry a
  `mode` (`jaas` | `self_hosted` | `public_demo`). `/join-class` now runs
  the call through `JitsiMeetExternalAPI`, warns up front on
  `public_demo`, and on a drop shows a one-click **Rejoin**.
  `.env.local.example` + `DEPLOY.md` document the three provider options.
- **Instructor class notes.** `ClassNote` model, one per **computed
  occurrence**, keyed `(instructorId, slotIndex, occurrenceDate)` — shared
  across a group class's bookings. Summary + points discussed + learnings
  + action items; draft, then **publish to learners**. The occurrence
  participant check is extracted to
  `lib/server/booking/occurrenceParticipant.ts` and now shared with video
  join. Routes:
  `GET|PUT /api/instructors/:userId/occurrences/:slot/:date/notes`,
  `GET /api/instructors/me/class-notes`, `GET /api/learners/me/class-notes`.
  `/class-notes` page linked from both dashboards; migration
  `20260830320000`.

581 tests (+5 `classNotes.test.ts`, + video/provider assertions). Branch
`feat/p0-differentiation`, unmerged.

### Card palette + synthetic-deal builder (2026-08-31) — [`../decisions/ADR-016-card-palette-and-synthetic-deal-builder.md`](../decisions/ADR-016-card-palette-and-synthetic-deal-builder.md)

- **Card notation.** `lib/cardText.ts` (`normalizeCardToken` — "hk" →
  "♥K") + `components/CardPalette.tsx` (a 4×13 click-to-insert grid). The
  animation studio's `cards` / `table` "visual items" boxes normalise on
  blur and carry an inline palette.
- **Synthetic-deal builder.** A new `deal` animation scene type — a full
  4-hand allocation + contract + declarer, validated (13/hand, 52
  unique, none unassigned, each with a specific message), double-dummy
  checked for a makes/−N verdict, and played out double-dummy into a
  52-card line the learner steps through. Up to 8 mid-play checkpoint
  questions. `lib/server/content/dealStudio.ts` +
  `POST /api/animation-studio/deal-play` (`dealPlayLimiter` 40/hr).
  `AnimationPlayer` gains `DealPlayback` (four hands as card faces,
  trick-by-trick, running declarer count). Rides the existing animation
  author → ready → attach → `/my-lessons` pipeline; no new model.

587 tests. Branch `feat/p0-differentiation`, unmerged.

**Front-door copy repositioned (2026-08-30).** The home page and site metadata
now lead with **diagnosis → targeted practice → measurable improvement** ("Know
where you're losing. Know how to improve.") instead of "guided learning
platform" / a booking-marketplace framing; instructors are framed as support and
as "teach here", not "hire here". Rationale and the full copy table are in
[`../strategy/roadmap.md`](../strategy/roadmap.md) §1. Open follow-up there:
a guest / anonymous "try it" path (both hero CTAs currently require sign-in). The
"Play Today's Deal" CTA now points at `/daily` (done).

### One shared bridge table across every deal-play screen (2026-08-31) — [`../decisions/ADR-017-one-shared-bridge-table.md`](../decisions/ADR-017-one-shared-bridge-table.md)

- **`DealTable` is perspective-aware.** `bottomSeat` (default `"S"`) rotates the
  four seats around the compass; `hands` / `remaining` are `Partial<Record<Seat>>`
  so a seat can render open or face-down. Arena / heading / rail CSS moved from
  seat-letter classes to `pos-*` + `seat-*`.
- **Every play screen migrated onto it**, one gated commit each, byte-identical
  for existing callers: the defence trainer (**true compass** — West at the
  bottom, dummy on the left after the lead), Both-Sides, partnership solo and
  co-op (`coop_defence` / `coop_declarer`), and `/analyse` (its static list
  becomes the `ReplayAnalysis` stepper when a pasted board has a full 52-card
  play — the one server change, an optional `puzzleSource` on `analyseHand`).
- **"Walk through this deal"** on `/daily`, `/defence` and the Decision Lab —
  the read-only trick-by-trick stepper on any finished hand. New
  `GET /api/daily/analysis` (409 before completion).
- **Card rendering unified** — logo-matched suit colours + alternating ♠♥♦♣
  order everywhere; the Fanned/Stacked toggle is one account-menu control
  (default Stacked, old per-screen control deleted); paced 2–3s bot-card
  reveal; dummy never shown before the opening lead; deal-walkthrough animation
  CSS namespaced off the shared table.
- No Prisma changes; no API-payload changes except the one optional `/analyse`
  field. `/counting` and `/rush` keep their minimal renderers by design.

### Navigation grouped by the learning loop; one instructor "Students" screen; assignable puzzle maker (2026-08-31) — [`../decisions/ADR-018-navigation-and-instructor-students.md`](../decisions/ADR-018-navigation-and-instructor-students.md)

- **`NavDef` is `{ label, sections }`.** The learner rail is grouped
  Learn / Practise / With a coach / Partnership / Progress; labels reviewed for
  clarity ("Rush" → "Speed drill", "Counting" → "Counting drill"). `/puzzles`
  and `/class` left the rail.
- **Instructor "Students"** — `Teaching cockpit` and `Class` merged;
  `/class` redirects to `/instructor-cockpit`; `classDashboard.ts` + route +
  client types deleted; the cockpit roster absorbed the class query (principles
  known, reviews due, rush best, last active) and is titled "Students" with a
  `?student=` deep link.
- **Puzzle maker is a cross-role, assignable action** — available to learners
  and instructors; an instructor can assign a puzzle to an **active** student
  (`validateAssignee`, 403 otherwise). Migration `20260831010000_puzzle_assignment`
  adds `Puzzle.assignedToId` + `assigneeSolvedAt`; `listMyPuzzles` returns
  `{ puzzles, assigned }`; surfaced on `/analyse` (Make a puzzle panel),
  `/my-lessons`, `/puzzles` and the instructor student detail.

### A complete beginner Foundations arc; bidding practice grades only the first answer (2026-08-31) — [`../decisions/ADR-019-foundations-beginner-arc-and-practice-grading.md`](../decisions/ADR-019-foundations-beginner-arc-and-practice-grading.md)

- **Foundations 19 → 25.** Six new beginner concepts — `trumps`,
  `dummy-and-play`, `hand-strength`, `bidding-as-language`, `first-bids`,
  `full-deal-walkthrough` — each with the full reviewed shape plus 2–3 snippets
  and a five-question quiz; two carry an interaction. The first fourteen concepts
  are now the "play a whole hand" arc **in dependency order** (auction flow
  before dummy; games/slams before point count; competitive `duplicate-scoring`
  moved to the end). Prereq / next links derive from array position.
- **`systems-conventions` widened** to name the system families (natural —
  SAYC / 2-over-1 / Acol — vs strong-club — Precision) and why the choice
  matters; +1 snippet, +2 quiz questions, explanation kept inside the lesson
  builder's agenda-phase length budget.
- **Bidding practice** — the box stays live after a call; **only the first
  attempt per item is graded** (later attempts recorded `context: "retry"`, new
  enum, migration `20260831000000_bidding_retry_context`, excluded from
  progress); a **5-second Undo** hard-deletes a misclicked attempt
  (`DELETE /api/bidding-practice/attempts/[id]`, owner-scoped, 30s window).
- The six new concepts and the expanded `systems-conventions` are in
  `/admin/content-review` but **not yet instructor-signed-off** — content-review
  set is now **25 foundations + 25 depth sets** (see `release-audit.md`).

### Housekeeping (2026-09-01)

- The eight HTML artifacts (product vision, feature guide, pilot playbook,
  investor deck, the Bridge Moat brief, and the rail / bidding-table / UX
  design work) are versioned under [`../artifacts/`](../artifacts/) with a
  README; previously scratch files / shared web artifacts only.
- Landing-page spacing polish (hero, "How it works", the two audience cards).
- Local build cruft removed; root `.gitignore` hardened. No tracked-file
  impact.

**595 Vitest tests / 74 files.** typecheck / typecheck:test / lint (0 errors) /
production build green.

### AI-assisted content authoring for instructors (2026-09-02) — [`../decisions/ADR-020-ai-assisted-content-authoring.md`](../decisions/ADR-020-ai-assisted-content-authoring.md)

- **Grounded polish, not free generation.** New `lib/server/content/aiPolish.ts`
  hands the LLM (`claude-haiku-4-5`, plain `fetch`, `503` without
  `ANTHROPIC_API_KEY`) the current animation / lesson document, the reviewed
  concept's facts and the instructor's brief, and takes back only rewritten
  prose. Machine guardrail: every `cards`/`table`/`auction`/`deal` scene is
  spliced back from the instructor's own document by `id` (deep-equal → `502`);
  `validateAnimationDocument` / `validateGrounding` runs again on save. Human
  guardrail: the result is an ordinary new revision, `status` reset to `draft`,
  reviewed before "Mark ready". `POST /api/{animation-studio,instructor-lessons}/:id/polish`,
  `aiPolishLimiter` 20/hr.
- **Admin-granted access.** `InstructorProfile.aiContentEnabled` (default off),
  toggled on the Manage Accounts screen (`PATCH /api/admin/users/:id`).
- **Usage metered, not charged.** Append-only `AiContentUsage` ledger (one row
  per polish / import). No money moves in pilot mode; a time-boxed paid grant is
  the documented follow-up.
- **JSON import / export.** "Download JSON" (client blob, `lib/download.ts` —
  first file I/O in the codebase) and "Import JSON" on both editors; an import
  becomes a fresh draft through the same grounding gate.
- Migration `20260902000000_ai_content`. Shared Zod schemas extracted to
  `lib/server/content/{animation,lesson}DocumentSchema.ts`.

**608 Vitest tests / 75 files** (+`aiPolish.test.ts`, + lesson polish/import + admin
toggle cases). typecheck / typecheck:test / lint (0 errors) / build green. Branch
`feat/p0-differentiation`, unmerged.

### Merged and released (2026-09-01)

`feat/p0-differentiation` (ADR-005…019) merged to `main` via PR
[#3](https://github.com/prakharbansal0810/BridgeGuru/pull/3) as merge commit
`820fd48`; `release-and-publish` cut **`v0.0.24`** and published the GHCR image.
`v0.0.24` is the version shipping to the closed pilot. Post-release gates remain
per `release-audit.md`: the content review, E2E breadth, backup/rollback
rehearsal, an email provider, and a live deployed-environment smoke check.

## P1 operating status

| Capability | Status | Notes |
|---|---|---|
| Identity, roles and guardian/child accounts | Functional | Database sessions, verification flows and role-scoped routes |
| Instructor onboarding and profiles | Functional | Application, admin verification and public directory |
| Scheduling, attendance and video | Functional | Occurrence-based calendars, attendance and provider-backed join links |
| Booking, payment and earnings | Functional beyond learning-loop need | Real provider seams plus safe fallback; retain without expanding payment scope |
| Lesson and practice feedback | Functional | Learner reflections, draft outcomes, private/published instructor practice review and editable occurrence-owned post-session feedback |
| Founder pilot metrics | Functional first version | Placement completion, draft adoption, practice completion, review coverage, follow-ups, foundation checks, session rating, confidence, pace and renewal intent |
| Automated browser coverage | Functional starter | The authenticated learner-feedback-to-instructor handoff runs in desktop Chromium and a 390×844 touch/mobile viewport with horizontal-overflow assertions |
| Production release automation | Functional image pipeline | Pushes to `main` run CI, create a patch release and publish a versioned/`latest` GHCR image; runtime rollout still depends on the configured external Argo CD environment. CI now also runs `npm audit --audit-level=high` and `npx prisma validate` on every push and pull request, so a high-severity dependency vulnerability or a malformed schema can no longer merge to `main` unnoticed |

## Architecture decision

BridgeGuru remains one Next.js/TypeScript deployable backed by PostgreSQL. Bidding, content, practice, learning and operations have typed service/API boundaries that can be extracted later, but measured pilot load does not justify microservices. This follows the current technical specification and avoids distributed consistency and operating cost before product validation.

## Next priorities

1. Run the instructor correctness and usability review across the launch corpus, bidding items, practice deals and animation snippets.
2. Run the pilot and inspect the complete scorecard, including post-session confidence, pace and renewal signals.
3. Expand browser coverage from the session-feedback handoff through placement, lesson assignment, decision practice and instructor review; add targeted mobile visual regression only where pilot use finds layout risk.
4. Exercise backup restore and production rollback procedures against the deployed environment.
5. Use the observed evidence—not catalogue size—to decide whether to deepen bidding, animation rendering or group teaching next.

## Definition-of-done gap

The code now supports the end-to-end learning loop. Launch readiness is still conditional on human Bridge-content review, observed pilot usage, production smoke verification and operational restore/rollback rehearsal. Those are release activities, not reasons to add broader product scope.
