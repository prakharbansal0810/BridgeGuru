# ADR-014: Foundation-concept depth, and an audit of the core platform

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-013; `lib/server/content/foundations.ts` (the reviewed spine)
**Deciders:** Prakhar Bansal (founder)

## Context

Three asks after ADR-013:

1. The foundations area was thin — one paragraph and a single multiple-choice
   check per concept. The founder wanted "many short snippets per category …
   real meat … each category should have adequate content to assimilate
   first, then the learner is evaluated with multiple questions."
2. Confirm the pre-existing core platform (instructor marketplace, video,
   scheduling, bookings, payments) still works end to end.
3. Confirm everything built across ADR-008..013 is actually reachable by
   users.

## Decision

### 1. Foundation-concept depth

`ReviewedConcept` gains two optional fields:

- **`snippets`** — an ordered list of `{ heading, body }` teaching passages
  (a paragraph or two each), read before the quiz. The "assimilate first"
  layer.
- **`quiz`** — a `FoundationQuestion[]` that evaluates the whole concept.
  When present, the concept **completes on clearing `FOUNDATION_QUIZ_PASS`
  (70%)**, not on the old single `knowledgeCheck` — which stays as the
  fallback for anything without a quiz, alongside the `interaction` widgets.

The authored content — 3 passages + 3–4 questions for **all 19 concepts** —
lives in its own file, **`foundationDepth.ts`**, keyed by concept `id` and
merged in `REVIEWED_CONCEPTS`. Two reasons for the separate file: the
existing concept array is a dense single-line-per-concept block that is
risky to edit in place, and the new content is **not expert-reviewed** and
needs to be visibly distinct from the reviewed concept bodies. It is
surfaced in `/admin/content-review` as a new **`foundation_depth`** kind
(19 items) for the two trusted players to walk before the pilot; the parent
`foundation` items (the reviewed explanation/example/misconception) are
unchanged.

Grading: `answerFoundationQuiz(learnerId | null, conceptVersionId,
answers[])` returns per-question `{ correct, correctIndex, explanation }`, a
score, the pass mark, and `passed`; for a logged-in learner it upserts
`FoundationProgress.completedAt` on a pass. `POST /api/foundations/quiz`.
The `/foundations` page renders the snippet sequence, then the quiz —
answer all, submit, see which you missed, pass to complete.

A data-integrity test walks all 19 concepts: every quiz question's
`correctIndex` is in range, explanations are non-trivial, and the correct
answer is not always in the same option slot within a concept (the "always
B" tell).

Rejected: authoring the depth inline in `foundations.ts`. The blast radius
on a mistake is the whole reviewed spine; a separate file keeps the
unreviewed content quarantined.

Rejected: framework-only, no authoring. The founder explicitly wanted real
content now, review later.

### 2. Core platform audit — result: intact

Ran the platform test suites — `booking.instructor`, `booking.host`,
`marketplace.instructor`, `marketplace.host`, `video.join`, the four
`payments*` files, `sessionFeedback`, `adminAnalytics`, `jaasProvider`,
`verificationGate`, `admin.verifyUser`, `transactionalNotify`,
`accountManagement` — **16 files, 151 tests, all green**.

Live checks against seeded data: `GET /api/instructors` and `/api/hosts`
return the directory; `/api/regions` returns fee tables; the daily
in-process payment-reaper sweep runs; `/api/learners/me/sessions` returns
*computed* class occurrences (dates, times, "upcoming") for a booked
learner and the dashboard renders them; the video-join endpoint correctly
rejects a non-existent class. Booking → occurrence → attendance →
session-feedback is additionally covered by the Playwright E2E project
(`../product/implementation-status.md`).

Conclusion: **no regressions** in marketplace, scheduling, bookings,
payments or video from any of the ADR-008..013 work — those modules touch
their own tables only, and the differentiation work added tables and routes
without altering theirs.

### 3. Discoverability audit — result: everything reachable

Cross-checked every `app/(shell)` page against `lib/nav.ts` and the
`UserMenu` (avatar dropdown):

- All ~20 feature pages are in the nav for the right role(s), including
  every ADR-008..013 addition — `/today`, `/curriculum`, `/rush`,
  `/puzzles`, `/partnership`, `/class`, `/analyse`, `/counting`, `/defence`,
  `/improve`, `/instructor-cockpit`, `/admin/content-review`.
- `/account` is linked from the avatar menu (not the rail — deliberate).
- The remaining unlisted pages are dynamic detail routes (`/practice/[id]`,
  `/partnership/practice/[id]`, `/instructor-learners/[learnerId]`,
  `/messages/[userId]`, `/learner-quiz/history/[id]`) reached from their
  parent, or auth/register entry points.

One observation, not a gap: the learner rail is now ~20 items and would
read better grouped (Learn / Practise / Play / Connect). That is a nav-
component redesign, noted for later.

## Consequences

**Better.** Each foundation concept now teaches properly and tests properly.
The audit gives a documented all-clear on the core platform and on
discoverability, so the differentiation branch can be merged and piloted
without a "did we break bookings" question hanging over it.

**Worse.** 19 more items on the content-review checklist
(`foundation_depth`); `foundations.ts` now depends on `foundationDepth.ts`
(a value import; the reverse is type-only, so no runtime cycle) and is
transitively `server-only` (it already had no client importer).

**Unchanged.** Everything through ADR-013. 574 Vitest tests (up from 570);
typecheck / typecheck:test / lint / build clean.

## Not covered — deferred

- **Expert review of `foundation_depth`** — 19 items pending in
  `/admin/content-review`.
- **Grouping the learner nav rail** — a UX pass, not a gap.
- **Teams** — still ADR-013 §4's plan.
