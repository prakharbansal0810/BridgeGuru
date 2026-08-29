# BridgeOS — Specification Audit

**Scope:** Volume 1 (Product Vision, v2.0, 2,808 lines) and Volume 2 (Technical Architecture, v1.0, 1,645 lines), read line by line. Plus `Diagnostic and Instructor Workspace Design.zip` (3 prototype files) and `Code.docx` (React prototype).

**Reviewer stance:** UI/UX. Findings are filtered for *design consequence* — a defect is listed when it changes what gets drawn on a screen, what state a screen must handle, or which screen must exist at all. Pure prose issues are collected in §C and kept short.

**Verdict up front.** The specification is unusually good — better than most funded Series-A product docs. It is internally cross-referenced, it names its own kill criteria, and Volume 2 genuinely implements Volume 1 rather than drifting from it. The problems are not strategic. They are: **(1) four screens that MVP scope requires and no prototype has drawn, (2) one unresolved pedagogical hole around synchronous play, (3) an identity-capture gap in the diagnostic funnel, and (4) a set of numeric contradictions that are individually small and collectively erode trust in the document.**

Severity key: **BLOCKER** — design cannot proceed without a decision. **GAP** — spec is silent, design must invent and the founder must ratify. **DEFECT** — spec contradicts itself. **NOTE** — worth fixing, no design impact.

---

## A. Blockers — a decision is required before UI work

### A-1 · The diagnostic has no identity model — BLOCKER

| Source | Says |
|---|---|
| V1 §6.6 (L1238) | "Entry is therefore through a **free diagnostic**" |
| Prototype landing | "Fifteen minutes, no signup" / "Nothing asked for until you want to keep your result" |
| V2 §3.7 (L356) | "completing it seeds the beta priors and snapshots a **DiagnosticBaseline** row `(learner_id, taken_at, …)`" |
| V1 §9.4 (L2099) | "Diagnostic-to-enrolment conversion above 15%" |

The diagnostic is the entire top of the funnel and the seed of the Learning Twin. Volume 2 keys its output to `learner_id`. Volume 1 and the prototype both promise it runs before signup. **There is no `learner_id` before signup.**

Nothing in the schema covers an anonymous session, a claim token, or a merge path. `twin.learner_events.learner_id` is `uuid NOT NULL`. So either the promise is broken (signup gate at deal 1, which will collapse the 15% conversion target) or a surface and two tables are missing.

**Also unresolved:** the learner taking the diagnostic is typically a minor, but the person who can create an account and pay is the guardian (V2 §8.2, L1310, commerce-locked child accounts). So the anonymous→identified transition is *also* a child→guardian handoff, mid-funnel, on a device the child is probably holding. This is the highest-risk moment in the product and it is specified nowhere.

**Design answer required.** My recommendation is in the design brief; it needs your ratification because it changes the schema.

---

### A-2 · Nothing specifies what four learners actually *do* in a breakout room — BLOCKER

Three statements that cannot all be true at MVP:

- V1 §6.3 (L1081): eight learners open a second table, and "the same deal played at both tables and then compared… **This is what duplicate Bridge *is*.**" Presented as the most powerful teaching device the product has.
- V2 §7.3 (L1153) ships `openBreakout(sessionId, tables)` in **week 11 — MVP scope**.
- V1 §5.3 (L978): "The deal player is a teaching surface, **not a game engine**. Guided play with decision points, replay and comparison — **not four-player online competitive play**, which is well served elsewhere and which we have no reason to rebuild."

So: MVP splits a cohort into two tables of four to play the same deal — using a deal player that is explicitly not four-player. And V1 §5.7 (L1028) puts the *only* real game in week 12, on somebody else's platform.

There is no specified surface for four people playing one deal together. Jitsi gives you voice and video; it does not give you a shared table. The gap is invisible in prose because "breakout rooms" sounds like a video feature — it is actually the product's core pedagogical claim with no implementation behind it.

**Three ways out**, and the choice is yours:

