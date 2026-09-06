# BridgeGuru hands-on functional and UX audit

**Audit date:** 5 September 2026
**Build:** `a439bc8ee81e8a2f2113806258182340e65b4e38`
**Environment:** isolated local PostgreSQL on port 55435, seeded demo data, app on `127.0.0.1:3105`, simulated payments, no outbound email/SMS. No pilot data was accessed or changed.
**Product status assumption:** the pilot is running and content review is in progress, per the user. Older documentation saying otherwise was treated as stale.

## Executive findings

BridgeGuru already contains a real and unusually complete teaching loop. I completed this flow in the browser: learner placement → instructor booking → grounded lesson generation → occurrence assignment → learner lesson → full 13-trick assigned practice → instructor evidence review. The strongest product is inside that loop, not in the marketplace or the number of practice modes.

The main problem is presentation. The product repeatedly exposes its internal evidence model as the interface: version IDs, policy IDs, taxonomy tags, full reviewed-source text, system disclaimers, every concept status, and repeated forms. Young learners often meet several screens' worth of prose before the next meaningful action. Instructors see the same problem in the lesson editor and content-review queue. The content may be correct, but the experience feels like a database rendered into cards.

The core learner and instructor functions work, including the full teaching loop. The main product risks are therefore not payment mechanics. They are whether the recommended learning path is clear, whether generated lessons match the instructor's objective, whether learner feedback is understandable, and whether instructors can act on the evidence shown to them.

The product should concentrate the next cycle on five changes:

1. Make the signed-in **Home** destination a role-specific action hub and put one recommended action above everything else. Keep the public landing page for signed-out visitors.
2. Replace long learner pages with a progressive sequence: prompt → interaction → concise feedback → optional “why” and evidence.
3. Make lesson generation reliably match the instructor's objective and show the chosen teaching arc before producing a large draft.
4. Turn the instructor Students view into the operating centre for diagnosis → assign → review, with explicit actions on each weakness.
5. Make progress show change over time and coach interpretation, rather than all taxonomy rows and internal evidence labels.

## What works and should be kept

- The bridge table is consistent across placement, daily play, and assigned practice. Legal-card highlighting, dummy reveal, compass seats, and paced bot play made a complex game understandable.
- Placement observes bidding and card play rather than relying on a quiz. It produced a level, named gaps, and a recommended next step.
- The counting drill is the clearest learning interaction in the product. One question, one numeric choice, and one short explanation (“Of 13 clubs…”) fit on one screen.
- Bidding practice keeps the bidding box available after an answer and separates retry exploration from graded progress.
- Assigned practice is tied to a lesson revision and reviewed by the instructor. This is the core differentiator.
- Reload recovery worked during an in-progress daily deal; the same position returned after reload.
- Mobile pages did not create document-level horizontal scrolling at 390×844.
- Empty message input is disabled, and self-partnership invitation is rejected server-side.
- Admin analytics reports live learning-loop measures, not only account and revenue totals.

## Functional defects

### P3 — host can book and pay themselves

**Reproduction**

1. Sign in as seeded host `anjali.desai@demo.local`.
2. Open **My profile**.
3. Select the Saturday 4–6pm slot.
4. Click **Pay & book** in simulated-payment mode.

**Observed:** the page confirmed **Paid & booked**. The “seeker dashboard” link then redirected to partner-seeker fee activation because the user did not have the seeker role.

**Expected:** profile pages for the signed-in provider should show edit/preview controls, never consumer booking controls. The API should also reject `seekerId === hostId` and require the seeker role before creating payment or booking rows.

This is a real integrity defect, but it is low priority during the internal pilot unless partnership booking is part of the current test. It should not displace work on the learning and teaching experience.

### P1 — defence assignment reports the opponent's tricks as the learner's headline

The assigned deal placed the learner on North/South defence against 3NT by East. Completion showed **12 DECLARER TRICKS** beside **incorrect KEY DECISION**. The metric is technically factual but framed as if it were the learner's performance.

Replace it with: **“Declarer made 12 — your side took 1”**, followed by **“Opening lead: needs review.”** For a young learner, every result should make ownership explicit.

### P1 — lesson generation does not reliably honour the objective

With the default objective **“Understand declarer planning before the first card from dummy”**, the generated 45-minute beginner lesson selected:

- Choosing the opening lead
- Dummy comes down
- Bidding is a conversation
- Demonstration: Lead the top of a sequence

