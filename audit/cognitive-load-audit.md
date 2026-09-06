# BridgeGuru cognitive-load audit

**Date:** 5 September 2026
**Scope:** Core learner, instructor and admin screens. Payment and payout flows are excluded from prioritisation because the product is currently an internal pilot.
**Change boundary:** This is a recommendation report. No screens listed below were changed as part of this audit.

## What “too much cognitive load” means here

A screen is overloaded when the user must read, compare or interpret too much before knowing what to do next. BridgeGuru's main pattern is not simply “too many words.” Several pages show useful teaching evidence, internal metadata and multiple actions at the same time. That makes the next action hard to find, especially for a young learner.

The clearest existing reference is the **Counting drill**: one question, one choice, immediate feedback and one short explanation. Other learner interactions should use the same rhythm.

## Recommended order

### 1. Fix clarity inside the core learning loop

These changes affect the path the pilot is meant to prove: diagnose → teach → practise → review.

| Screen | What the user experiences | Why it matters | Proposed change |
|---|---|---|---|
| Learner dashboard | Historic classes repeat the full post-session feedback form | The primary recommendation competes with old administrative tasks | Show one pending feedback request; render older classes as one-line timeline entries |
| Placement result | Level, four detailed decisions, source references, recommendations, replay and history appear together | A learner finishes a demanding deal and then meets another demanding page | Lead with level, one strength and two next steps; move detailed decisions into expandable rows |
| My lessons | The whole lesson document and several long concept explanations appear before practice | The assigned action is buried below reading | Start with a short lesson summary and three review cards; keep source detail behind **Show evidence** |
| Progress | About 25 concept rows appear with taxonomy and policy identifiers | Internal labels look like learner tasks and make improvement hard to see | Show **Improved**, **Needs work**, and **Next** first; hide untouched concepts and internal IDs by default |
| Instructor Students | The page describes assigning work from a weakness, but the weakness cards have no action | This breaks the most important instructor workflow | Add **Assign hand**, **Add note**, and **Discuss next class** to each actionable weakness |
| Learner context | Every concept and raw taxonomy token is shown at once | Instructors must scan the database model to find the teaching priority | Show placement, recent evidence and the top three priorities; put the full concept record in an expandable section |
| Lesson builder | Objective, agenda, every lesson field, sources, practice and assignment are one long form | Planning becomes editing a large document instead of making a few teaching decisions | Use five steps: objective → concepts → plan → practice → assign |

### 2. Reduce explanation before interaction

These pages work, but they explain the activity before letting the learner experience it.

| Screen | What the user experiences | Proposed change |
|---|---|---|
| Foundations | A 25-module list sits beside a long lesson containing explanation, instructor language, worked example and quiz | Put the module list in a drawer; split each module into short explain → try → feedback screens |
| Placement play | System explanation and a full bidding box dominate the decision | Use a one-line system chip and show relevant/legal calls first; keep the full box available on request |
| Bidding practice | Version labels and a large bidding box compete with the useful feedback | Remove learner-facing version labels; use a compact bidding box and reveal alternative calls after the answer |
| Defence catalogue | Four scenario cards reveal much of the explanation before play | Use a one-sentence scenario teaser and an opening-position preview; reveal the lesson after the attempt |
| Today | The three tasks are clear, but mechanics and the points formula receive similar weight | Make **Continue** the dominant action and move the formula under **How points work** |
| Speed drill | Two similar sections each provide a Start button | Ask **Declare or defend?**, then show one Start button |

### 3. Clean up expert and operational screens

These are valuable improvements after the learner/instructor loop is clear.

| Screen | What the user experiences | Proposed change |
|---|---|---|
| Animation studio | All five scene editors appear below the player | Use a scene timeline and edit only the selected scene beside the preview |
| Admin content review | The queue is a long flat sequence with repeated controls and roughly 11,800 characters in the page body | Add filters, grouped batches, progress counts and a focused **Next pending item** mode |
| Instructor/host registration | Schedule, holidays, accomplishments, rates and evidence require attention in one pass | Use a saved step-by-step flow with a public-profile preview before submission |

## Clarity defects that should be fixed with the first group

These are not only copy-density issues; they can make the user misunderstand the outcome.

1. **Defence result ownership:** “12 declarer tricks” should read **“Declarer made 12 — your side took 1”**, followed by a direct verdict on the learner's decision.
2. **Lesson objective mismatch:** a declarer-planning objective generated an opening-lead lesson. Show selected concepts before generation and require the main teaching arc to match the stated objective.
3. **Recoverable errors look fatal:** empty analysis and self-invite validation use “Couldn't load this page” and development-server advice. Keep these errors next to the field and state the correction in one line.
4. **Internal vocabulary leaks into the product:** version IDs, policy IDs and taxonomy tokens should stay available for audit/debug views, not in the default learner or instructor interface.

## Proposed first change set for alignment

I recommend one contained pass across five surfaces:

1. Learner dashboard: one pending feedback card and a compact class history.
2. Placement result: concise result summary with expandable decision evidence.
3. My lessons: summary and next action first; lesson detail collapsed.
4. Progress: three coached groups and no internal identifiers in the default view.
5. Instructor Students: make each observed weakness actionable.

This set improves the complete learning loop without changing the underlying bridge logic, evidence model or payment flow. The lesson-objective mismatch should be handled alongside it because clearer presentation cannot compensate for an incorrectly focused lesson.

## Changes completed before this report

- The public landing page was reduced to one clear promise, two learner actions, one instructor link, a concrete outcome example and three short steps.
- Successful sign-in, bookmarked `/auth`, and signed-in visits to `/` now route to the correct workspace. Signed-out visitors continue to see the public landing page.