1. **Breakout = discussion, not play.** Four learners watch one instructor-driven deal and talk. Cheap, honest, and weakens the "duplicate Bridge" claim in §6.3.
2. **Build a minimal shared table.** Four seats, one synchronised deal state, no scoring, no lobby. Real engineering — realistically 3–4 weeks, and it contradicts V1 §5.3 and §9.8's "we do not build a playing platform."
3. **Same deal, played solo and simultaneously, then compared.** Each learner plays the deal alone in the deal player; the instructor merges the rooms and puts both tables' choices side by side. **This preserves the entire pedagogical point of §6.3 with zero new engine.** It is the only option that keeps V1 §5.3 intact.

Option 3 is the right answer and it is a genuinely strong screen. I have designed for it, flagged so you can overrule.

---

### A-3 · Two prices for one programme, and nobody owns the difference — BLOCKER

| Source | Price |
|---|---|
| V1 §8.3 (L1768) | ₹9,000/term · ₹3,000/month · platform 20% · instructor 80% |
| V1 §8.5 (L1810–1817) | All unit economics computed on ₹3,000/month → contribution ₹489, margin ~82% |
| V2 §3.10 (L440, L450–452) | `full` = ₹9,000 · `installment` = **₹9,500** as 2 × ₹4,750 |

Volume 1 never mentions an installment plan. Volume 2 introduces one with a ₹500 premium and does not say who keeps it. Three consequences:

- **The checkout screen cannot be designed** without knowing whether the instructor's 80% is of ₹9,000 or ₹9,500.
- V1 §8.5's whole economic model covers only one of the two plans now on offer.
- V1 §8.3 leans hard on "₹3,000 sits inside that band" as the positioning argument. The installment plan is ₹4,750 up front — a **58% higher first payment** than the monthly framing the parent has been sold. That is a conversion cliff at the exact screen where money changes hands.

**Decision needed:** platform-keeps-₹500, instructor-keeps-₹500, or split. And whether the parent sees "₹9,000" or "from ₹9,000" on the cohort card.

---

### A-4 · The payment gate points a child at a checkout they are forbidden to use — BLOCKER

- V2 §7.4 (L1226): "the join endpoint checks charge 2 status for session_no ≥ 6 (I-29) and **returns the pay screen rather than a room**."
- V2 §8.2 (L1310): "The account is **commerce-locked** — a minor cannot enrol, pay, or authorise installment 2; those routes are guardian-only."

A 15-year-old on the installment plan opens session 6 and is served a payment screen that will reject them. Worse, `session_blocked_payment` is in the **learner/parent** notification list (V2 §7.6, L1260) — so the child may be the one told.

This is a dead end in the highest-emotion moment in the product: the class has started and the child cannot get in.

**Required:** a distinct child-facing blocked state ("your class is waiting — we've asked <guardian> to finish payment"), a guardian-facing urgent state, and a decision on whether `session_blocked_payment` routes to the guardian only. Currently the design has one screen where it needs two and a routing rule.

---

## B. Gaps — spec silent, design must invent

### B-1 · Four MVP surfaces exist in the spec and in no prototype — GAP

Every one of these is named as MVP scope. None is drawn in the wireframes, the hi-fi, or the end-to-end prototype.

| Surface | Mandated by | Why it matters |
|---|---|---|
| **Corpus authoring + two-reviewer gate** | V2 §10.3 wk3 & wk5; I-5 | V2 §10.1's build-is-off-track test at week 8 depends on coaches authoring **in the product**. This is the earliest-shipped surface in the whole plan and the least designed. |
| **Admin console** (6 areas) | V2 §7.7; V1 §9.4 (L2078) | Instructor verification is a manual human gate (V1 §6.4) — it is a *screen*, and it is on the critical path to having any supply at all. |
| **Refusal** | V2 §5.6 (L833) — "a refusal is a product screen, not an error" | The single most differentiating behaviour in the product (V1 §7.9, "the ability to refuse is a feature of the architecture"). Undesigned. |
| **Term close / week 12** | V1 §5.7 (L1028); V2 §7.2 `closeTerm` | Simultaneously: graduation game, convention-card artefact, final report, payout tranche 4. The emotional peak of the product, and the moment the second-term decision is made. No screen. |

### B-2 · Twelve skill dimensions, four shown, no mapping — GAP

