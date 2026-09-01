# Platform roadmap & positioning

**Status:** Exploratory — direction, not accepted scope. Nothing here governs the
build until it becomes a `docs/product/*` change or an ADR. See `docs/README.md`.
**Date:** 2026-08-30
**Companion:** [`bridge-moat.md`](bridge-moat.md) (the defensibility analysis this
roadmap operationalises).

The guiding principle, from the moat analysis:

> Stop trying to win on features. Win the first 18 months on execution and focus —
> be the only product obsessed with **learning** while BBO is obsessed with **play** —
> and spend that window locking in the three things that compound: the **instructor
> graph**, the **proprietary outcome corpus**, and **institutional distribution**.
> Every design decision is judged by: does this deepen the corpus, the partnership
> graph, or the institutional hook?

A fourth thing gates all of them: the **learner habit loop** (daily retention).
The loop's three surfaces (deal of the day, curriculum review, rush) are now
tied together by the **`/today` hub** — one status, one combined streak, one
weekly ladder ([ADR-011](../decisions/ADR-011-daily-loop-hub-and-async-partnership-practice.md)),
with the ladder materialised and the daily reminder email wired to an
authenticated cron endpoint ([ADR-012](../decisions/ADR-012-cron-jobs-materialised-ladder-coop-defence-targeted-practice.md)) —
set `CRON_SECRET` + a scheduler (DEPLOY.md §9) to turn the email on.

---

## 1. Positioning — the front door