Only one section directly matched the request; the main demonstration was defence rather than declarer planning. This weakens trust in the preparation-saving claim.

Show the selected concepts before generation and explain the match. If confidence is low, ask the instructor to choose one of two teaching arcs. At minimum, weight exact concept-title matches above incidental keyword overlap.

### P1 — recoverable validation errors use a fatal-page message

Two hands-on examples:

- Clicking **Analyse** with an empty board produced **“Couldn’t load this page — Nothing to analyse — paste a deal first. If the dev server isn’t running…”**
- Inviting the signed-in learner as their own partner produced **“Couldn’t load this page — You can't partner yourself. If the dev server isn’t running…”**

These are field-level errors, not page failures. Keep the user in context, focus the invalid field, and show a one-line correction. Remove the development-server advice from production-facing error UI.

### P1 — the signed-in Home destination is the public marketing page

After learner, instructor, host, and admin sign-in, `/` rendered the same public marketing page. The relevant workspace was available only by selecting another rail item.

The public landing page still has a clear purpose: it explains BridgeGuru to visitors who have not signed in, supports acquisition, and gives newcomers a choice between placement, daily play, and registration. It should remain available to signed-out visitors.

The issue is the meaning of **Home after sign-in**. Once BridgeGuru knows who the user is, Home should answer “what should I do now?” rather than sell the product again. Recommended behaviour:

- Signed-out `/` → concise public landing page.
- Signed-in learner `/` or **Home** → learner dashboard with the next lesson, practice, class, or placement action.
- Signed-in instructor → teaching workspace with the next class, learner needing review, or lesson to prepare.
- Signed-in host/admin → their corresponding workspace.
- The public explanation can remain reachable through the logo footer or an **About BridgeGuru** link, but it does not need to occupy the primary Home destination for existing users.

This preserves the landing page while giving Home a useful signed-in purpose.

### P1 — instructor Students screen promises an action that is absent

The page says: **“pick a weakness, add a note, and a fresh targeted hand lands in their game.”** After selecting Dev Sharma, the two weakness cards were plain text and there were no assign/note buttons. The full learner context was also read-only.

Either implement the described action in this view or change the copy. The recommended implementation is an **Assign targeted hand** button on each actionable weakness, with optional coach instruction and a visible confirmation.

### P2 — child rail offers a redundant role switch

The newly created child account showed learner navigation plus **SWITCH ROLE → Learner**, even though the account menu already identified the active role as learner. Remove the switch when it points to the current role.

### P2 — five-second bidding undo is too short for accessibility

The undo control worked as a timed affordance, but it was already disabled by the time the next browser inspection completed. Five seconds is not enough for a young learner reading the explanation, a keyboard user, or assistive technology.

Use 10–15 seconds and keep the first answer visibly recorded. An alternative is “Change accidental answer” until the learner advances; log the correction separately rather than making recovery a speed test.

### P2 — mobile fanned cards lose visual clarity

At 390×844, the daily deal fit the page with no document overflow, but the fanned dummy hand compressed card faces and clipped edge information. The user must also scroll to see the full table and active hand.

Default to stacked cards below the mobile breakpoint, keep the current trick and playable hand in one viewport, and reserve fanned mode for landscape/tablet widths.

## UX findings: what to keep, shorten, reveal, or replace