V2 §3.7 fixes exactly twelve dimensions. V1 §4.8/§5.4 say "roughly a dozen". The prototype's result screen shows **four** groupings (Bidding basics · Card play · Defence · Partnership signals). Nobody wrote the mapping down.

Twelve rows is a wall for a beginner and a parent. Four is right for display. But which of the twelve rolls into which of the four is a pedagogical decision that then hard-codes into the result screen, the parent report, and the instructor's cohort pulse. **Design must propose; a coach must ratify.**

Related: V1 §5.4 (L986) makes a strong claim — the Twin distinguishes *not yet taught* from *taught and not retained* from *understood but not applied*. The prototype shows this ("Defence — not yet taught — different from not retained"), and it is the best thing on that screen. But `SkillState` (V2 §3.7, L351) stores only `(alpha, beta, mastery, evidence, last_correct_at, due_at)`. **`evidence = α+β = 0` gives you "not yet taught". Nothing in the schema distinguishes the other two.** The claim is in the vision and not in the data model.

### B-3 · What does a parent see on day three? — GAP

V1 §6.5 is unusually firm about what parents do *not* get: no activity dashboards, no comparison, no engineered alerts, no nagging. What they get is one narrative report a month plus one replayable deal (L1206–1210). Correct instinct, and the prototype's parent report is the strongest screen in the set.

But a parent who paid ₹9,000 will log in in week one. The spec gives them nothing to land on. A blank page teaches them not to come back — which costs referral, and V1 §8.5 makes referral load-bearing for the entire business.

**Design must invent a parent home** that satisfies "no activity metrics" while not being empty. This is a real design problem, not a spec typo, and it is worth getting right because §6.5 explicitly calls the parent report "the referral engine".

### B-4 · Practice has no return mechanism, by design — GAP

V1 §5.7 (L1022) expects fifteen minutes of practice between sessions. Meanwhile: no streaks, no points, no badges (§1.8, §11.5); no engagement notifications (V2 §7.6, L1263 — "note there is **no** 'your child hasn't practised' template, deliberately"); no marketing in the learning experience (§6.5, L1230).

Every mechanism that normally brings a learner back has been deliberately removed. The principles are right and I would not touch them. But it means **the only pull back into the product is the weekly session**, and the design has to carry the entire load through the instructor's assignment and the learner's own landing screen.

This is solvable and it shapes the learner home significantly. Flagging because a designer reading §5.7 in isolation would reach for a streak.

### B-5 · Practice pool exhausts — GAP

