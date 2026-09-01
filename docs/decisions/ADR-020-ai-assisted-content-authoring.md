# ADR-020: AI-assisted content authoring for instructors — grounded polish, not free generation

**Status:** Accepted
**Date:** 2026-09-02
**Builds on:** ADR-004 (pilot mode: one config var, not per-user flags), ADR-005/014/019 (the reviewed-concept spine), ADR-016 (synthetic-deal builder for the animation studio)
**Deciders:** Prakhar Bansal (founder)

## Context

The animation studio (`/animation-studio`) and lesson builder (`/instructor-lessons`)
generate content **deterministically** from `REVIEWED_CONCEPTS` — every scene body
and lesson section is lifted verbatim from a concept two instructors signed off on.
The "teaching angle" / "objective" fields look like AI prompts but only do keyword
selection and labelling. Instructors asked to give a real brief and have an LLM
shape the wording, analogy and narrative — and for a paid tier where authorised
instructors generate richer material to augment the base spine.

Free-form LLM generation of learner-facing bridge content cuts against a core
principle: *"Every generated lesson section must cite an approved
`conceptVersionId`… Learners never get unrestricted model-generated Bridge advice."*
An LLM will confidently produce subtly wrong bridge (miscounted winners, an illegal
play in a walkthrough, a convention described backwards) with no reviewer between it
and the learner.

## Decision

### 1. Option A — grounded *polish*, not generation

A new optional step: the instructor writes a brief; the LLM is handed the current
document, the reviewed concept's canonical facts, and the brief, and returns the
document with **only prose rewritten** (`title`, `teachingAngle` / `objective`,
each scene's `heading` / `body` / `annotation`, agenda `detail`, checkpoints,
follow-ups). It may add/remove/reorder *prose-only* animation scenes (`title`,
`explain`, `prompt`) within the 3–10 / 15–120s bounds.

It may **not**: change `conceptVersionId` or `schemaVersion`; add, remove or edit
any `cards` / `table` / `auction` / `deal` scene or its `items` / `deal` /
`focusSeat`; change a lesson's section count, `conceptVersionId`s, timings,
`demonstration` or `practice`; or assert a bridge fact the concept doesn't support.

**Two guardrails.** Machine: after the call, every data-bearing scene is spliced
back from the instructor's own document by `id` (deep-equal check → `502`, draft
unchanged), then `validateAnimationDocument` / `validateGrounding` runs again on
save. Human: the polished result lands as an ordinary new revision with `status`
reset to `draft` — the instructor reviews every scene/section and hits "Mark
ready" before anything reaches a learner.

Same "optional credential, real behaviour when set, graceful failure otherwise"
shape as `bridge/llmCommentary.ts` — a plain `fetch` to the Anthropic REST API
(`claude-haiku-4-5`), `503` when `ANTHROPIC_API_KEY` is unset.

### 2. Access is admin-granted per instructor

New `InstructorProfile.aiContentEnabled` (default `false`), toggled on the admin
Manage Accounts screen (`PATCH /api/admin/users/:id`). ADR-004 rejected per-user
flags *for pilot testers*; this is a deliberate paid capability, which is exactly
the case ADR-004 said "becomes the right answer". The polish routes call
`assertAiContentAccess` after `requireRole("instructor")`; a rate limiter
(`aiPolishLimiter`, 20/hour) bounds cost.

### 3. Usage is metered, not charged (yet)

New append-only `AiContentUsage` ledger — one row per successful polish or JSON
import (instructor, kind, model, token counts). No money moves during pilot mode.
The founder's intent is a paid **time-boxed grant** ("pay a fee, get LLM access
for a week"); for now the admin toggle *is* the grant, and the ledger gives a
future billing step real numbers. Deferred: the time-box + charge flow.

### 4. JSON import / export

The animation studio and lesson builder gain "Download JSON" (client blob) and
"Import JSON" — an imported document is created as a fresh draft and goes through
the same `validateAnimationDocument` / `validateGrounding` gate (it must cite a
known reviewed concept). Lets an instructor draft or share content outside the
platform and bring it back, still validated.

## Consequences

- The reviewed-concept grounding guarantee is preserved: content is still tied to
  a signed-off concept, and no un-reviewed *concept* can be introduced this way.
- "Augmenting the base spine" happens by producing richer *animations/lessons* on
  existing concepts. Genuinely new reviewed concepts remain an admin
  content-review workflow (`admin/contentReview.ts`), out of scope here.
- First file download/upload in the codebase (`lib/download.ts`).
- Cost is real per polish call — hence the tight rate limit and the metering
  ledger. A deployment without `ANTHROPIC_API_KEY` sees the tools 503 cleanly.