| Location | Observed evidence | Keep | Shorten / hide | Replace with interaction |
|---|---|---|---|---|
| Public home `/` | Strong “Know where you're losing” promise followed by five explanation columns, an “Approach” manifesto, and separate learner/instructor essays | Headline, one supporting sentence, **Find my level**, **Play today's deal**, and one short instructor CTA | Remove the manifesto card; reduce five steps to three; remove repeated learner/instructor paragraphs | One visual example: **You lost 2 tricks on the opening lead → your coach assigns one hand → you get it right on a fresh deal** |
| Foundations `/foundations` | All 25 modules appear before the active lesson; active module contains several long paragraphs, instructor language, a worked example and quiz | Strict sequence, progress, quiz | Hide version ID and “reviewed” metadata; reduce each concept to 2–3 short screens | Tap seats/cards, predict turn, then reveal one sentence; module list in drawer |
| Placement `/learner-quiz` | Full 38-call bidding box, system prose, and disclaimer precede each decision | Real bidding and play evidence | One-line system chip; full agreement in “About this system” | Show only legal/relevant calls first, with “show full box” for experienced users |
| Placement result | Four full reviews, source IDs, summary, recommendations, replay and history actions on one page | Level, one strength, two next gaps, replay | Collapse each decision and remove version IDs | “Your next 3 steps” checklist, then expandable evidence |
| Learner dashboard | Four historic occurrences each rendered the entire post-session feedback form | Recommended now, next class, recent activity | Show one feedback request at a time; archive older completed sessions | Timeline with one row per occurrence; expand notes/feedback on demand |
| Today `/today` | Clear 3-part loop, but still describes mechanics and point formula at length | Three tasks, streak, ladder | Put formula behind “How points work” | One large **Continue** button that opens the first incomplete task |
| Bidding practice | Internal system/version label and large bidding box dominate; feedback is useful | Immediate explanation and retries | Remove source/version IDs from learner view | Compact bidding box and optional comparison of alternative calls |
| Defence `/defence` | Four long scenario cards include explanation plus auction context before play | Scenario titles, Both-Sides marker | One-sentence teaser only | Preview the opening position; reveal lesson after the attempt |
| Counting `/counting` | Best concise interaction in the app | Almost all of it | “Streak counts…” can move to exit confirmation | Preserve as the reference pattern for other drills |
| Speed drill `/rush` | Two nearly identical sections and two **Start rush** buttons | Declarer/defence choice, timer | Intro to one sentence | First choose **Declare** or **Defend**, then one Start button |
| My lessons | Entire lesson document is expanded before practice, including three long concept explanations | Instructor-specific revision and follow-up | Show lesson summary first; collapse source text and IDs | “Review 3 cards” carousel, then **Start assigned hand** |
| Progress `/progress` | 25 concept rows plus taxonomy tags such as `RULESPLAYTRUMPS` and policy ID `learning-path-v2` | Evidence-backed recommendation | Hide internal IDs/tags and all untouched concepts by default | Skill map showing changed / needs work / next; expand evidence per skill |
| Weak spots `/improve` | Strong “tricks lost” framing but empty state does little | Trick-cost framing | One sentence is enough | Offer a sample diagnostic deal immediately when evidence is sparse |
| Partnership | Explains the proposition well, but self-invite error becomes fatal-page UI | Agreement comparison concept | Reduce setup prose | Guided invitation, then side-by-side agreement questions and first shared deal |
| Instructor Students | Selected learner shows useful trick-cost weaknesses but no promised action | Roster, trick cost, recency | Intro paragraph | Each weakness gets **Assign hand**, **Add note**, **Discuss next class** |
| Full learner context | Long list of every concept and raw taxonomy tokens | Placement and recent evidence | Default to only demonstrated/review items; hide policy/taxonomy IDs | Coach summary with editable priority order and override reason |
| Lesson builder | Generated draft is a very long form containing agenda plus every field, source, practice and assignment | Grounding, revisioning, editable control | Collapse sections and source metadata; show validation only when needed | Stepper: objective → concepts → plan → practice → assign |
| Animation studio | All five scene editors appear under the player | Editable, grounded scene model | Hide inactive scene forms | Select a scene in a timeline; edit one scene at a time beside preview |
| Earnings | A full paragraph explains commission, cleared/reserved, simulation and missing payouts before totals | Gross/fee/net and ledger | Put payment-mode and payout details in an info drawer | Status chips per ledger row: simulated/cleared/unpaid |
| Admin content review | Browser body contained 11,796 characters and a flat sequence of pending items | Two-reviewer sign-off and notes | No repeated item boilerplate | Filters, grouped batches, next-pending mode, keyboard approve/note, progress counts |
| Registration | Instructor/host forms expose schedule, holidays, accomplishments, regional rates and evidence at once | Required data and verification transparency | One short reason per step | Wizard with autosave and “preview public profile” before submission |

## Proposed public landing page

The current page says the same promise several times. It can be reduced to one focused first screen and one proof section.

### First screen

**Headline:** Know where you're losing tricks. Practise what fixes it.

**Supporting line:** Play a short assessment, get a clear next step, and work on it with reviewed deals or an instructor.

**Primary action:** Find my level
**Secondary action:** Play today's deal
**Small instructor link:** Teaching Bridge? See the instructor workspace →

### Proof section

Use three visual cards instead of the current five explanatory columns:

1. **Play** — Bid and play a real deal.
2. **Understand** — See the decisions costing you tricks.
3. **Improve** — Practise a targeted hand and let your instructor review it.

Then show one concrete outcome example, not another value statement:

> Opening lead cost 2 tricks → one targeted practice assigned → correct choice on the next fresh deal.

