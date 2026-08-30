# BridgeGuru MVP Release Audit

**Status:** Living release record
**Updated:** 2026-08-23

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

## Open release risks

1. Human Bridge correctness review is not replaceable by automated tests. This
   now explicitly includes the **25-entry card-play weakness taxonomy**
   (`mistakeThemes.ts`, expanded from 8) and its auto-detection rules, plus the
   **deal-generation skeleton library** (`dealGen.ts`) — all pilot content
   pending sign-off by two trusted instructors before launch.
2. The pre-existing image-optimization/test-helper lint warnings (now 8, one
   unused-import warning removed) are warnings, not errors; they should be
   removed in an operational-hardening slice.
3. Browser coverage now protects the post-session handoff, but the longer placement-to-instructor-review journey and targeted visual regression remain outstanding.
4. Backup restore and rollback need a real production-environment rehearsal.
