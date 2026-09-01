# ADR-017: One shared bridge table for every deal-play screen

**Status:** Accepted
**Date:** 2026-08-31
**Builds on:** ADR-005 (Decision Lab replay), ADR-010 (defence ladder), ADR-016 (card notation)
**Deciders:** Prakhar Bansal (founder)

## Context

The product renders a bridge table in a lot of places: placement, the daily
deal, standard practice, instructor-practice replay, the Decision Lab, the
defence trainer, partnership solo and co-op play, the "Both-Sides" branch, and
`/analyse`. Five of those already shared one component — `DealTable` in
`app/(shell)/learner-quiz/_shared.tsx`. The rest rolled their own text-glyph
renderers (`CardRow` / `Cards`), listed "this trick" as a line of text instead
of the animated arena, and had no trick piles, seat avatars, face-down rails or
paced reveal. A learner got a visibly poorer table the moment they left the
placement / daily path, and defence in particular showed the deal from a fixed
"South at the bottom" orientation even though you defend as West.

Two smaller issues rode along: suit colours and ♠♥♦♣ ordering were inconsistent
across screens, and the deal-walkthrough animation's CSS was leaking into the
shared table.

## Decision

### 1. `DealTable` becomes perspective-aware

`DealTableView` gained `bottomSeat?: BridgeSeat` (default `"S"` — every existing
caller is unchanged). `visualPos(seat, bottom)` rotates the four seats around the
compass; the layout stays *positional* (top heading + hand, middle band with
left/right rails + arena, bottom hand + heading) and the rotation decides which
seat fills each slot. `hands` / `remaining` widened to
`Partial<Record<BridgeSeat, …>>`: a seat that is present renders an open hand, a
seat that is absent renders face-down backs from its `remaining` count. `onPlay`
widened to `(seat: BridgeSeat, card) => void`. Arena slots carry two classes —
`pos-{top|right|bottom|left}` (geometry + slide direction) and `seat-{n|e|s|w}`
(border colour) — and the CSS `.arena-slot.n/.e/.s/.w`, `.seat-heading.s`,
`.side-rail.west/.east`, `.trick-arena.collecting-*` were renamed to the
position-based classes with an `@media` mirror.

### 2. Every play screen migrated onto it, one at a time

Each of the following was moved to `DealTable` behind its own typecheck /
lint / test / browser-verify / commit, rendering pixel-identical for the
existing callers:

- **`/defence` — true compass.** You sit **West** at the bottom; dummy (North)
  renders on your **left** where it actually sits, gated on `state.dummyRevealed`
  (face-down until the opening lead); partner (East) is face-down on top;
  declarer (South) face-down on the right. Same orientation as BBO / RealBridge.
- **"Both-Sides"** (make the contract you just defended) — viewer =
  `bothSides.declarer` at the bottom, `bothSides.dummy` on top, opponents
  face-down; `usePacedDeal` added for parity with `/daily`.
- **Partnership solo play** (`mode === "play"`) and **co-op play**
  (`coop_defence` / `coop_declarer`) — `co.yourSeat` at the bottom; in co-op
  defence the co-defender is face-down on top and dummy appears at its real
  compass side after the lead. `remaining` per seat is derived client-side from
  `co.tricks` + `co.currentTrick`.
- **`/analyse`** — when a pasted board carries a complete, legal 52-card play,
  the static card-by-card list is replaced with the same read-only
  `ReplayAnalysis` stepper the Decision Lab uses (trick nav + per-trick
  double-dummy mistake callouts). A board with no `[Play]` still renders the
  static view. This is the one server change: `analyseHand` also returns a
  `puzzleSource` (`dealData` + `playLog`) when the play is complete.

### 3. "Walk through this deal" on every result screen

The read-only replay stepper is now reachable from the end of `/daily`,
`/defence` and the Decision Lab as a plain **Walk through this deal** button, so
a learner who just finished a hand can step back through it trick by trick. New
`getDailyAnalysis` + `GET /api/daily/analysis` (409 before the deal is finished);
`defenceTrainer` and the defence completion state now expose `hands` +
`postMortem` for the panel.

### 4. Card rendering unified

- **True suit colours + alternating ♠♥♦♣ order** everywhere, matched to the
  logo (ADR-016 palette task).
- **Fanned / Stacked toggle** is a single account-menu control
  (`components/UserMenu.tsx` → `useCardView`), default **Stacked**. The old
  per-screen `CardViewControl` and its CSS were deleted.
- **Paced automatic play** — `usePacedDeal` reveals each bot's card over
  2–3s so the learner can follow the trick instead of it snapping shut.
- **Dummy is never exposed before the opening lead** on any surface.
- The deal-walkthrough animation CSS is namespaced so it can no longer clobber
  the shared table.

## Rejected alternatives

- **Leave the four secondary screens on their text renderers.** They are the
  screens where a beginner spends the most time (defence, partnership practice);
  a second-class table there undercuts the whole "one coherent product" claim.
- **A second, defence-specific table component.** The rotation is ~40 lines of
  geometry; a fork would double the surface that every future table change has
  to touch.
- **Rebuild `/analyse` as live play.** Out of scope — `/analyse` is a
  paste-and-inspect prep tool. Only its *output* was aligned with the replay
  stepper; `/counting` (a number-pad quiz) and `/rush` (a 60-second drill whose
  pacing the 2–3s reveal would sabotage) were deliberately left alone.

## Consequences

**Better.** One table component, one set of table CSS, one card-view
preference, one replay stepper — every deal-play screen looks and behaves the
same, and defence finally orients the learner the way every other bridge client
does. "Walk through this deal" turns every finished hand into a review.

**Worse.** `DealTable` is more complex internally (the rotation helpers, the
`Partial<Record>` hand/`remaining` maps, the `pos-*` / `seat-*` class split).
`analyseHand`'s response gained an optional `puzzleSource`. A handful of new
`<img>` lint warnings on card faces, consistent with the existing ones.

**Unchanged.** No Prisma changes and no API-payload changes for the table work
itself (every field the rotated table needs was already in each state object);
`/analyse` gained one optional response field. Placement, `/daily`, standard
practice and instructor-practice replay render byte-for-byte as before.

## Not covered — deferred

- **`/counting` and `/rush`** keep their bespoke minimal renderers by design.
- **A shared table for the animation studio's `deal` scene** — that playback
  (ADR-016) is a four-hands-visible teaching demo with different needs; not
  merged into `DealTable`.
- **Mobile visual-regression coverage** of the rotated layouts — pilot use will
  say where it is worth adding.
