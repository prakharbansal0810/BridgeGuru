# ADR-009: Partnerships as a first-class object (system card, v1)

**Status:** Accepted
**Date:** 2026-08-30
**Builds on:** ADR-008 (the Tier-1 moat slice); `docs/strategy/roadmap.md` §3 item 7,
`docs/strategy/bridge-moat.md` (the **[Graph]** lock-in)
**Deciders:** Prakhar Bansal (founder)

## Context

The roadmap's central bet is that the moat is the **relationship graph**, and
that the graph is four relationship types, not one: instructor ↔ student, the
two-player **partnership**, the **team** (2+ pairs), and the club / study group.
The switching cost compounds with each — you do not leave a platform where your
partner, your team and years of shared agreements live.

Everything shipped through ADR-008 is single-player. Item 7 is the first
multi-player primitive. The founder's steer: build it **pair-first but
team-aware from the start** — a `Team` model should later group `Partnership`s
without a reshape.

This ADR records the first slice: a partnership as a persistent object with a
shared, versioned **system card** — the set of agreements a real partnership has
to have made — that the app quizzes both partners on separately and then flags
where they think they agree but do not.

## Decision

### 1. One `Partnership` row, pair-first

`Partnership { id, status, inviterId, partnerId, systemCard Json, cardRevision,
cardUpdatedById, timestamps }`, `status` ∈ `pending | active | declined |
ended` (migration `20260830240000_partnerships`). Two `User` relations
(`PartnershipInviter` / `PartnershipPartner`); indexes on `[inviterId, status]`
and `[partnerId, status]`. A learner has **at most one** partnership in
`pending` or `active` at a time — enforced in the service, not the schema, so
the historical `ended` / `declined` rows accumulate as-is.

Team-aware: nothing here blocks a later `Team` model owning a set of
`Partnership`s; the card lives on the partnership, so a team view is an
aggregate, not a migration.

### 2. The system card is a fixed catalogue + a per-pair JSON blob

`lib/server/partnership/systemCard.ts` holds `SYSTEM_CARD` — 16 authored
`Agreement { key, topic, question, options[] }` rows covering the agreements a
club pair actually needs: 1NT range, major/minor length, 2♣, weak twos,
Stayman / transfers, 1NT-forcing, jump shifts, Drury, negative doubles,
Blackwood flavour, attitude / count carding, and opening-lead style.

The per-pair answers are a plain JSON object on the row — `{ [key]: {
inviterChoice?, partnerChoice?, agreedChoice? } }` — not a table. Each partner
records **their own** answer; either can also pin the **agreed** answer. The
read model (`cardView`) resolves, per row and per viewer, `mine` / `theirs` /
`agreed` and a state:

- `incomplete` — one or both partners have not answered
- `split` — both answered, answers differ ← the point of the feature
- `agreed` — both answered, answers match

`cardRevision` increments on every write (with `cardUpdatedById`), so a later
"your partner changed X" notification and an activity log are a read over
existing data.

Rejected: a normalised `PartnershipAgreement` table. 16 rows × 2 partners is a
JSON blob; a table buys nothing until agreements are individually
permissioned or versioned with history, neither of which v1 needs.

Rejected: free-text agreements in v1. Fixed options are what make "you think
you agree but don't" computable. Custom rows are a later addition.

### 3. Lifecycle

`invitePartner(userId, identifier)` resolves the target by **email or
username** (child accounts have no email), rejects self-invite, a target who is
already partnered, and an inviter who already has a partnership.
`respondToInvite` accepts (→ `active`) or declines (→ `declined`).
`endPartnership` (either side, → `ended`) archives the card rather than
deleting it. `setAgreement` writes one partner's choice or the agreed choice
for one key. `partnershipLimiter` — 100/hr per user across all of it.

Routes: `GET /api/partnership`, `POST /api/partnership/invite`,
`POST /api/partnership/:id/respond`, `POST /api/partnership/:id/end`,
`POST /api/partnership/agreements`. The `/partnership` page ("My partnership",
learner + child nav) is invite form → pending (sent / received) → the active
card with the three-column `You / partner / Agreed` grid, an amber row for
every `split`, and a summary count.

## Consequences

**Better.** The first two-player object exists. A pair can capture their
agreements once, on their own time, and the app surfaces the real disagreements
— the ones that cost a board because each player "knew" the answer. The data
model is ready for teams.

**Worse.** A new table and migration; a new surface to keep bridge-correct (the
16 questions and their option sets are content, and should go through the same
review as the rest of the corpus before they are trusted); one more
"one active X at a time" invariant enforced in a service rather than the DB.

**Unchanged.** Everything through ADR-008. 529 Vitest tests (up from 522);
typecheck / typecheck:test / lint / production build clean. Browser-verified
end to end with two demo learners (invite → accept → answer → split → agree →
end).

## Not covered — deferred

- **Async full-deal partnership practice** with the bot filling the empty seats
  — the other half of roadmap item 7.
- **Teams** — the named 2+-pair group with a shared space (shared deals,
  results, review, a team weakness view). The `Partnership` model is shaped for
  it; the `Team` model, membership, and the shared surfaces are unbuilt.
- **Custom / free-text agreements** and per-agreement notes beyond the fixed 16.
- **Change notifications and an activity log** — `cardRevision` /
  `cardUpdatedById` are recorded but nothing reads them yet.
- **Content review of the 16 agreements** — they ship unreviewed; add them to
  the `/admin/content-review` catalogue.
- **Partnership ↔ booking / messaging links** — a partnership is standalone for
  now; it does not yet imply a shared lesson, a thread, or a find-a-partner
  match.

## Follow-on recorded here — guest mode for the daily deal (2026-08-30)

Separately on the same branch, the roadmap §4 follow-on to NOW item 5 shipped:
a logged-out visitor can play the day's deal statelessly (the client holds the
play log; the server replays and validates each move, `dailyGuestLimiter` by
IP), sees the same par / share card, and is prompted to sign in to save a
streak and a percentile. `GET /api/daily/public`, `POST /api/daily/public/play`;
no DB rows for a guest. Two more `finesse_direction` deal skeletons
(spades, and relaxed clubs / diamonds) were added to widen the guided
one-decision drill.
