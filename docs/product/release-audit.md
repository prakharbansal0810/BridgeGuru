# BridgeGuru MVP Release Audit

**Status:** Living release record
**Updated:** 2026-09-01

## Release discipline

Every MVP change must include evidence proportional to its risk:

- pure policy or rules behavior receives unit coverage;
- authenticated workflows and privacy boundaries receive database-backed route integration coverage;
- schema changes include a forward Prisma migration applied to test and development before release;
- every release runs application and test TypeScript checks, lint, the full test suite and a production build;
- learner public projections are checked explicitly for hidden-card, private-annotation and private-instructor-note leakage;
- a push to `main` must complete both `BridgeGuru CI` and `release-and-publish` before it is called released;
- the release workflow publishes immutable version and SHA tags plus `latest` to GHCR; the external Argo CD runtime remains the source of truth for rollout health.

## 2026-08-23 learning-loop release batch

### Included implementation

| Commit | Capability |
|---|---|
| `6a20fb9` | Reviewed bidding practice and instructor-owned concept annotations |
| `276a46f` | Bidding stage in learner placement |
| `3aa3d91` | Version-pinned lesson assignment and learner progress |
| `9064afc` | Instructor-owned animated snippet studio |
| `8207715` | Explainable learner learning paths |
| `b7b11d1` | Instructor-assigned card-play practice |
| `c03062b` | Expanded reviewed practice and guided defence |
| `e44bcd9` | Assigned bidding-to-card-play complete-hand journey |
| `512a10b` | Instructor evidence review with private and learner-visible fields |
| release commit containing this record | Instructor-aware progress v2 and founder learning-loop metrics |
| `76d4285` | Occurrence-owned post-session feedback, instructor visibility and aggregate renewal metrics |
| release commit containing this record | Desktop/mobile authenticated feedback-handoff E2E coverage and CI report retention |

### Security and privacy assertions

- Practice and review routes enforce learner/instructor role and record ownership.
- Review cannot be published until the learner completes the deal.
- Instructor `privateNote` is returned only by the owning instructor endpoint.
- Learner practice and lesson responses are integration-tested to ensure the private note is absent.
- Hidden defender cards remain excluded until the relevant deal/replay state permits them.
- Shared foundational content is immutable; instructor annotations, animation drafts and revisions are scoped to their author.
- Post-session feedback can be written only by the learner who owns the booking, only for a genuine eligible occurrence, and remains editable as one record per occurrence.
- The booked instructor receives that learner's structured answers and optional note; founder analytics exposes aggregate counts/rates only and never returns the learner note.

### Database changes

- Migrations through `20260823180000_session_feedback` are forward-only and applied successfully to local development and isolated test databases.
- Instructor reviews cascade with their immutable practice assignment and are unique per assignment.
- Session feedback cascades with its booking, is unique per booking/slot/date occurrence and has a database-enforced 1–5 rating constraint.

### Automated evidence

- `512a10b` baseline: 348 tests across 45 files passed; application type-check and production build passed; lint reported zero errors and six existing warnings.
- `5c20e27` / `v0.0.17`: application and test type-checks passed; 352 tests across 46 files passed; production build passed; lint reported zero errors and the same six existing warnings. Both GitHub workflows completed successfully and published the release image.
- `76d4285` / `v0.0.18`: application and test type-checks passed; 358 tests across 48 files passed; production build passed; lint reported zero errors and the same six existing warnings. Both GitHub workflows completed successfully and published the release image. Coverage includes feedback eligibility policy, authenticated create/edit behavior, occurrence validation, ownership/role boundaries, learner/instructor projections and aggregate founder metrics.
- Current release candidate: application and test type-checks passed; 358 tests across 48 Vitest files passed; the production build passed; lint reported zero errors and the same six existing warnings. The two-project Playwright suite also passes the authenticated feedback handoff in desktop Chromium and a 390×844 touch/mobile viewport, including learner/instructor visibility and horizontal-overflow assertions. The harness uses only `bridgeguru_test`, applies forward migrations, seeds synthetic `.invalid` identities and adds no test-only application endpoint. Dependency audit reports zero vulnerabilities.
- Final full-suite totals and external workflow results are authoritative in the CI runs attached to the release commit.

### Deployment evidence model

The repository owns build and image publication, but not the external homelab Argo CD application. A successful `release-and-publish` run proves that the versioned production image exists in GHCR; it does not by itself prove that Argo CD reconciled or that the public application passed a smoke check. Production is reported as deployed only when an external rollout/health signal is available and verified.

## 2026-08-23 bidding-coverage and CI-gate slice

Follow-up to an independent codebase and Bridge-domain review. Scope: broaden the reviewed bidding item bank and close two CI gaps the review found — no new curriculum system, no placement-calibration change, no architecture change.

### Included implementation

- Reviewed bidding item bank broadened from 12 to 20 items: Stayman inquiry and response, Jacoby transfer initiation and completion (extending the already-taught 1NT opening), and the first competitive-auction items — simple overcall, takeout-double shape, responding to partner's takeout double, and raising partner's overcall. These exercise double/redouble legality the auction engine already enforced but no prior item had used.
- `AuctionState.vulnerability` documented in `auction.ts` as intentionally unused pending a future scoring feature, rather than left as an unexplained field.
- CI (`ci.yml`) now runs `npm audit --audit-level=high` after dependency install and `npx prisma validate` after Prisma client generation, on every push and pull request.

### Automated evidence

