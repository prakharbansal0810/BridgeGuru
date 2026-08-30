# ADR-015: Video call length hardening, and instructor class notes

**Status:** Accepted
**Date:** 2026-08-31
**Builds on:** ADR-004 (video provider seam), ADR-014
**Deciders:** Prakhar Bansal (founder)

## Context

Two asks after ADR-014:

1. **The class video call is capped at ~5 minutes and then disconnects.**
   Confirm the cause and harden it.
2. **Learners have no durable record of what happened on a call.** Give the
   instructor a way to write meeting notes — points discussed, learnings,
   action items — per class, readable by the learners in it, as part of the
   class schedule.

## Decision

### 1. Video call length

**Cause confirmed:** the drop is `meet.jit.si`'s server-side anti-abuse
policy for iframe embeds ("for demo purposes only, disconnects after 5
minutes"). It is not our timeout, our token, or our config — **no
client-side change removes it** while the embed points at the public demo
server. The real fixes are provider choices, both uncapped:

- a JWT-authed **JaaS** (8x8.vc) tenant — already the configured path
  (`VIDEO_JAAS_*`), or
- a **self-hosted Jitsi** instance (free to run).

So the hardening is: make the self-hosted path a one-variable switch,
make the degraded state obvious, and recover from a drop in one click.

- **`VIDEO_JITSI_DOMAIN`** — new env. When set (and not `meet.jit.si`),
  the embed loads `external_api.js` and the room from that domain instead
  of the public demo. `jaasProvider.fallbackDomain()` strips the scheme /
  trailing slash and decides the mode.
- **`mode` on `VideoAccess` / `JoinAccess`** — `"jaas" | "self_hosted" |
  "public_demo"`. Threaded from the provider through `resolveJoinAccess`
  to the client type.
- **`/join-class` page rewrite.** It now constructs the call through
  `JitsiMeetExternalAPI` (rather than a bare `<iframe src>`), listens for
  `readyToClose` / `videoConferenceLeft`, and `dispose()`s on unmount. On
  a drop it renders a **Rejoin** button (re-mints access, new call
  instance) and a "Leave for good" link. On `mode === "public_demo"` it
  shows an up-front note that the demo server ends calls after ~5 minutes.
- **Docs.** `.env.local.example` and `docs/deploy/DEPLOY.md` now lay out
  the three provider options and state plainly that `public_demo` is
  demo-only — a class is unusable past 5 minutes, so a pilot needs JaaS
  or a self-hosted domain.

Rejected: a client-side auto-reconnect loop with no user action. It would
paper over the 5-minute cap, hide from the operator that the deployment
is misconfigured for a real class, and fight the demo server's rate
limiting. The explicit Rejoin + the warning make the constraint visible.

Rejected: standing up a bundled Jitsi as part of this repo. Out of scope
for a pilot; the env switch is enough to point at one when it exists.

### 2. Instructor class notes

A new **`ClassNote`** model, one row per **computed class occurrence**,
keyed `(instructorId, slotIndex, occurrenceDate)` — **not** by `bookingId`
like `Attendance` / `SessionFeedback`. A group class has several bookings
sharing one occurrence and the notes are shared across them, so the key is
the occurrence, not the seat.

Fields: `summary`, `discussionPoints` and `learnings` (newline-separated
text, parsed to string lists on read), `actionItems` (`[{ text }]`, JSON,
capped at 50), `published` (bool). Migration `20260830320000_class_notes`.

- **Access control — shared with video join.** The occurrence participant
  check that lived inside `resolveJoinAccess` is extracted to
  **`lib/server/booking/occurrenceParticipant.ts`**:
  `resolveOccurrenceParticipant(callerId, instructorId, slotIndex, date)`
  loads the instructor profile (404 if gone), validates the slot (404),
  finds the **active** bookings whose `occurrencesForBooking(...)` lands on
  that exact `(slotIndex, date)` (404 if none), then 403s a caller who is
  neither the instructor nor a learner with a booking there. Same
  404-before-403 discipline. `roomAccess.resolveJoinAccess` now calls it.
- **Server module** `lib/server/learning/classNotes.ts`:
  `getClassNote` (instructor sees a blank editable template; a learner
  sees content only once `published`), `saveClassNote` (instructor only —
  403 otherwise — trims / clamps / parses / upserts), `listInstructorClassNotes`,
  `listLearnerClassNotes` (published notes for occurrences the learner's
  bookings cover).
- **Routes:**
  `GET|PUT /api/instructors/:userId/occurrences/:slotIndex/:date/notes`
  (PUT 403s unless `session.user.id === userId`),
  `GET /api/instructors/me/class-notes`,
  `GET /api/learners/me/class-notes`. `classNotesLimiter` — 240/hr/user.
- **`/class-notes` page.** Instructor: summary field + three
  one-per-line textareas (discussion / learnings / actions), **Save
  draft** and **Save & publish to learners**. Learner: read-only view —
  summary, points discussed, key takeaways, action items (checkbox
  glyph), "Updated …" timestamp. Linked from the instructor dashboard
  (occurrence is `today` or past) and the learner dashboard (session is
  `today` or `completed`).

Rejected: keying notes by `bookingId`. It would force N copies for a
group class and a "which one is canonical" merge on read.

Rejected: free Markdown / rich text. Newline-separated lists keep the
model, the parse, and the learner render trivial and predictable, and
match how the rest of the app authors list-ish content.

## Consequences

**Better.** A misconfigured video deployment now announces itself on the
join page instead of silently dropping classes, and a self-hosted Jitsi
is a single env var away. Every class can leave a durable, learner-
readable record, reusing the exact participant boundary the video join
already trusts.

**Worse.** One more table (`class_notes`) and one more rate-limit bucket.
`roomAccess.ts` now depends on `booking/occurrenceParticipant.ts` (the
video module reaching into `booking/` — but only for the already-shared
occurrence maths, not another module's tables).

**Unchanged.** Everything through ADR-014. Provider defaults: no
`VIDEO_*` set still falls back to `meet.jit.si` (now labelled
`public_demo`). `npm run typecheck` / `typecheck:test` / `lint` /
`build` clean; full suite **581 Vitest tests / 73 files** (ADR-014 was
574 — +5 `classNotes.test.ts`, +2 video/provider assertions merged into
existing files).

## Not covered — deferred

- **Bundled/hosted Jitsi.** Only the env switch is provided; standing one
  up is a deployment task.
- **Global CSP.** Still deferred (known gap 6) —
  the join page loads an external Jitsi script, now from a configurable
  domain, which a scoped CSP must allow.
- **Class-notes review workflow / templates.** Notes are free-form and
  not part of `/admin/content-review`; they are instructor-authored
  per-class artefacts, not launch corpus.
- **Notifying learners when a note is published.** No email/push on
  publish — the learner sees it on next dashboard load. Ties into the
  ADR-012 reminder-send path if wanted later.
- **Teams** — still ADR-013 §4's plan.