Remove from the landing page:

- the separate “BridgeGuru approach” manifesto card;
- the repeated “Find the gap. Close the gap.” introduction;
- five numbered explanation columns;
- long learner and instructor paragraphs;
- phrases such as “Your pace. Your goals. Your progress. Your game.” that repeat the preceding sentence.

The page still serves acquisition. Signed-in users simply do not need to pass through it every time they choose Home.

## Workflow coherence

The end-to-end loop exists but is spread across too many destinations:

`Find my level` → `Progress` → `Find instructor` → `Lesson builder` → `My lessons` → dynamic practice → `Instructor evidence review` → back to `Progress`.

Make the recommendation object the shared spine of every role:

- Learner sees: **“Opening leads need work → Rukmini assigned one hand → complete by Friday.”**
- Instructor sees: **“Dev lost 3 tricks on opening leads → assign / review / discuss.”**
- After practice both see: **“Before: incorrect lead; after: correct on 3 of 4 fresh hands.”**

That connected, longitudinal object should link placement evidence, coach decision, assigned practice, instructor review, and subsequent performance. It is also the clearest path to defensibility.

## Differentiation against current competitors

Individual BridgeGuru features are not unique:

- [Tricky Bridge](https://www.trickybridge.com/) currently promotes 57 short lesson modules and challenges, robot practice, beginner progression, and a narrative with characters.
- [BBO's official practice guide](https://news.bridgebase.com/tools-to-learn-practice-and-teach-bridge/) covers teaching tables, bidding tables, prepared deals, MiniBridge, declarer practice, undo/solution support, daily beginner challenges, and group challenges.
- [Funbridge](https://funbridge.com/) currently promotes daily play, mistake explanations, replay, personalised attack/defence statistics, ladders, challenges, teams, and two-player practice.

BridgeGuru should avoid claiming that lessons, daily deals, replay, ladders, robot play, or partner practice alone are the moat. The credible differentiated claim is:

> **Your instructor can see the exact decisions costing you tricks, assign a reviewed hand for that gap, and measure whether the correction transfers to fresh deals.**

The hands-on audit proved the first version of that loop works. The next product step is to make it the obvious experience and capture outcome evidence across repeated attempts.

## Focused roadmap

### Now: core learning clarity and reliability (1–2 weeks)

1. Fix lesson-objective matching and show the selected concepts before draft generation.
2. Fix defence outcome labels and generic fatal-error treatment.
3. Route the signed-in **Home** destination to the active workspace while retaining `/` as the signed-out landing page.
4. Remove all version IDs, policy IDs, taxonomy tokens and “dev server” text from learner-facing surfaces.
5. Replace repeated dashboard feedback forms with a single pending-feedback card.
6. Cut the public landing page to the hero, two learner actions, one instructor action, and one three-step proof example.

### Next: make the learning loop compelling (2–4 weeks)

1. Redesign Foundations around one short interaction at a time.
2. Redesign placement result and Progress around one recommended plan with expandable evidence.
3. Make Students actionable with one-click targeted assignment and learner-visible coach note.
4. Add a before/after outcome card to every reviewed assignment.
5. Turn the lesson builder into a five-step flow and show concept-match confidence before generation.

### Pilot hygiene: fix when partnership booking is exercised

1. Block provider self-booking in the UI and service.
2. Require the correct consumer role before creating a booking or simulated payment row.

### Then: defensibility and youth retention (4–8 weeks)

1. Measure transfer: same concept, fresh deal, repeated over time.
2. Let instructor adaptations be tagged to learner outcome changes, creating evidence about which explanations work.
3. Give partnerships a shared weekly mission based on both partners' observed gaps, not a random deal alone.
4. Add youth-friendly progression: short chapter map, visible mastery moments, cooperative goals, and occasional “boss deal.” Avoid adding more prose or generic points.
5. Improve the content-review operation with batches, diff views, disagreement handling, and completion forecasting while the live review is in progress.

## Coverage matrix

Legend: **I** = interacted with controls or completed a workflow; **V** = loaded and inspected in browser; **B** = blocked by missing seeded state or external provider; **C** = code/docs only.

| Role / area | Screens and features | Coverage | Result |
|---|---|---:|---|
| Public | `/`, `/auth`, `/register`, learner/guardian/instructor/host/seeker/partner registration, public directories | I/V | Loaded; guardian registration completed; excessive form density observed |
| Learner home | `/learner-dashboard`, `/today` | I/V | Loaded; recommendation works; repeated historic feedback forms found |
| Foundations | `/foundations`, module navigation, quiz selection | I | Loaded 25-module arc; quiz choices work; severe front-loaded text |
| Placement | `/learner-quiz`, 4 bidding decisions, full 13-trick deal, result, replay entry | I | Completed end to end; correct progression and result; result overload |
| Daily | `/daily`, start, legal play, reload | I | In-progress state survived reload |
| Bidding | `/bidding-practice`, `/bidding-practice/auction`, wrong call, retry/undo state | I/V | Feedback works; undo expired too quickly; full auction catalogue viewed |
| Defence | `/defence` catalogue | V | Catalogue loaded; individual standalone defence deal not completed in this run |
| Counting | `/counting`, visible-record mode, double-click start, wrong answer | I | No duplicate-session symptom; concise corrective feedback works |
| Speed | `/rush`, declarer/defence selectors, declarer start | I/V | Timer and mid-deal entry work; duplicate Start labels |
| Analysis | `/analyse`, empty submission | I | Empty submission incorrectly rendered as fatal page error |
| Coach loop | Booking → generated lesson → assignment → `/my-lessons` → `/practice/[id]` → `/instructor-practice/[id]` | I | Completed full loop including instructor review |
| Progress | `/progress`, `/improve` after placement/practice | V | Evidence updated; internal taxonomy and excessive untouched rows exposed |
| Partnership | `/partnership`, self-invite validation, `/find-partner` | I/V | Self-invite rejected but error UX wrong |
| Partnership practice | `/partnership/practice/[id]`, solo/co-op comparison | B/C | No second seeded learner partnership; implementation and ADR reviewed |
| Puzzles | `/puzzles`; public `/puzzle/[slug]`, embed | V/B | Maker loaded; no created puzzle slug, so solve/embed dynamic states not exercised |
| Instructor | `/instructor-dashboard`, `/instructor-cockpit`, `/instructor-learners/[id]`, `/class` redirect | I/V | Student evidence visible; advertised weakness action absent |
| Lesson authoring | `/instructor-lessons`, draft generation, save-state, occurrence assignment | I | Generated and assigned; objective mismatch observed |
| Walkthrough authoring | `/animation-studio`, generate editable animation | I | Generated; editor is very dense |
| Scheduling | Instructor dashboard occurrence list, learner booking, attendance controls | I/V | Simulated booking completed; attendance controls loaded but not mutated |
| Video | `/join-class` | B/C | Seeded occurrences were historical; external Jitsi room intentionally not joined |
| Host | `/host-dashboard`, `/host-profile`, `/host-earnings` | I/V | Self-booking defect reproduced; empty states and ledger inspected |
| Seeker | `/seeker-dashboard`, seeker registration fee | I/V | Self-booking link redirected to activation, exposing state inconsistency |
| Child/guardian | Guardian registration, generated child username/PIN, child sign-in and dashboard | I | Completed; redundant “Switch role → Learner” found |
| Messaging | `/messages`, profile composer, empty input | V/I | Empty send disabled; no outbound messages sent |
| Admin | `/admin`, content review, analytics, reports, regions, users | V | All loaded; no approvals/account mutations performed |
| Edge cases | reload, back, double-click, empty analysis, self-partner, self-booking | I | Findings recorded above |
| Mobile | Foundations and active daily table at 390×844 | I/V | No page overflow; long scroll and compressed/clipped fanned cards |

## Reproducibility and limits

- All mutations were made only in `bridgeguru_audit` on local port 55435.
- Payments were forced to `simulated`; no real payment provider was configured.
- No email/SMS provider was configured and no outbound message was sent.
- Jitsi was not opened because no valid upcoming seeded class was needed to assess the core loop.
- Cooperative partnership play requires two active participant accounts and a partnership; it was marked blocked/code-only rather than falsely claimed as tested.
- Public puzzle solving requires a created/shareable slug; the maker was inspected, but dynamic public/embed solve states were not claimed as tested.

## Evidence snapshots captured during the audit

- Desktop public home: dense five-step marketing explanation below a strong hero.
- Mobile Foundations at 390×844: first viewport dominated by the 25-item module index; lesson interaction is far below it.
- Mobile daily deal at 390×844: table fits width but fanned card faces compress at the right edge.
- Accessibility snapshots recorded exact labels, headings, controls, loaded text length, and route outcomes throughout the run.
