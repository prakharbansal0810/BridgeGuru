# ADR-006: Making the differentiation land — lesson arcs, do-it foundations, a real animation player

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-005 (the differentiated learning loop); the pilot-readiness review's P1 items
**Deciders:** Prakhar Bansal (founder)

## Context

ADR-005 closed the P0 gaps — the loop can now test the thesis. The P1 items are
the ones that decide whether a test user *feels* the difference: an instructor
reading a generated draft, a beginner's first ten minutes, and an instructor
told they can attach an "animated snippet". Each was closer to a placeholder
than a product. This ADR records how they were closed, additively, with no
schema change.

## Decision

### 1. Generated lessons are a filled teaching template, not a concept list

`generateGroundedLesson` now emits, alongside the concept `sections`:

- **`agenda`** — a timed arc: warm-up → one "teach" phase per concept →
  demonstrate → checkpoint → assign. Minute weights are tuned by level and the
  phases sum to the session length. Every phase carries real prose derived from
  the concept (objective, explanation, misconception).
- **`demonstration`** — the entry-rung practice deal of the first concept that
  has one, promoted to an in-lesson worked demonstration with talking points.
  `validateGrounding` requires it to cite a reviewed deal for a lesson concept.
- **`checkpoints`** — the concepts' own knowledge-check questions, framed as
  "ask the learner and have them explain the reasoning".

Rejected: forking three hand-written lesson templates per level. One skeleton
with level-tuned weights and phrasing is a "template the generator fills"
without three code paths to keep bridge-correct.

The instructor lesson builder renders an editable "Lesson plan" panel above the
concept sections. `LessonDocument` gains `agenda`, `demonstration?`,
`checkpoints`; the PATCH schema and learner-facing projection carry them
through.

### 2. The first-session foundations are checked by doing

Four concepts (`tricks-following`, `partnership-objective`, `auction-contract`,
`finesse`) gain an optional `interaction`:

- `pick_card` — click the card that wins the trick / the card to play from A‑Q
- `pick_seat` — click your partner's seat
- `pick_target` — click the trick target of a contract

**It grades exactly like the multiple-choice check** — an ordered option list
and a `correctIndex` — so the answer route, the `selectedIndex` payload,
persistence and progress projection are all unchanged. The public concept
strips the interaction's answer key just as it strips `knowledgeCheck`'s
`correctIndex`; the option-bounds check uses the interaction's own count.
Concepts without an interaction keep the text check.

Deferred: converting the remaining concepts (they keep the multiple-choice
check), and richer interactions (drag, multi-step) — the practice deals and the
Decision Lab already carry the deep "do it" work.

### 3. The animation player draws the table

`AnimationPlayer`'s scene renderer now draws `cards` / `auction` / `table`
scenes instead of listing their `items` strings: real `/cards/*.svg` faces
revealed one at a time, a four-column N/E/S/W auction grid filling beat by
beat, the compass with labelled notes. A tolerant parser handles the mixed
suit-first / rank-first card strings the generator already emits; a string that
isn't a card renders as a chip.

**No content or schema change.** `AnimationScene.items` stays `string[]`; the
authoring flow, the `visualScene()` generator and every test are untouched —
this is a pure presentation upgrade. `title` / `explain` / `prompt` scenes are
unchanged. Provider-backed video rendering remains deferred (technical-spec.md
already defers it "until demand"); this makes the studio's own output honest in
the meantime.

## Consequences

**Better.** A generated draft now reads as a lesson an instructor could run;
a beginner's first checks are click-a-card, not read-and-choose; "attach an
animation" produces a card table stepping through the idea.

**Worse.** `LessonDocument` has three more fields to validate and render;
`FoundationInteraction` is a third check shape the foundations page must
handle; the animation card parser has to tolerate inconsistent input.

**Unchanged.** No schema migration. No email/payments/video work. Every
existing test passed without modification except the ones extended to assert
the new behaviour. 440 tests; typecheck / lint / build green.

## Not covered — deferred

- **Interactions for the other 14 foundation concepts.** They keep the
  multiple-choice check; add interactions as pilot use shows which concepts
  need them.
- **Instructor authoring of lesson templates.** The single skeleton is
  code-level; a form for instructors to shape their own arc is future work.
- **Provider-backed animation video.** Still deferred to demand; the studio now
  renders its scene script faithfully rather than as text.