The product screens already carry the right voice (`/improve` → "Where you bleed
tricks", `/defence` → "Practise the hardest skill, on your own"). As of commit
`a29b43f` the home page and site metadata match it:

| Where | Live copy |
|---|---|
| Metadata | *Get better at Bridge. Find your weaknesses. Practise what matters. Play smarter.* |
| Hero headline | *Know where you're losing. Know how to improve.* |
| Hero sub | *See where you lose tricks, uncover the skills holding you back, and practise exactly what will make you better. Expert coaching when you need it.* |
| Hero CTAs | **Find My Level** · **Play Today's Deal** |
| Ambition line | *From your first hand to your best Bridge.* |
| Journey | Learn the essentials → Find your level → Discover your weak spots → Practise what matters → See yourself improve |
| Instructors | *Know what every student needs next.* / *Your students. Your expertise. Your content. Your income.* / **Start Teaching** |

The through-line: **diagnosis → targeted practice → measurable improvement**, not
generic "learn Bridge", and not a booking marketplace. Instructors are present as
support, not the headline.

---

## 2. The bidding engine (GIB / Argine / Ben)

Why the pilot bidding bot is rule-based and weak, and why we don't just adopt a
strong engine:

- **GIB** — owned by Bridge Base Online, no licence, no API, runs only inside BBO.
- **Argine** — owned by Funbridge, their competitive advantage, not a component.
- **Ben ("Big Ben")** — open source, but a research engine: large neural-net
  models, wants a GPU, needs its own Python service, plays one fixed system.
  Integrating it is an AI-microservice project, not a dependency.

What *is* free and best-in-class is the **double-dummy solver** (already in use) —
the "perfect play" oracle for grading and analysis. It is not a bidding engine.

**The reframe:** for a learning platform, a weaker bot that can **explain every
call in the system we teach** beats a strong black box. "Weaker than GIB" only
hurts the *"just let me play a serious game"* use case, which is not the wedge.

**Plan:** now — harden the rule-based bot on the taught system, narrate every
call, keep the solver for all card-play truth. Later — a "strong table" mode via
Ben or a licence, for realistic full-board play. Long term — train our own small
engine on our corpus + the solver; the model *and its training data* become
un-copyable.

---

## 3. Roadmap

Tags: **[Corpus]** proprietary "what fixed what" data · **[Graph]** relationship
lock-in · **[Distribution]** federations / schools / language · **[Habit]** daily
retention.

**[Graph] is four relationship types, not one:** instructor ↔ student, the
two-player **partnership**, the **team** (two or more pairs, ~4–6 players, who
practise / play / study as one unit — a shared space with shared deals, shared
results and shared review), and the **club / study group**. The switching cost
compounds with each: you don't leave a platform where your partner, your team and
three years of shared agreements and results live. The partnership/team primitive
is item 7 (NEXT); the data model should be built pair-first but team-aware from
the start. **First slice shipped** — see item 7.

### NOW (~3 months) — make the loop undeniable, start the data, land the first instructors

1. **A real improvement engine, not a v1.** Mistake vocabulary 8 → ~25 named
   weaknesses (instructor-reviewed); the **deal-generation engine** (constrained
   skeletons + double-dummy verifier + heuristic-ladder difficulty rating) so
   every drill is a fresh, targeted, difficulty-matched hand; per-weakness
   progress over time. — [Corpus][Habit]
   **Keep the replay-from-the-mistake path alongside the fresh deal:** a learner
   must also be able to re-enter *the same* deal at the decision point where they
   went wrong, play a different card, and see the double-dummy outcome change —
   "what that one card actually cost". Fresh deal = new practice; replay = the
   lesson lands. Ship both.
2. **Counting trainer.** A 3-minute daily drill — "how many spades does West hold
   now?", "how many tricks are you winning?" — the master skill nobody trains. — [Corpus][Habit]
3. **Instructor cockpit v1.** One screen: each student's weakness profile, assign
   a targeted deal/drill in two clicks, a note they see inside the replay. Make
   it delightful. — [Graph][Corpus]
4. **Analyse any hand.** Paste a hand or a BBO/RealBridge board → the same
   trick-by-trick "vs. perfect play" breakdown and weakness tags. — [Corpus][Distribution]
5. **Deal of the day + streaks.** One hand everyone plays daily, "you beat 68% of
   players who held your cards". — [Habit]
6. **Finish content review + a visible rating.** Two trusted players review the
   launch corpus; one honest, transparent skill number. — [Habit], trust

### NEXT (3–9 months) — single players → partnerships, learners → a pipeline

7. **Partnerships — and teams — as a first-class object.** "Add your regular
   partner": a shared, living, versioned, testable **system card** the app
   teaches and quizzes you both on, flagging disagreements. Async full-deal
   practice, bot fills empty seats. Then **teams**: a named group of two or more
   pairs with a shared space — shared deals, shared results, shared review, a
   team weakness view — so a whole team can practise together. Bridge's
   structural edge over chess is that it's cooperative; the partnership *and the
   team* are the switching cost. — [Graph]
   **v1 shipped (2026-08-30, [ADR-009](../decisions/ADR-009-partnerships-as-a-first-class-object.md)):**
   the `Partnership` object (pair-first, team-aware), invite by email/username,
   and the 16-row system card with `split` / `agreed` detection.
   **Async full-deal practice added (2026-08-30, [ADR-011](../decisions/ADR-011-daily-loop-hub-and-async-partnership-practice.md)):**
   each partner plays one deal as declarer on their own; a comparison shows
   where their lines matched the double-dummy best.
   **Co-op defence + shared-weakness targeting added ([ADR-012](../decisions/ADR-012-cron-jobs-materialised-ladder-coop-defence-targeted-practice.md)):**
   partners take turns defending one deal against the bot; a practice hand
   can be built around a card-play mistake they both make.
   **Live SSE co-op play + co-op *declarer* mode added ([ADR-013](../decisions/ADR-013-in-process-scheduler-live-coop-play-teams-deferral.md)):**
   a partner's move lands on your board without a poll; a partnership can now
   run declarer play together (S + N), not just defence.
   **Teams are deferred with a recorded plan** ([ADR-013](../decisions/ADR-013-in-process-scheduler-live-coop-play-teams-deferral.md) §4):
   `Team` / `TeamMembership` grouping 2+ `Partnership`s, with shared surfaces
   (team weakness view, team ladder, team practice feed, captain-assigned
   deals) as read-models over data that already exists per member/pair — no
   new engine or transport. Still to build there, plus: custom agreements, a
   system-card change feed, content review of the 16 questions.
8. **Curriculum spine + spaced repetition.** A clear path to competence with the
   *principles* of the classic books as spaced-repetition drills. — [Corpus][Habit]
   **v1 shipped (2026-08-30, [ADR-010](../decisions/ADR-010-defence-ladder-curriculum-rush-and-toolkit.md)):**
   24 principle cards in six stages, an SM-2-lite scheduler (≤5 new/day, review
   streak), `/curriculum`. Still to build: more principles, and tying each to
   the drill that trains it.
9. **Defence trainer, properly.** 4 deals → 40+, instructor-authored, the full
   progression (attitude → count → suit-preference → signals under competition →
   counting declarer → the killing switch), plus Both-Sides deals. — [Corpus][Graph]
   **v1 shipped (2026-08-30, [ADR-010](../decisions/ADR-010-defence-ladder-curriculum-rush-and-toolkit.md)):**
   the nine-rung ladder with per-rung mastery, and Both-Sides (replay a
   defended deal as declarer). Corpus still 4 solver-verified deals — rungs
   5–9 and count/suit-preference signals are instructor + `defenseBot` work.
10. **"Strong table" mode.** Ben or a licensed engine for a full competitive board
    against a near-expert, then analysed. Keep the explainable bot for teaching. — retention
    *(Not started — needs a component we don't have.)*
11. **Rush modes.** Declarer-rush / defence-rush, 3 minutes, harder as you go, a
    rush rating. — [Habit][Distribution]
    **v1 shipped (2026-08-30, [ADR-010](../decisions/ADR-010-defence-ladder-curriculum-rush-and-toolkit.md)):**
    both modes, streak-driven difficulty ramp, a rush rating, `/rush`.
    Positions are a solver-generated cache that warms up over the first runs.
12. **Creator & classroom toolkit.** One click: any deal → lesson / shareable
    puzzle link / embeddable widget / animated clip. Class dashboards. — [Graph][Distribution]
    **v1 shipped (2026-08-30, [ADR-010](../decisions/ADR-010-defence-ladder-curriculum-rush-and-toolkit.md)):**
    shareable one-decision puzzles (public link + iframe embed, login-free
    solve) and the instructor class dashboard. Still to build: "share as
    puzzle" from every surface, deal→lesson, deal→clip, named classes.

### LATER (9–18 months) — distribution, language, moat compounding

13. **India, properly.** Hindi + regional languages, low-data mobile build, a
    visible ladder from daily deal → rated events → BFI junior camps → national
    team; inter-college leagues. — [Distribution]
14. **Federation / school partnerships.** Be the official learning + junior-pathway
    tool for a federation or school system. Business development; the product
    must be ready. — [Distribution]
15. **Own the engine.** Train a small model on the accumulated corpus + solver. — [Corpus] → moat
16. **Narrative content engine.** Deal-of-the-day with a story — characters,
    history, "spot the famous inference". A content edge chess lacks. — [Distribution], brand

### Do NOT build

- Another live human-tournament platform to fight BBO on player numbers — you
  lose. Interoperate (import their hands) instead.
- Bidding-engine strength for its own sake — explainability beats strength for
  teaching.
- More payments / booking / video scope.
- Fifteen shallow features. Two deep ones nobody else has beat twenty me-too features.

---

## 4. Open TODOs

- **Anonymous "try it" path / guest mode.** Both hero CTAs still require
  sign-in; `/foundations` is the only public interactive surface. The daily deal
  (`/daily`) now exists with a stateless guest play API — finish the guest-mode
  UI so a logged-out visitor can play that hand from the home CTA, prompted to
  sign in to keep a streak / see their percentile.
- ~~**"Play Today's Deal" CTA target.**~~ Done — the home CTA points at `/daily`.
- **Content-review sign-off** is now a live checklist at
  `/admin/content-review` (item 6): **25 foundations** + 25 mistake themes + deal
  skeletons + defence corpus + 20 bidding items + 24 curriculum principles +
  **25 foundation depth sets (snippets + quizzes)** — the six newest concepts
  and the widened `systems-conventions`
  ([ADR-019](../decisions/ADR-019-foundations-beginner-arc-and-practice-grading.md))
  are **new & unreviewed**, on top of the depth sets from
  [ADR-014](../decisions/ADR-014-foundations-depth-and-a-platform-audit.md).
  The card-play kinds are the launch gate. Two trusted players still need to
  walk it before pilot (see `docs/product/release-audit.md`).
- **Second deal source — the "volume-fast" archive importer (founder wants this).**
  The NOW deal-generation engine is a native constrained reject-sampler
  (`lib/server/bridge/dealGen.ts`), best for *targeted* drills. As a later
  second source, add an importer that ingests public hand archives (national
  federation hand records, vugraph / BBO LIN, Bridge Master problem sets),
  double-dummy-solves each board, and auto-tags it by weakness theme — giving a
  large browsable corpus fast without hand-writing skeletons. Keep the sampler
  for "drill this exact weakness at this exact level"; use the archive for
  breadth, "deal of the day" variety, and cold-start volume. Not NOW scope;
  recorded so it isn't lost.
- **Video provider for the pilot.** The class call falls back to the public
  `meet.jit.si` demo, which drops embedded calls after ~5 minutes (its own
  anti-abuse policy — not our code). Hardened in
  [ADR-015](../decisions/ADR-015-video-call-hardening-and-class-notes.md): set
  `VIDEO_JAAS_*` or `VIDEO_JITSI_DOMAIN` (DEPLOY.md) for an uncapped call; the
  join page warns and offers one-click Rejoin until then. A real pilot needs
  one of the two configured.
- ~~**Durable record of what a call covered.**~~ Done
  ([ADR-015](../decisions/ADR-015-video-call-hardening-and-class-notes.md)) —
  instructor class notes (summary / points discussed / learnings / action
  items) per occurrence at `/class-notes`, published to the learners in that
  class, linked from both dashboards.
- ~~**Instructor-authored teaching deals + a card palette.**~~ Done
  ([ADR-016](../decisions/ADR-016-card-palette-and-synthetic-deal-builder.md)) —
  a click-to-insert card palette + lenient notation ("hk" → "♥K") in the
  animation studio, and a new `deal` scene: build a full 4-hand deal, get a
  double-dummy makes/−N verdict, and hand learners a trick-by-trick
  walkthrough of the optimal line with mid-play checkpoint questions.

---

## 5. Pilot feedback — proposed

Ideas raised while walking the product during the Foundations polish
(Sep 2026). **Not scope yet** — each has a recommendation; promote to an ADR
or an Open TODO only after deciding. Kept here so they are not lost.

- **Counting drill — a "from memory" mode.** Today `/counting` shows every
  quitted trick in a scrollable list, so the learner tallies from a written
  record. Add a second mode, chosen at drill start (**"See the record"** /
  **"From memory"**): animate the tricks up to each freeze, then hide the
  record and ask the question — training the running count in the head, which
  is the skill that actually matters (this is the "master skill nobody trains"
  framing of item 2). Keep both modes; the review mode is the on-ramp.
  Infrastructure mostly exists (`countingTrainer` already stores the full
  play log; `usePacedDeal` / `PacedReveal` exist). *Open design calls, worth a
  short spec first:* pace / speed control, replay allowance (once vs. "watch
  again"), how many tricks before the first question, mobile playback.
  *Size:* ~1 focused day. **Recommendation: write a one-page spec, then build.**

- **Adaptive daily plan — orchestrate, don't rebuild the deck.** "Daily
  review" (`/curriculum`) is spaced repetition of a **fixed** 58-principle
  deck; the schedule adapts per learner (SM-2-lite) but the content set does
  not, and it is not driven by the mistakes a learner makes in play.
  Mistake-driven adaptivity already lives — correctly — in the practice-deal
  engine (`mistakeThemes` + `dealGen`), not the principle deck.
  **Recommendation:** (a) *fix the naming* so "Daily review" clearly reads as
  "keep what you've learned fresh" — **done** (page eyebrow / heading / copy,
  Sep 2026); (b) make `/today` genuinely orchestrate **one adaptive daily
  plan** — your due reviews + a drill on your current weak spot + the next new
  thing — instead of three separate destinations. Do **not** re-engineer the
  principle deck to weight by play-mistakes; that is a large build for the
  wrong lever, and worth reconsidering only if the pilot shows the fixed deck
  is a real problem.

- **Glossary term hover / link-back.** Explored during the "Section 0 · Key
  terms" work (shipped v0.0.28): make glossary terms in body copy hover-to-
  define and link back to Key terms. **Parked as overkill** — app-wide
  auto-detection is fragile (false positives on "hand", "lead", "call",
  "double"…) and visually noisy, and the one-click Key terms section already
  covers ~80% of the need. **Recommendation:** defer until the pilot shows
  learners get stuck on vocabulary; if revisited, contain it to Foundations
  concept prose with a hand-curated ~15-term allowlist and a hover card — not a
  global auto-linker.
