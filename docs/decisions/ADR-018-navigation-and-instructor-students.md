# ADR-018: Navigation grouped by the learning loop; one instructor "Students" screen; the puzzle maker as an assignable action

**Status:** Accepted
**Date:** 2026-08-31
**Builds on:** ADR-010 (creator toolkit / class dashboard), ADR-014 (discoverability audit)
**Deciders:** Prakhar Bansal (founder)

## Context

The discoverability audit in ADR-014 flagged that the learner left rail had
grown to ~20 flat items and "would benefit from grouping later". It also had two
features at two zoom levels — the instructor **Teaching cockpit**
(`/instructor-cockpit`) and **Class** (`/class`) — where Class already linked
into the cockpit, so a learner-facing person navigating the product met the same
roster twice. Several rail labels were unclear ("Rush", "Counting"). And the
puzzle maker was reachable only as a standalone `/puzzles` page with no way for
an instructor to hand a puzzle to a specific student, or for a learner to build
one for their own practice.

## Decision

### 1. The rail is grouped by the learning loop

`NavDef` changed from `{ items: [href,label][] }` to
`{ label, sections: NavSection[] }` where `NavSection = { label?, items }`.
`AppShell` renders each section as a `.rail-group` with an optional `.lab`
heading. The learner rail:

| Section | Items |
|---|---|
| *(top)* | Today · Home |
| Learn | Foundations · Daily review · Find my level |
| Practise | Deal of the day · Bidding · Defence · Counting drill · Speed drill · Analyse a deal |
| With a coach | My lessons · Find an instructor |
| Partnership | My partnership · Find a partner |
| Progress | My progress · Weak spots |
| *(bottom)* | Messages |

The guardian/child rail mirrors it minus find-a-partner, analyse and messages.
Labels were reviewed for clarity — **"Rush" → "Speed drill"**, **"Counting" →
"Counting drill"**, **"Cockpit" / "Class" → "Students"**, and similar. `/puzzles`
and `/class` are no longer in the rail (see §2, §3).

### 2. Instructor "Students" — cockpit and Class merged

`Teaching cockpit` and `Class` were one feature at two zoom levels.
`/class` now `redirect()`s to `/instructor-cockpit`; `classDashboard.ts`, its
route and its API-client types were deleted. `getInstructorCockpit` absorbed the
class-dashboard query: `CockpitStudent` gained `principlesStarted` /
`principlesKnown` / `reviewsDue` / `rushBest` / `lastActive`, `CockpitRoster`
gained `totalPrinciples`, and the roster sorts by reviews-due then least-recently
active. The screen is now titled **"Students"** ("Your students, at a glance"),
links back to Overview, shows an `ago()` last-active stamp, and takes a
`?student=<id>` deep link.

### 3. The puzzle maker is a cross-role, assignable action

The puzzle maker is available to **both** instructors and learners — an
experienced learner can build a puzzle for their own practice without going
through an instructor; an instructor can additionally **assign** one to an active
student.

- **Schema** (migration `20260831010000_puzzle_assignment`): `Puzzle` gains
  `assignedToId` (FK → `users`, `onDelete: SetNull`) and `assigneeSolvedAt`,
  with `@@index([assignedToId, createdAt])`. `User` gains
  `assignedPuzzles Puzzle[]`.
- **Service** (`puzzleService.ts`): `createPuzzle(userId, input, { isInstructor })`
  — `assignToLearnerId` is instructor-only and validated by `validateAssignee`
  (403 "You can only assign a puzzle to one of your active students" unless there
  is an active booking). `listMyPuzzles` returns `{ puzzles, assigned }`.
  `solvePuzzle` stamps `assigneeSolvedAt` the first time the assignee solves it.
- **Surfaces:** `/analyse` grows a **Make a puzzle** panel (auto-picks the first
  non-optimal decision, lets an instructor pick the assignee); the learner sees
  assigned puzzles on `/my-lessons` and `/puzzles`; the instructor sees
  "Puzzles you've assigned" in the student detail.

## Rejected alternatives

- **Keep the flat rail, just reorder it.** Grouping by the loop
  (learn → practise → coach → partner → progress) is the mental model the whole
  product is built on; the rail should teach it.
- **Keep Class and the cockpit as separate pages.** They query the same roster
  and one already linked to the other. One screen with a roster and a per-student
  drill-down is strictly simpler.
- **Puzzle maker stays instructor-only.** A learner who can analyse their own
  hands can reasonably build a drill from one; gating that behind "ask your
  instructor" adds friction for no safety benefit. Assignment (which touches
  another user's row) stays instructor-only and booking-gated.

## Consequences

**Better.** The rail reads as the learning loop. Instructors have one roster
screen. A puzzle can travel from "I spotted this mistake in `/analyse`" to "it's
on my student's `/my-lessons`" in one flow, and a self-directed learner can make
their own.

**Worse.** One new migration and two new `Puzzle` columns. `getInstructorCockpit`
does more work per call (absorbed the class query). `createPuzzle`'s signature
gained an `opts` argument.

**Unchanged.** Booking / payments / scheduling tables untouched. The puzzle
solve flow for an unauthenticated public link is unchanged (assignment tracking
only applies when a signed-in assignee solves).

## Not covered — deferred

- **"Share as a puzzle" from every deal surface** (roadmap item 12) — still only
  `/analyse` and the standalone maker.
- **Named classes / cohorts** — the roster is still "everyone you have an active
  booking with"; no `LearningGroup` model (deferred since the technical spec).
- **A puzzle catalogue** — a learner's puzzles are a flat list, not organised or
  searchable.
