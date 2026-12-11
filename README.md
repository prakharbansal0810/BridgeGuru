# BridgeGuru — *Think in Partnership*

**BridgeGuru is a learning platform for Contract Bridge.** It takes a learner from
"what is a trick?" to confident play at a real table, working alongside a human
instructor instead of replacing one.

Live pilot: **https://bridgeguru.codeshare.co.in**

---

## The problem

Bridge is a lifelong, social game, but it is hard to learn and hard to teach well.

- **Learners** usually pick it up from thick books, scattered videos or by being
  thrown into play sites built for people who already know how to play. Beginners
  rarely get told *where* they are going wrong or *what* to work on next.
- **Instructors** spend hours preparing every lesson from scratch, then teach over
  general-purpose video calls. Between sessions they have no way of seeing how
  their students are practising.
- **Existing platforms** (BBO, Funbridge and similar) are excellent places to *play*.
  None of them are built for a learner and an instructor to *improve together*.

## The solution: one connected learning loop

BridgeGuru links the whole learning journey into a single loop, so each step
feeds the next:

1. **Learn the rules.** Short, visual, interactive foundations lessons: the table,
   the auction, the contract, the play and the scoring.
2. **Get placed by real play.** Learners show their level by bidding and playing
   actual deals, not by taking a multiple-choice test they could memorise.
3. **Receive a recommended path.** The learner gets a clear explanation of what
   to learn next and why.
4. **Learn with an instructor.** The instructor starts from a ready-made lesson
   draft built from reviewed content, then edits and teaches it their own way.
5. **Practise decisions.** The learner gets assigned interactive deals with
   instant feedback and replay.
6. **Review progress.** The instructor sees the evidence and leaves feedback,
   and the learner sees their progress.

> **The bet:** if learners complete this loop and instructors keep reusing the
> platform's material, BridgeGuru becomes the place where Bridge is *taught*,
> not just played.

## Who it is for

| | What they get |
|---|---|
| **Learners**, from complete beginners to improving club players | A guided path, interactive practice, daily drills and visible progress |
| **Instructors** teaching 1:1, pairs or small groups | Ready-to-teach lesson drafts, a students view, class notes, scheduling and video classes |
| **Partnerships** | Shared practice and play-together modes, because Bridge is a partnership game |
| **Administrators** | Content review, user management and pilot metrics |

## What is in the product

**For learners**
- **Foundations:** a complete beginner course of 25 concepts, with checks after each step.
- **Bidding practice:** a real bidding box, graded against reviewed answers.
- **Card play and defence:** play as declarer or defender on one shared, rules-correct
  table, with a step-by-step defence ladder.
- **Daily habit:** deal of the day, puzzles, timed "rush" rounds, card-counting
  drills and streaks.
- **Analyse any hand:** a built-in double-dummy solver shows the best possible
  result for any deal.
- **Progress:** current level, rating, next recommended activity, and an
  "improve" view of recurring mistakes.

**For instructors**
- **Lesson builder:** grounded drafts that the instructor edits, annotates and pins
  to a version.
- **Animation studio:** short animated teaching snippets and a deal builder.
- **Optional AI polish:** an admin-controlled option that improves the wording of
  a lesson while keeping its Bridge content unchanged.
- **Students screen:** each learner's practice evidence, private teaching notes
  and feedback.
- **Classes:** scheduling, attendance, in-app video calls, messaging and
  post-session feedback.

**Platform**
- Booking and payments in Indian rupees through Razorpay (simulated during the
  pilot), and email and SMS notifications.

## Business model

- The instructor sets the price for a 1:1, pair or group programme.
- BridgeGuru takes a simple platform fee or commission.
- Learners buy a block of sessions or a programme outcome, not access to an empty
  marketplace.
- Founding instructors get a reduced rate in return for structured feedback.

**How success is measured during the pilot**

| Signal | Target |
|---|---|
| Instructors teaching real sessions | 3–5 |
| Learners completing placement | ≥ 70% of those invited |
| Lesson drafts used or lightly adapted | ≥ 60% |
| Assigned practice completed | ≥ 50% |
| Learners still active after 4 weeks | ≥ 50% |
| Intent to pay for the next block | ≥ 40% |

## Status

- **Live since August 2026 as a closed, instructor-led pilot.**
- The full learning loop works end to end.
- **Still to do before a wider launch:**
  - two trusted instructors review all launch content
  - run the pilot to collect scorecard data
  - add broader end-to-end browser test coverage

---

## Technical overview

BridgeGuru is a **modular monolith**: one Next.js application that serves both
every screen and the whole API, with one PostgreSQL database behind it.

| Area | Choice |
|---|---|
| Application | Next.js 16 (App Router), React 19, TypeScript (strict) |
| API | Route Handlers under `app/api/`, validated with zod at every boundary |
| Database | PostgreSQL 16 with Prisma 5, forward-only migrations |
| Sign-in | Database-backed revocable sessions, Argon2id passwords, rate limiting |
| Bridge engine | Rules-correct auction and play engine, plus a double-dummy solver compiled to WebAssembly |
| Payments | Razorpay (INR), where the webhook is authoritative, with a simulated mode for pilots |
| Video | Jitsi (JaaS) rooms, with server-side access control |
| Email and SMS | SendGrid (SMTP) and Twilio, logging to the console when not configured |
| AI (optional) | Anthropic API, server-side only, for richer deal commentary and lesson polish. Everything works without it. |
| Background jobs | An in-process scheduler for daily reminders and weekly ladders |
| Testing | Vitest (unit and database-backed API tests), Playwright (browser journeys) |
| Delivery | Docker image on GitHub Container Registry, deployed to Kubernetes by Argo CD |

**Architecture in brief**
- Business logic lives in domain modules under `src/web/lib/server/`, such as
  `bridge`, `bidding`, `learning`, `curriculum`, `booking`, `payments`, `video`
  and `partnership`. Each module owns its own data, and route handlers stay thin.
- External providers (payments, video, email/SMS, AI) sit behind small interfaces,
  each with a safe stub, so the app runs locally with no accounts configured.
- Every learner-facing explanation cites a reviewed, versioned concept. Nothing is
  improvised by a model.

**By the numbers:** about 60 screens, 145 API endpoints, 45 database tables,
80 automated test files and 20 architecture decision records.

**Quality gates (run on every change):** type-checking, linting, a dependency
security audit, database-backed tests, browser journeys and a production build.

## Repository layout

```
BridgeGuru/
├── docs/
│   ├── product/      Product vision, technical spec, implementation status, release audit
│   ├── decisions/    ADR-001…020: the architecture decisions, in order
│   ├── strategy/     Roadmap and competitive positioning
│   ├── deploy/       Production deployment guide
│   └── history/      Earlier, superseded plans, kept for context only
└── src/
    └── web/          The application: every screen, the API, the Bridge engine, tests
```

## Getting started

Local setup, running the app, tests and demo accounts are covered in
[`src/web/README.md`](src/web/README.md). Production deployment is covered in
[`docs/deploy/DEPLOY.md`](docs/deploy/DEPLOY.md).