- New `tests/biddingItems.test.ts` runs the real auction-legality engine (`currentBidder`, `isLegalCall`) against every item in the bank, including all 8 new ones, plus a 13-card/no-duplicate-rank well-formedness check on every authored hand.
- `tests/biddingPractice.test.ts`'s hardcoded item-count assertion updated from 12 to 20.
- Full suite: 399 tests across 49 Vitest files passed; application and test type-checks passed; lint reported zero errors and the same six pre-existing warnings; production build passed.
- `npm audit --audit-level=high` and `npx prisma validate` both verified clean against the repository before being added as CI gates.
- Live-verified against a running local instance (not just automated tests): logged in as the seeded demo learner and called the real `/api/bidding-practice` endpoint — confirmed all 20 items serve with no answer key exposed, and graded three new items (overcall, takeout double, Stayman) live, each returning `"preferred"`.

### Confirmed release

- `bc9c376` / `v0.0.20`: both `BridgeGuru CI` (including the two new `npm audit` and `prisma validate` steps, confirmed running against the real CI Postgres service rather than only verified locally) and `release-and-publish` completed successfully. `v0.0.20` resolves exactly to `bc9c376`. As with every prior release, this confirms the versioned image was published to GHCR — it does not by itself confirm the external Argo CD environment has rolled it out or that the live application is serving this code.

## 2026-09-01 — differentiated-learning-loop release (ADR-005…019)

Everything from ADR-005 through ADR-019 — 15 ADRs, the whole
differentiated-learning-loop programme — merged from `feat/p0-differentiation`
into `main` and released.

### Included implementation

The connected loop plus: Decision Lab "Rewind & Retry", the improvement engine
(25-entry weakness taxonomy + constrained deal-generation), the solo defence
trainer and nine-rung ladder, the curriculum spine + spaced repetition, rush
modes, the creator/classroom toolkit, partnerships as a first-class object with
async + live SSE co-op play (declarer and defence), the daily-loop hub + weekly
ladder, the in-process job scheduler, foundation depth (snippets + quizzes),
video call-length hardening + instructor class notes, the card palette +
synthetic-deal builder, one shared perspective-aware `DealTable` across every
deal-play screen with "Walk through this deal" everywhere, the loop-grouped
navigation + merged instructor "Students" screen + assignable puzzle maker, and
the 25-concept dependency-ordered beginner Foundations arc with first-answer-only
bidding practice. Front-door copy repositioned to diagnosis → targeted practice →
measurable improvement.

### Automated evidence

- PR [#3](https://github.com/prakharbansal0810/BridgeGuru/pull/3): `BridgeGuru
  CI` passed against the full 110-commit diff before merge.
- Branch head and post-merge `main`: **595 Vitest tests / 74 files** pass;
  application and test type-checks pass; lint reports 0 errors and ~10
  pre-existing warnings; production build passes. `npm audit --audit-level=high`
  and `npx prisma validate` clean. 42 forward-only Prisma migrations applied to
  test and dev.

### Confirmed release

- `820fd48` / **`v0.0.24`**: the merge commit for PR #3. Both `BridgeGuru CI` and
  `release-and-publish` completed successfully; `release` cut the tag and
  `build-and-push` published the versioned + `latest` GHCR image. `v0.0.24`
  resolves exactly to `820fd48`. As with every prior release this confirms the
  image exists in GHCR — it does **not** by itself confirm the external Argo CD
  environment has rolled it out or that the live application serves this code; a
  deployed-environment smoke check is still required.

## Open release risks

1. Human Bridge correctness review is not replaceable by automated tests. The
   pending set is now: the **25 reviewed foundation concepts** and **25 depth
   sets** (the six newest — `trumps`, `dummy-and-play`, `hand-strength`,
   `bidding-as-language`, `first-bids`, `full-deal-walkthrough` — and the
   widened `systems-conventions`, all new & unreviewed, [ADR-019]), the
   **25-entry card-play weakness taxonomy** (`mistakeThemes.ts`) and its
   auto-detection rules, the **deal-generation skeleton library** (`dealGen.ts`),
   the **20 bidding items**, the **24 curriculum principles**, the **defence
   corpus**, and the **16 system-card questions** — all tracked at
   `/admin/content-review`, still pending sign-off by two trusted instructors.
   `v0.0.24` ships to the closed pilot with this review outstanding; it must
   complete before the pilot opens wider.
2. Lint reports **0 errors and ~10 warnings** (image-optimization on card-face
   `<img>`s, one unused test-helper var). Warnings, not errors; clear them in an
   operational-hardening slice.
3. Browser coverage still only protects the post-session handoff. The longer
   placement → lesson assignment → decision practice → instructor review journey,
   and targeted mobile visual regression for the rotated `DealTable` layouts
   ([ADR-017]), remain outstanding.
4. Backup restore and production rollback need a real deployed-environment
   rehearsal — never run against the homelab Argo CD target.
5. No real email/SMS provider on the deployment (`SENDGRID_API_KEY`); the pilot
   works around it with admin-vouched verification ([ADR-004]).
6. No global CSP — deferred because `/join-class` loads an external Jitsi
   script; a scoped CSP is an unstarted task.
7. The registration fee is written as a `Payment` row and the UI says "active"
   but nothing gates on it; only *booking* payments are a real barrier
   ([ADR-004]).

[ADR-004]: ../decisions/ADR-004-pilot-mode.md
[ADR-017]: ../decisions/ADR-017-one-shared-bridge-table.md
[ADR-019]: ../decisions/ADR-019-foundations-beginner-arc-and-practice-grading.md
