# ADR-016: Card palette + instructor synthetic-deal builder

**Status:** Accepted
**Date:** 2026-08-31
**Builds on:** ADR-006 (animation studio), ADR-014
**Deciders:** Prakhar Bansal (founder)

## Context

Two gaps surfaced while walking the instructor content tools:

1. The animation studio's `cards` / `table` scenes ask the instructor to
   type cards as a **suit glyph + rank** ("♠K"), but there is no key for
   ♠♥♦♣ and no palette — an unreasonable ask mid-prep.
2. There was **no way to author a full teaching deal** (all four hands +
   contract + declarer) and step a class through the play to show how a
   contract is made, with comprehension checks along the way. The
   interactive practice deals are a fixed reviewed set the instructor can
   only attach, not extend; `/analyse` is a prep tool whose output is not
   shown to learners.

## Decision

### 1. Card notation: palette + lenient parsing

- **`lib/cardText.ts`** — one shared, client-safe module for card
  notation. `normalizeCardToken` turns anything that reads as a card
  ("hk", "10s", "K♦", " q c ") into canonical glyph form ("♥K", "♠10")
  and returns `null` for non-cards; `normalizeVisualItems` applies it
  line-by-line, leaving phrases and running totals untouched.
- **`components/CardPalette.tsx`** — a 4×13 click-to-insert grid (suit
  rows, rank columns, red ♥♦, `disabled` set for greying out cards
  already dealt). Reused by the visual-items editors and the deal
  builder.
- The `cards` / `table` "visual items" textareas now **normalise on
  blur** and carry an inline `＋ Insert a card` palette, so a keyboard
  user can type `hk` and a mouse user never touches a glyph.

### 2. Synthetic-deal builder — a new `deal` animation scene

Rather than a new model and a new attach flow, a full teaching deal is a
new **`deal` scene type** on an animation. It rides the existing
pipeline: author → *Mark ready* → attach to a lesson concept → the
learner sees it in `/my-lessons` via `AnimationPlayer`. The instructor
can still put `title` / `explain` / `prompt` scenes around it.

`AnimationScene.deal` (`AnimationDeal`) holds:

- `hands: Record<Seat, string[]>` — canonical card tokens
- `level` / `strain` / `declarer`, and `openingLeader` (derived = LHO of
  declarer, stored)
- `play: DealPlayEntry[]` — the **double-dummy optimal 52-card line**,
  server-computed
- `ddDeclarerTricks` — par for the declaring side from the opening lead
- `checkpoints: { afterTrick, question, answer }[]` — up to 8, surfaced
  mid play-through

**`lib/server/content/dealStudio.ts`** + **`POST
/api/animation-studio/deal-play`** (instructor-only, `dealPlayLimiter`
40/hr):

- **Validation** (`parseHands`) — exactly 13 per seat, all 52 present, no
  duplicates, every token a real card. Each failure is a specific
  message ("6 cards not yet dealt: ♦Q …", "The ♥3 is in both North's and
  East's hands", "North has 14 cards, not 13").
- **Double-dummy sanity check** — one `solveBoard` from the opening lead
  gives `ddDeclarerTricks`; the response carries a `verdict` ("makes
  exactly", "makes +2", "3 down") the editor shows before the instructor
  saves.
- **Auto play-through** — `optimalLine` plays the whole deal out with an
  `ddBestCard` loop (each seat maximises its own side's tricks = the
  double-dummy line), with a forced-card shortcut to cut solver calls.
  ~0.5–2s for a full deal.

**`validateAnimationDeal`** (sync, in `validateAnimationDocument`, no
solver) re-checks the allocation and **replays the stored 52-card line
through the play engine** so a tampered or stale `play` is rejected on
save. Any hand/contract edit in the UI **clears** `play`, and an empty
`play` on a `deal` scene fails validation — so a stale line can never be
saved; the instructor must rebuild.

**`AnimationPlayer` → `DealPlayback`** — all four hands as real card
faces (played cards fade), a trick-by-trick stepper (Prev / Next / Play),
the running "declarer has won N", checkpoint questions with a Reveal
button, and a closing "declarer made N — makes/−N (double-dummy)".

### Rejected alternatives

- **A standalone `InstructorDeal` model + its own attach flow.** The
  scene-type route reuses the whole animation lifecycle (private draft,
  ready gate, revision pinning, learner delivery) for free.
- **Re-solving the deal on every document save** to guarantee the line is
  DD-optimal. Too slow for a hot path. Instead the save-time check is a
  cheap legal replay; the "is it optimal" claim is shown once at build
  time.
- **Defender plays "a" legal card** (cheaper) instead of the full DD
  line. It makes the defence look foolish and defeats the teaching
  point.

## Consequences

**Better.** An instructor can compose a full deal, get told immediately
whether the contract makes double-dummy, and hand learners a stepped
walkthrough with mid-play comprehension checks — the "showcase how the
contract is achieved" capability that was missing.

**Worse.** `AnimationScene` gains an optional `deal` payload and the
document validator now runs a 52-card engine replay for `deal` scenes
(sync, cheap). One new `<img>` lint warning in `AnimationPlayer`
(card faces — consistent with the file's existing `cards`-scene imgs).
`animationStudio.ts` now imports `dealStudio.ts` (value import;
`dealStudio` imports nothing back).

**Unchanged.** Everything through ADR-015. Generated animations are
untouched — `deal` scenes are only ever added by the instructor. 587
Vitest tests (up from 581); typecheck / typecheck:test / build clean.

## Not covered — deferred

- **A standalone deal library** — deals live on the animation that owns
  them; there is no cross-lesson "my deals" catalogue.
- **Branching checkpoints / graded answers** — checkpoints are
  reveal-on-click, not scored (the same choice as `prompt` scenes).
- **Hiding defenders' hands** — the walkthrough is a double-dummy
  demonstration and shows all four hands by design.
- **Content review** — an instructor-authored deal is not a *reviewed*
  deal and is not part of `/admin/content-review`; it is a private
  teaching artefact, ready-gated like the rest of an animation.