V2 §6.6 (L1039–1049): serving excludes any deal completed in the last 45 days, over a launch pool of "12 dimensions × difficulties 1–3 × ~8 deals ≈ 300". A learner practising 5 deals/week concentrated in one weak dimension (which is exactly what the Mastery Engine will prescribe — V2 §3.7's `score = max(0, 0.75 − mastery) × …` targets the weakest dimension) exhausts an 8-deal band in under two weeks.

The query returns no row. There is no fallback and no empty state. **The UI needs a designed answer** ("you've seen everything at this level — here's a harder one" / "back to your cohort").

### B-6 · Three timezones, two specified — GAP

V2 §7.2 (L1143) handles cohort timezone vs learner timezone with an explicit "I can attend at this local time" checkbox. Good.

But V1 §6.8 (L1277) makes instructor supply **global** while demand is India-only. So the instructor's own local time is a third clock, and it is the one the instructor's workspace must render. Not specified. A coach in London teaching a Mumbai cohort must never see 6 pm when it is 6 pm in Mumbai.

### B-7 · Anti-disintermediation is a UI rule, and it is fragile — GAP

V2 §8.3 (L1331–1335): instructors see first names and learning data, **never** email, phone or address. Called "load-bearing" — it removes off-platform-contact risk mechanically and doubles as gentle anti-disintermediation.

This is a *design system* constraint, not a backend one. One avatar component with a surname, one "contact learner" affordance, one CSV export, and the guarantee is gone. It needs to be written into the component library as a hard rule, and I have done so.

---

## C. Defects — the document contradicts itself

| # | Where | Defect |
|---|---|---|
| C-1 | V1 §4.8/§4.9 (L642–676 vs L678–823) | **Every Phase-2/3 capability is documented twice.** An unheaded block after §4.8 gives one-paragraph summaries of Partner Desk, Partnership Intelligence, content marketplace, Convention Intelligence, events, Passport, community, tournaments — then §4.9 restates all of them at length. The reader meets the summary before the section that introduces it. Straight editing defect; makes §4 read as disorganised when the thinking is not. |
| C-2 | V2 §7.6 (L1256, L1263) vs §10.3 wk15 (L1606) | Notification templates counted **three different ways**: "nineteen, and the list is closed", then "adding a **sixteenth**", then "all **15** templates". The table itself has 20 rows / 19 unique keys. "Nineteen" is correct; the other two are stale. |
| C-3 | V2 §10.4 (L1622) | "**F-1** through F-5 all closed" — **F-1 is never defined anywhere in either volume.** F-2…F-5 all exist and are resolved. An exit gate references a decision that does not exist. |
| C-4 | V1 §6.3 (L1083) vs V2 §3.8 (L383) | "**Twelve is the ceiling** for a single instructor. Three tables…" reads as a cohort size cap, but the schema hard-codes `capacity = 8`. Twelve is a statement about an instructor's *total* load and has no representation anywhere. Ambiguous on the one number a coach will ask about first. |
| C-5 | V1 §5.7 (L1018), V2 §3.7 (L356), V2 §6.6 (L1054) vs prototype | Diagnostic specified as **~15 deals in ~15 minutes** = 60 seconds per deal, including reading a hand, an auction, and committing a decision. Not achievable for a true beginner. The prototype quietly uses **7 deals / "14 min median"** and is more honest. Also: 15 deals across 12 dimensions means most dimensions get **one** observation, which then seeds the beta prior driving the entire Mastery Engine. Single-item measurement presented as a skill profile. |
| C-6 | V2 §7.4 (L1227) | "each tranche creates a Razorpay Route transfer of **20% of programme value**" — arithmetically correct (25% of the instructor's 80%) but reads as though the instructor receives 20%. On a money path with a mandatory line-review gate, phrasing this ambiguously is a real hazard. |
| C-7 | V2 §10.2 (L1578) | "Track D (design) — answers **§'s** UI/UX question structurally." Dangling section reference, no number. |
| C-8 | V2 §3.10 (L440) vs §3.8 (L390) | `Order.status ∈ {created, part_paid, paid, refunded}` has no terminal state for abandonment, but `Enrolment` has `expired` on a 30-min TTL. Every abandoned checkout leaves an order in `created` forever — and the reconciliation cron (L1218) polls exactly `created` > 45 min old, so abandoned carts and genuinely missed webhooks land in the same bucket. |
| C-9 | V1 §8.6 (L1873) | "≈ 365 concurrent learners… roughly **45–60** running cohorts". At 45 cohorts that is 8.1 learners each — above the hard capacity of 8. The low end of the stated range is arithmetically unreachable. |
| C-10 | V2 §3.9 (L434) | `present = true` at **≥ 15 minutes** cumulative on a ~55-minute session. This feeds the parent report and instructor completion rate — a *displayed* standing metric (V1 §8.8). A learner attending 27% of a class counts as present. |
| C-11 | V1 §7.6 (L1538–1546) | Promises three display depths (beginner / improver / competitive) selected by the Twin. MVP corpus is **beginner-only** (§7.14, L1697). The improver and competitive depths have no content to render. Correctly deferred in substance, but a designer reading §7.6 would build three states. |
| C-12 | V1 §4.11 (L839–861) | Capability horizons table omits the **Deal Player** entirely — the surface V1 §5.3 calls "the unit of content" and V2 dedicates Section 6 to. It appears in §12.3's table but not in the MVP horizon table. |

---

## D. What the attached artefacts get wrong

### D-1 · `Code.docx` — discard, do not port

The React file is a pre-specification product called **Trick & Table**. It contradicts load-bearing commitments:

| Code.docx implements | Spec says |
|---|---|
| `Stars`, `rating: 4.9`, `numRatings: 62`, ranking by rating | V1 §6.10 & §8.8: **no five-star ratings**, ever — "a star system would push every coach toward likeability rather than toward teaching well" |
| `Portal({pairKey, …, onSend})` — direct student↔instructor chat | V2 §8.4: "**There is no messaging feature at MVP.** A DM feature cannot leak what does not exist" — this is the child-safety architecture |
| Per-hour pricing, `price: 35`, individual instructor booking | V1 §6.3: cohorts are the default product; §8.1: programme fees, not introduction commission |
| No parent/guardian role at all | V1 §6.5: the parent **is the customer**; V2 §8.2: commerce-locked child accounts |
| No diagnostic, no cohorts, no Twin | V1 §6.6, §6.3, §5.4 — all MVP |

The palette (felt green / cream / gold) is attractive and worth keeping as a mood reference. **Nothing else should survive.** Its instructor/student dashboards with five tabs each are also, structurally, the "all over the place" problem you are describing.

### D-2 · The prototype — why it feels scattered

Diagnosis, in order of impact:

1. **Three stacked navigation bars.** The black *prototype bar* (9 tabs, wraps to two rows at 1440px), then the *app nav* (brand + 4 links + role pill), then on Landing a *third* marketing header with its own brand and links. Two of the three are not real navigation, and the eye cannot tell which is.

2. **The demo scaffold is doing the navigating.** Every real nav link is `(e) => e.preventDefault()` — a no-op. The only thing that actually moves you between screens is the black bar, which is a *scene selector*, not an information architecture. So the prototype demonstrates nine screens and zero navigation. That is precisely the "all over the place" feeling: there is no model of where you are.

3. **Two nav sets behind one toggle.** `Learn / Practice / My cohort / Find a coach` flips to `My cohorts / Session drafts / My material / Payouts` via a "Learning ▾ / Teaching ▾" pill. Eight top-level destinations for a product whose MVP has, at most, three per role — and role-switching is a genuine spec requirement (V1 §4.3, role composition) presented here as a mode toggle with no state.

4. **"Practice" is top-level but is not an MVP product.** Between-term practice subscription is Horizon 3 (V1 §9.5, L2113). Promoting it to primary nav advertises something that does not exist.

5. **Parent is a screen, not a role.** `showAppNav` explicitly excludes `parent`, so the parent view has no navigation at all and no way in or out. But per V2 §8.2 the guardian is a **first-class authenticated role** with visibility, consent control, session revocation and all commerce. The prototype models the product's paying customer as a dead-end page.

6. **The diagnostic is wrapped in signed-in chrome.** Deal 2 of 7 renders inside the app nav with "Learn / Practice / My cohort / Find a coach" above it — for a user who by design has no account (A-1). The pre-auth and post-auth states are visually identical.

**What is genuinely good and must be preserved:** the instructor workspace's three-column shape (cohorts · draft · provenance) is right; `Teach as-is / Adapt / Rebuild` is an excellent, spec-faithful rendering of draft acceptance (V2 §3.6); "Why this, why now" is the explainability principle (V1 §3.2) landing correctly in UI; the skill result with "not yet taught — different from not retained" is the best single element in the set; the parent report reads exactly as V1 §6.5 specifies. The *content* thinking is strong. The *structure* is the problem.

---

## E. Consolidated MVP surface inventory

What the specification actually requires, by role. This is the basis for the IA proposal.

**Public / pre-auth** — landing · diagnostic (7–15 deals) · diagnostic result · cohort browse · cohort detail · signup + guardian consent · checkout · enrolment confirmed · refusal · safeguarding policy

**Learner (child, commerce-locked)** — home/next-up · deal player (practice) · live session (video + deal player) · my cohort · progress · payment-blocked state *(A-4)*

**Guardian** — home *(B-3)* · monthly report · child's progress · payments & installments · consent & privacy controls · raise a concern

**Instructor** — cohorts · session draft & adapt · corpus authoring & review *(B-1)* · session run + breakouts *(A-2)* · session close · earnings & payouts · public profile

**Admin** — instructor verification queue · corpus review queue · cohort board · report approvals · ops views · incident actions *(B-1)*

**≈ 30 distinct screens across 5 audiences.** The prototype covers 9, all from one linear scenario, and three of the five audiences have no navigation model at all. That gap — not the visual design — is what needs fixing first.

---

*Prepared for: BridgeOS MVP UI/UX definition. Next artefact: information architecture proposal + design system.*
