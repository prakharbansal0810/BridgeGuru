# BridgeOS — Volume 2: Technical Architecture Specification

*Version 1.0 — companion to Volume 1 v2.0 (frozen)*

---

# Section 1 – Scope, Constraints & Engineering Principles

> *"The architecture is not the ambitious part. The corpus is. The architecture's job is to stay out of the way."*

---

# 1.1 What This Document Binds

Volume 1 defines what BridgeOS is and why. This volume defines how it is built: the system topology, the technology choices and their rationale, the data model, the module boundaries, and the order of construction.

It is binding on the MVP build (Horizon 2, Volume 1 §9.4) and directional beyond it. Where Volume 1 and this document appear to conflict, Volume 1 wins and this document is corrected — the product vision is frozen; the engineering serves it.

Three commitments from Volume 1 constrain everything here and are restated so nobody has to cross-reference:

- **Bridge expertise lives only in the Platform layer** — never in prompts, weights or interface code (V1 §7.8).
- **Data captured from day one that nothing consumes yet**: diagnostic baselines, decision-level outcomes and cohort composition, because the Instructor Qualification Profile and institutional evidence cannot be reconstructed retrospectively (V1 §4.9, §9.4).
- **The system must be operable by a founder and one engineer.** Any component that requires a specialist to keep running is the wrong component.

---

# 1.2 The Constraint Envelope

Architecture without constraints is decoration. These are the real numbers this design must fit inside.

| Constraint | Value | Consequence |
|---|---|---|
| Engineering team | Founder (architect/product) + 1 engineer | One deployable app + one worker service. Nothing that needs a team to operate |
| Build budget | ≈ ₹16L one-time (V1 §8.6) | Managed services over self-hosted wherever the managed tier is cheap |
| Monthly infra + AI | ₹50k (₹25k infra incl. video, ₹25k AI) | Single-region, modest instances, aggressive caching of LLM output |
| Build window | 16 weeks (Horizon 2) | Boring, well-documented technology that AI coding assistants know deeply |
| Development method | AI-assisted throughout | Mainstream stacks only; mandatory human review on payments, auth, children's data |
| Scale target at break-even | 365 concurrent learners, ~60 cohorts, ~20 instructors | A single Postgres instance is comfortable at 100× this. No distributed anything |
| Compliance floor | DPDP Act 2023 (minors) | Parent-owned accounts and consent records are schema, not a feature toggle |

The scale row deserves emphasis because it kills a whole category of debate. At break-even, this system serves fewer daily active users than a mid-sized school's timetable app. Every architectural choice below is made for *that* system, with **seams named** where the larger one will eventually differ (§1.4).

---

# 1.3 Engineering Principles

Six rules. When two engineers (or an engineer and a coding assistant) disagree, these decide.

**1. One boring stack, end to end.** Technology is chosen for how well it is documented, how well AI assistants generate it, and how easily a future hire reads it — not for how well it would serve a system 100× larger. Exotic components are a tax paid monthly.

**2. Two services, no more.** The main application is a modular monolith. The only separate service is the Python deal-and-AI worker, split off because the Bridge tooling (DDS, dealing) is C/Python and does not belong in a TypeScript process. A third service requires a written justification for why it cannot be a module.

**3. Postgres is the answer until proven otherwise.** System of record, job queue, knowledge graph, event store, vector search and cache all live in one PostgreSQL instance. Every additional datastore is an operational liability for a two-person team. The graph-database question is settled in §2.6.

**4. Buy or adopt everything that is not the moat.** Auth patterns, payments, email, video calls, deal solving — all solved problems (§2.7). Engineering effort is spent only where Volume 1 locates the asset: the Knowledge Network schema, the Reasoning Layer, the Deal Engine's pedagogy, and the Learning Twin.

**5. Instructor-first build order.** Supply must be live before demand arrives: instructor onboarding, corpus authoring, session drafting and public profiles ship and are *in real use by real coaches* before the diagnostic or learner surfaces are finished. This is a sequencing rule with teeth — §10 orders the sixteen weeks around it.

**6. Human review gates are absolute.** AI-assisted development is the method, and three areas never merge without line-by-line human review: money movement, authentication and session handling, and anything touching a minor's data. A fourth soft gate: any code that could put Bridge content in front of a learner runs the correctness suite first (V1 §7.13).

---

# 1.4 Scalability Seams — Named, Not Built

Volume 1 promises the MVP supports future phases without redesign. That is achieved not by building for scale but by placing boundaries where scale will one day cut. Each seam below costs almost nothing now and prevents a rewrite later.

| Seam | What we do now | What it enables later |
|---|---|---|
| Module boundaries in the monolith | Modules communicate through typed interfaces, never each other's tables | Any module extractable to a service when load demands |
| AI Gateway | All model calls through one internal module with a provider-agnostic interface | Provider switch, multi-model routing, a distilled model for drafting |
| Event log | Append-only `learner_events`; projections derive from it | Learning Twin re-computation, analytics, the Qualification Profile |
| Knowledge versioning | Every concept revision immutable; lessons pin versions | Governance lifecycle (V1 §7.5) without schema change |
| Payment abstraction | Razorpay behind an internal `commerce` interface | Second market currencies and providers |
| `VideoProvider` interface | Jitsi behind one internal interface; sessions store room names and JWTs, never media | Switch to hosted Jitsi (8x8 JaaS, same API) if self-hosting burdens ops, or to LiveKit in Phase 2 for selective recording — without touching the domain model |


# 1.5 Explicit Non-Goals

Stated so they are not built by enthusiasm.

No microservices. No Kubernetes. No session recording at MVP. No Kafka or Redis. No custom WebRTC — we deploy Jitsi, we do not build an SFU.

---

# Section 2 – System Architecture & Module Map

---

# 2.1 Topology

Two services, one database, a handful of managed externals.

```mermaid
flowchart TB
    subgraph CLIENT["Clients (responsive web)"]
        LW["Learner + Parent"]
        IW["Instructor Workspace"]
        AD["Admin Console"]
    end

    subgraph APP["<b>bridgeos-app</b> — TypeScript modular monolith (Next.js)"]
        ID[identity]
        MK[marketplace]
        CO[cohort]
        SCH[scheduling]
        COM[commerce]
        KN[knowledge]
        TW[twin]
        PR[parent-view]
        ADM[admin]
        GW[ai-gateway]
        NT[notify]
    end

    subgraph WORK["<b>bridgeos-deals</b> — Python worker (FastAPI)"]
        DG["deal generation<br/><i>constrained dealing</i>"]
        DD["DDS solving"]
        AN["annotation assembly"]
    end

    PG[("PostgreSQL 16<br/>+ pgvector · pg-boss<br/><i>single instance</i>")]

    EXT1["Razorpay<br/>+ Route payouts"]
    EXT2["LLM provider<br/><i>behind gateway</i>"]
    EXT3["Email (Resend)"]
    EXT4["Jitsi Meet<br/><i>self-hosted, embedded via IFrame API</i>"]

    CLIENT --> APP
    APP <--> PG
    WORK <--> PG
    APP -->|"job queue (pg-boss)"| WORK
    GW --> EXT2
    COM --> EXT1
    NT --> EXT3
    SCH -->|S2S OAuth: create/end meeting| EXT4
```

The mapping to Volume 1's three layers (§7.8) is exact: **Experience** is the client surfaces plus thin route handlers; **Intelligence** is `knowledge` retrieval, `ai-gateway`, `twin` and the worker's annotation assembly; **Platform** is the Postgres schema, `identity`, `commerce`, `scheduling` and the corpus itself.

---

# 2.2 The Stack, With Reasons

| Layer | Choice | Why | Rejected |
|---|---|---|---|
| Web + API | **Next.js (App Router), TypeScript** | One language, one deployable, best-in-class AI-assistant fluency, server actions remove an API layer for one client | Separate SPA + API (two deployables); Django (splits the team's language) |
| ORM | **Prisma** | Migrations, type safety, the schema *is* documentation, assistants generate it reliably | Raw SQL everywhere (slower for CRUD; still used for graph traversal, §2.6) |
| Database | **PostgreSQL 16 + pgvector** | System of record, vectors, queue and events in one operable instance | Neo4j (§2.6); Mongo (relational domain) |
| Jobs/queue | **pg-boss** | Postgres-backed, transactional with domain writes, zero extra infrastructure | Redis+BullMQ (another datastore); Kafka (absurd at this scale) |
| Deal worker | **Python + FastAPI + endplay** | `endplay` wraps Bo Haglund's DDS *and* constrained dealing in one maintained library | Writing either ourselves (V1 §9.8); shelling out to C binaries from Node |
| Auth | **Auth.js v5, credentials + Google, DB sessions** | Self-hosted keeps minors' data in our Postgres under DPDP; patterns well-known | Clerk/managed (child data leaves our control); phone-OTP at MVP (adds an SMS vendor; Phase 2) |
| Payments | **Razorpay + Route** | UPI-native, split settlement to instructors, refund API for forming-cohort postponement | Stripe India (weaker UPI, no Route equivalent) |
| Email | **Resend** | Transactional only at MVP | Building notification infra |
| Video | **Jitsi Meet, self-hosted (Docker), embedded via IFrame API** | Embeds inside BridgeOS so the deal player sits beside the call — the teaching moment Zoom's screen share destroys. Native breakout rooms for two-table play (V1 §6.3). No per-seat licensing at any scale. One Zoom Pro licence retained as documented fallback | Zoom (not embeddable; per-concurrency licensing); managed API (~₹50k/mo at break-even); BigBlueButton (best education fit, but a heavy Ubuntu-specific stack — violates §1.3 rule 1); LiveKit (most capable, most build — revisit at Phase 2) |
| Hosting | **Railway (app + worker) + Neon (Postgres)** | Deploy-from-repo, fits ₹20k/month, no ops surface | Raw VPS (cheaper, but ops falls on the founder); AWS proper (overhead) |
| Observability | **Sentry + provider logs + Plausible** | Errors, logs, privacy-respecting analytics | Self-hosted ELK/Grafana |

Every row is replaceable behind an interface. None is exotic. All are technologies a coding assistant produces correct, idiomatic code for — which, given the development method, is itself an architectural criterion.

---

# 2.3 Module Responsibilities

Modules own their tables. Cross-module access goes through the owning module's typed interface — enforced by directory structure and lint rule, not by network boundaries.

| Module | Owns | Key responsibilities | Depends on |
|---|---|---|---|
| `identity` | users, profiles, roles, guardianship, consent records | Auth, role composition (V1 §4.3), parent–child linkage, DPDP consent lifecycle | — |
| `knowledge` | concepts, concept_versions, edges, coverage, embeddings, contributors | Corpus CRUD, typed-edge traversal, semantic search, version pinning, attribution | identity |
| `ai-gateway` | prompts registry, draft_cache, model_calls log, eval_runs | Provider abstraction, canonical-draft caching, provenance validation, correctness suite | knowledge |
| `twin` | learner_events (append-only), skill_state projections | Event capture, dozen-dimension skill model, next-activity policy (Mastery Engine) | knowledge, identity |
| `marketplace` | instructor_listings, cohort_listings | Public profiles, discoverability, search/filter | identity, cohort |
| `cohort` | cohorts, enrolments, terms | Forming logic 4→8, confirm/postpone/refund state machine (V1 §6.3) | identity, commerce, scheduling |
| `scheduling` | sessions, session_participation, attendance | Term calendar, session lifecycle, Jitsi room provisioning and breakouts, derived attendance | cohort |
| `commerce` | orders, payments, payouts, refunds | Razorpay integration, 80/20 split, instructor settlements | identity |
| `parent-view` | report snapshots | Monthly narrative reports, replayable deal links (V1 §6.5) | twin, cohort |
| `notify` | notification log | Transactional email; channel abstraction for later WhatsApp | identity |
| `admin` | audit log | Instructor verification workflow, corpus review queue, ops dashboards | all |
| *(worker)* `deals` | deals, deal_analyses | Constrained generation, DDS solve, decision-point + annotation assembly | knowledge (read), ai-gateway |

Two deliberate absences: no `community` module and no `events` module at MVP — both are Phase 2 (V1 §4.11) and both slot in as new modules without touching existing ones, which is the point of the boundaries.

---

# 2.4 The Two Rules That Keep the Monolith Modular

Monoliths rot through two habits; both are banned mechanically.

**No cross-module table access.** `cohort` never queries `users` directly; it calls `identity`'s interface. Enforced by an ESLint boundary rule on import paths and by schema-per-module naming. The day a module needs extraction, its interface is already its API.

**No domain logic in route handlers.** Handlers parse, authorise, call a module service, shape the response. All invariants — a cohort cannot confirm below four; a payout cannot exceed captured payment; a concept version cited by a live session cannot be deleted — live in module services where they are testable without HTTP.

---

# 2.5 Why a Modular Monolith, Recorded Once

Because the alternative fails on every constraint in §1.2. Microservices multiply deployables, network failure modes, and observability surface — costs paid by a two-person team daily, in exchange for independent scaling nobody needs below tens of thousands of users. The monolith gives transactional integrity across modules free (enrolment + payment + event capture commit atomically), one thing to deploy, one thing to debug. The seams in §1.4 preserve every future option. This decision is final for Horizons 2–3 and revisited only on measured load.

---

# 2.6 Why Postgres Is Also the Graph Database

The Knowledge Network is a property graph (V1 §7.7) — the obvious question is whether it needs Neo4j. It does not, and the numbers say why.

The MVP corpus is 120–180 concepts (V1 §7.14); a mature one is a few thousand. Traversals are shallow — prerequisite chains of depth 3–5, exception lookups of depth 1. At that size and depth, recursive CTEs over an indexed `edges(from_id, to_id, edge_type)` table return in single-digit milliseconds, and `pgvector` handles semantic search over concept embeddings in the same database, in the same transaction, with the same backup.

A dedicated graph database would add a second datastore to operate, a second query language for one engineer to hold, and consistency headaches between graph and record — to accelerate queries that are not slow. The seam: traversal lives behind `knowledge`'s interface, so if a Phase 3 corpus with tens of thousands of nodes ever needs a graph engine, it is a re-implementation of one module's internals, not a migration of the system.

---

# 2.7 Buy-Not-Build Register

video (**Jitsi Meet, self-hosted**), email delivery (**Resend**), auth *protocol* machinery (**Auth.js**), error tracking (**Sentry**), analytics (**Plausible**), LLM inference (**provider via gateway**).
What is built, because it is the moat and nobody sells it: the Knowledge Network schema and traversal, the Reasoning Layer pipeline, the Deal Engine's pedagogy (decision points, knowable-vs-possible feedback), the Learning Twin, the cohort forming state machine, and the corpus authoring workflow instructors touch first.

# Section 3 – Domain Model

> *"The schema is the product's memory. Every promise Volume 1 makes — attribution, versioning, evidence, consent — is either a table here or it is fiction."*

---

# 3.1 Conventions

Applied everywhere; stated once.

- **IDs** are UUIDv7 (time-ordered), generated application-side.
- **Money** is integer paise. Floats never touch a monetary value. ₹9,000 is stored as `900000`.
- **Enumerations** are `text` columns with `CHECK` constraints, not Postgres enums — enums make additive migrations painful and buy nothing at this scale.
- **Timestamps** are `timestamptz`, always `created_at`, plus `updated_at` where rows mutate.
- **Deletion**: domain rows are never hard-deleted except through the DPDP erasure path (§4.8). Everything else is a status transition. Immutable tables (`concept_versions`, `learner_events`) have no update or delete path at all.
- **Module ownership**: each entity below belongs to exactly one module (§2.3); its Postgres schema carries the module name.

---

# 3.2 Entity Overview

```mermaid
erDiagram
    USER ||--o{ ROLE_GRANT : holds
    USER ||--o{ GUARDIANSHIP : "guards / is guarded"
    GUARDIANSHIP ||--|| CONSENT_RECORD : "authorised by"
    USER ||--o| INSTRUCTOR_PROFILE : "may have"
    INSTRUCTOR_PROFILE ||--o{ COHORT : teaches
    COHORT ||--o{ ENROLMENT : contains
    USER ||--o{ ENROLMENT : "learner in"
    ENROLMENT ||--|| ORDER : "paid by"
    ORDER ||--o{ PAYMENT : captures
    ORDER ||--o{ REFUND : "may issue"
    COHORT ||--o{ SESSION : schedules
    SESSION ||--o| INSTRUCTOR_SESSION_PLAN : "taught from"
    INSTRUCTOR_SESSION_PLAN }o--|| CANONICAL_DRAFT : adapts
    CANONICAL_DRAFT }o--o{ CONCEPT_VERSION : "pins"
    CONCEPT ||--o{ CONCEPT_VERSION : "versioned as"
    CONCEPT_VERSION }o--o{ CONCEPT_EDGE : "linked by"
    CONCEPT_VERSION }o--|| CONTRIBUTOR : "attributed to"
    DEAL ||--|| DEAL_ANALYSIS : "solved as"
    DEAL ||--o{ DECISION_POINT : contains
    DECISION_POINT }o--o| CONCEPT_VERSION : exercises
    USER ||--o{ LEARNER_EVENT : emits
    LEARNER_EVENT }o--o| DECISION_POINT : "records outcome of"
    USER ||--o| SKILL_STATE : "projected into"
    COHORT ||--o{ REPORT_SNAPSHOT : "reported via"
    INSTRUCTOR_PROFILE ||--o{ PAYOUT : receives
```

---

# 3.3 Identity, Guardianship and Consent

**User** — one row per human. `email`, `password_hash` (nullable when OAuth-only), `display_name`, `dob` (required — it drives the minor determination), `status ∈ {active, suspended, erased}`. PII lives *only* in this module; every other module holds opaque `user_id` references (§4.8).

**RoleGrant** — role composition, not user types (V1 §4.3): `(user_id, role ∈ {learner, guardian, instructor, admin}, granted_at, granted_by)`. One person may hold all four. MVP grants only these; academy/club/federation roles are additive later.

**Guardianship** — links a guardian to a minor: `(guardian_id, minor_id, relationship, status)`. A user whose `dob` makes them under 18 **cannot activate** without an accepted guardianship and a live consent record.

**ConsentRecord** — the DPDP artefact, append-only: `(guardianship_id, consent_type ∈ {account, data_processing, session_recording, communications}, granted|withdrawn, method, evidence jsonb, occurred_at)`. Current consent state is the latest row per type. Withdrawal of `data_processing` freezes the minor's account and starts the erasure clock (§4.8).

**InstructorProfile** — `(user_id, bio, languages[], teaching_levels[], hourly_rate_paise, verification_status ∈ {applied, in_review, verified, rejected}, verified_by, verified_at, razorpay_account_id)`. Verification is a manual admin workflow (V1 §6.4); only `verified` profiles can list.

**Invariants — identity**
- I-1: a minor has no active session without current `account` + `data_processing` consent.
- I-2: `RoleGrant(instructor)` requires `verification_status = verified`.
- I-3: PII columns exist in `identity.*` tables only — enforced by review checklist, verified by a CI grep for column names elsewhere.

---

# 3.4 The Knowledge Domain

The moat's schema. Four entities carry all of Volume 1 §7.

**Concept** — the stable identity of an idea: `(id, slug, title, cluster ∈ the twelve skill dimensions §3.7, created_by)`. A concept is a name; its content lives in versions.

**ConceptVersion** — immutable: `(id, concept_id, version_no, body_md, examples jsonb, misconceptions jsonb, scope_notes, citations jsonb, author_id → Contributor, status ∈ {draft, in_review, published, deprecated}, published_at)`. A new revision is a new row; nothing is edited after `published`. Deprecation is a status, never a delete — a deprecated version remains readable by anything that pinned it.

**ConceptEdge** — the typed graph: `(from_version_id, to_version_id, edge_type ∈ {prerequisite_of, exception_to, refines, contradicts, alternative_to}, note, author_id)`. Edges join *versions*, so a revision explicitly re-affirms or re-draws its relationships — relationship drift on revision is a bug class this eliminates.

**Coverage** — what makes refusal principled (V1 §7.4): `(cluster, sub_topic, covered bool, boundary_note)`. The Reasoning Layer's grounding check is a lookup here before any generation.

**Contributor** — attribution as a first-class record: `(user_id nullable, display_name, credentials, domains[])`. Nullable `user_id` lets us attribute experts who never open an account. Attribution is permanent: no path exists to reassign a published version's author.

**ConceptReview** — the MVP two-reviewer workflow (V1 §7.5): `(concept_version_id, reviewer_id, decision ∈ {approve, reject, revise}, notes)`. Publishing requires two `approve` rows from distinct reviewers, enforced in the service, auditable in the table. The Phase-2 lifecycle extends this table; it does not replace it.

**Invariants — knowledge**
- I-4: `published` versions are immutable; corrections are new versions.
- I-5: publishing requires two distinct approving reviewers.
- I-6: no generation without a passing Coverage check *and* at least one retrieved published version (the provenance floor).

---

# 3.5 The Deal Domain

**Deal** — `(id, pbn text, dealer, vulnerability, constraints jsonb, generator_seed, purpose ∈ {diagnostic, practice, session, spaced_review})`. `pbn` is the canonical interchange format; `constraints` records the generation brief ("opener 15–17 balanced, responder 5-card major") so any deal is reproducible.

**DealAnalysis** — one per deal, produced by the worker: `(deal_id, dd_tricks jsonb — the 4 players × 5 strains matrix, par_score, par_contracts jsonb, solver_version)`.

**DecisionPoint** — where a deal stops and asks: `(deal_id, index, phase ∈ {bid, lead, play}, position, situation jsonb, options jsonb, knowable_best, dd_best, dimension → cluster, difficulty 1–5, rationale_md, concept_version_id)`. The two "best" columns encode Volume 1's central pedagogical rule: **`knowable_best` is what feedback judges; `dd_best` is context**, shown only when they differ, with an explanation of why the table couldn't know (V1 §5.3). `rationale_md` is authored/reviewed content, not runtime generation — decision-point feedback is corpus, so it passes the same review gate.

**Invariants — deals**
- I-7: a `DecisionPoint` used in any learner-facing surface must reference a `published` concept version.
- I-8: feedback shown to a learner is computed against `knowable_best`, never `dd_best`.

---

# 3.6 Session Drafting

Two entities, deliberately separate, because one is shared and cached and the other is private property (V1 §6.4).

**CanonicalDraft** — generated once per `(topic_slug, level, corpus_snapshot_id, prompt_version, model_id)`, then cached (§4.5): `(id, cache_key, outline jsonb, segments jsonb, deal_ids[], pinned_version_ids[], status ∈ {fresh, stale})`. `pinned_version_ids` is the provenance: every claim in the draft traces to a published version. A corpus revision that touches any pinned version marks the draft `stale` (V1 §7.12 guardrail) and regeneration is queued.

**InstructorSessionPlan** — the coach's adaptation: `(instructor_id, canonical_draft_id, cohort_id, session_id, content jsonb, visibility ∈ {private, shared}, acceptance ∈ {taught_as_is, light_edit, heavy_edit, rewrote}, edit_ratio numeric)`. `acceptance` is self-reported at session close in one tap; `edit_ratio` is computed from structural diff. **Draft acceptance — the primary supply-side metric (V1 §6.11) — is the share of plans at `taught_as_is` or `light_edit`**, and it is a first-class column precisely so month one can report it. `visibility = shared` is the Phase-2 royalty seam: the column exists now, the marketplace logic later.

---

# 3.7 Learning: Events, Twin, Diagnostic

**LearnerEvent** — the append-only spine (§4.4): `(seq bigserial, learner_id, event_type, occurred_at, source ∈ {diagnostic, practice, session, spaced_review}, payload jsonb)`. Event types at MVP: `decision_made`, `deal_completed`, `diagnostic_started/completed`, `session_attended`, `concept_mastered`, `recommendation_issued`, `recommendation_reason` (explainability is an event, so every "why this next" is reconstructable — V1 §3.2).

A `decision_made` payload: `{deal_id, dp_index, dimension, difficulty, chosen, knowable_best, correct bool, dd_differs bool, latency_ms}`.

**The twelve skill dimensions (v1)** — fixed for the beginner corpus; each `Concept.cluster` maps to exactly one:

| # | Dimension | # | Dimension |
|---|---|---|---|
| 1 | hand-evaluation | 7 | declarer-planning |
| 2 | opening-bids | 8 | trump-management |
| 3 | responder-basics | 9 | suit-establishment-and-finesses |
| 4 | opener-rebids | 10 | entries-and-communication |
| 5 | notrump-bidding | 11 | opening-leads |
| 6 | competitive-basics | 12 | defensive-signals-basics |

**SkillState** — a *projection*, recomputable from events at any time: per `(learner_id, dimension)`: `(alpha, beta, mastery = α/(α+β), evidence = α+β, last_correct_at, due_at)`. Update rule, deliberately explainable rather than ML: a correct decision at difficulty *d* adds *d/3* to α; incorrect adds *d/3* to β. Spacing: `due_at = last_correct_at + interval(mastery)` on a widening ladder (2, 5, 12, 30 days); a failure collapses the interval.

**The Mastery Engine v1 is a scoring function, not a model.** For each candidate dimension:
`score = max(0, 0.75 − mastery) × readiness × (due ? 1.5 : 1) × goal_weight`, where `readiness = 1` iff every `prerequisite_of` dimension has `mastery ≥ 0.6`, else `0.3`. Highest score wins; the computed terms are written into a `recommendation_reason` event, which is what makes every recommendation answerable (V1 §5.5). This is intentionally simple — it is correct, inspectable, and replaceable behind the `twin` interface when evidence justifies more.

**Diagnostic** — a fixed, reviewed bank of ~15 deals spanning all twelve dimensions, ~15 minutes. It emits ordinary `decision_made` events with `source = diagnostic`; completing it seeds the beta priors and snapshots a **DiagnosticBaseline** row `(learner_id, taken_at, per_dimension jsonb)` — the like-for-like anchor the Qualification Profile needs years later (V1 §4.9, captured-not-consumed).

**Invariants — learning**
- I-9: `learner_events` has no UPDATE or DELETE grant; projections may be rebuilt, history may not be revised.
- I-10: every `recommendation_issued` is preceded by a `recommendation_reason` in the same transaction.

---

# 3.8 Cohorts and Enrolment

The forming state machine is the product's most important workflow (V1 §6.3), so it is specified as states, not prose.

```mermaid
stateDiagram-v2
    [*] --> draft : instructor creates
    draft --> forming : listed with start date
    forming --> confirmed : 4th paid enrolment
    forming --> postponed : start date reached, < 4 paid
    confirmed --> running : first session starts
    confirmed --> running : (still accepting to 8 until first session)
    postponed --> forming : new start date set
    postponed --> cancelled : refunds issued
    running --> completed : session 12 closed
    cancelled --> [*]
    completed --> [*]
```

**Cohort** — `(instructor_id, level, capacity = 8, min_size = 4, start_date, schedule jsonb, timezone, fee_paise = 900000, status per the machine above)`.

**Enrolment** — `(cohort_id, learner_id, order_id, status)`:

```mermaid
stateDiagram-v2
    [*] --> reserved : seat held, charge 1 pending (30 min TTL)
    reserved --> paid : charge 1 captured
    reserved --> expired : TTL lapsed, seat released
    paid --> refunded : cohort cancelled / pre-start withdrawal
    paid --> active : cohort begins (session 1)
    active --> payment_overdue : charge 2 unpaid, session 6 due
    payment_overdue --> active : charge 2 captured
    payment_overdue --> withdrawn : session 7 passes unpaid
    active --> withdrawn : learner exits mid-term (no refund)
    active --> completed : session 12 closed
    completed --> [*]
    withdrawn --> [*]
    refunded --> [*]
    expired --> [*]
```

**The two payment states.** `paid` means charge 1 is captured — the seat is secured and the learner may attend sessions 1–5 regardless of plan. `payment_overdue` exists only on the installment plan and only from session 6, when charge 2 falls due. It is a soft state: the learner keeps their seat and their history, and a single payment returns them to `active`.

**Why withdrawal needs no refund machinery.** A learner who leaves during `payment_overdue` has paid ₹4,750 and attended up to five sessions. Charge 2 is marked `waived` and never attempted. The exit is pro-rata by arithmetic rather than by policy, which is why §3.10 has no partial-refund path to build or abuse.

**Transitions that do not exist, deliberately:** there is no path from `active` back to `paid`, none from `withdrawn` to anywhere, and no administrative status edit — recovering a withdrawn learner means a new enrolment in a new cohort, which keeps the composition snapshot (§3.8) honest.

**CohortCompositionSnapshot** — written once at `running`: the enrolled learners' diagnostic baselines, frozen. This is the second captured-not-consumed promise: instructor comparison must be against *who they actually started with* (V1 §4.9). The snapshot captures enrolments in `paid` at that moment and is never rewritten — later transitions to `payment_overdue` or `withdrawn` leave it untouched.

**Invariants — cohort**
- I-11: `confirmed` requires ≥ 4 enrolments in `paid`; `running` requires `confirmed`.
- I-12: enrolment count never exceeds `capacity`; `reserved` seats count toward it.
- I-30: `payment_overdue` is reachable only where `payment_plan = installment`, and only from `session_no ≥ 6`.
  
---

# 3.9 Scheduling and Attendance

**Session** — `(cohort_id, session_no 1–12, scheduled_at, timezone, room_name, moderator_jwt, participant_jwt, provider ∈ {jitsi, zoom_fallback}, status ∈ {scheduled, live, completed, cancelled})`.

Video is **in-platform and embedded**: the session runs inside a BridgeOS page via the Jitsi IFrame API, with the deal player beside it. Instructors supply no conferencing link and bear no conferencing cost. Rooms are minted per session with signed JWTs — no licence pool, no concurrency ceiling, no per-seat cost at any scale. Both parties must be in BridgeOS to reach the room, which is what makes attendance observable (§7.3) rather than self-reported.

**Breakout rooms are a teaching primitive, not a convenience.** A cohort of eight splits into two tables of four playing the same deal, then merges to compare (V1 §6.3). Jitsi supports this natively; a screen-shared external call could not.

**No recording at MVP.** Jitsi records only if the Jibri component is deployed, and we do not deploy it. Capturing the session would mean capturing children's voices — a separate consent flow, storage, a retention job and an erasure branch, for a feature no learner has yet asked for. Omitting it buys the strongest parent-facing statement available: *we do not record your child.* Session replay returns in Phase 2, composing deal-view plus instructor audio only, under separately declinable consent (§1.4 `VideoProvider` seam).

**Room provisioning** — no pooled resource exists. `room_name` is derived per session; `moderator_jwt` and `participant_jwt` are short-lived signed tokens binding each participant to their platform identity, which is what lets Jitsi's join/leave events resolve to a `user_id` without a separate registration step.

**SessionParticipation** — `(session_id, user_id, role ∈ {instructor, learner}, joined_at, left_at, duration_seconds, source ∈ {platform, override})`. Written from Jitsi participant join/leave events (IFrame API listeners, corroborated by the Prosody event hook) matched to platform identity via the JWT subject claim.

**Attendance** — `(session_id, learner_id, present bool, marked_by ∈ {system, instructor})`. Derived automatically: `present = true` at ≥ 15 minutes cumulative participation. The instructor sees the computed grid with an override for genuine edge cases (a child joining on a sibling's account). Override is the exception; the routine is zero taps.

---

# 3.10 Commerce

**Order** — `(learner_id, cohort_id, payment_plan ∈ {full, installment}, total_paise, status ∈ {created, part_paid, paid, refunded}, razorpay_order_ids jsonb)`. `full` = 900000; `installment` = 950000 charged as 2 × 475000.
**Charge** — `(order_id, sequence ∈ {1,2}, amount_paise, due_before_session, status ∈ {pending, captured, waived}, razorpay_order_id, razorpay_payment_id, captured_at)`. Charge 2 carries `due_before_session = 6`.
**Payment** — `(charge_id, razorpay_payment_id, amount_paise, method, captured_at, raw jsonb)` — the gateway's word, kept verbatim for disputes.
**Payout** — `(instructor_id, cohort_id, tranche ∈ {1,2,3,4}, amount_paise, sessions_required, razorpay_transfer_id, status ∈ {pending, released, failed})`.
**Refund** — `(charge_id, amount_paise, reason ∈ {cohort_cancelled, pre_start_withdrawal, admin}, razorpay_refund_id)`.

**Pricing and settlement** (config, not code):

| | |
|---|---:|
| Pay in full | ₹9,000 at enrolment |
| Two installments | ₹9,500 — ₹4,750 at enrolment, ₹4,750 before session 6 |
| Platform share | 20% |

**Session 6 is the gate.** Installment 2 falls due 7 days before session 6. If unpaid, the join button is disabled with a pay link and the enrolment moves to `payment_overdue`; if session 7 passes unpaid, `withdrawn`. There is no collections process — the gate does the work.

**No refunds after the term begins.** A withdrawing learner keeps the sessions they attended; the unpaid installment is simply never charged, which produces a clean pro-rata exit with no refund machinery. Pre-start withdrawal and cohort cancellation refund in full, mechanically.

**Instructor payout is tranched against sessions delivered** — never in advance:

| Tranche | Released after | Share |
|---|---|---|
| 1 | Sessions 1–3 completed | 25% |
| 2 | Sessions 4–6 completed | 25% |
| 3 | Sessions 7–9 completed | 25% |
| 4 | Sessions 10–12 completed | 25% |

Because installment 2 clears before session 6 and tranche 2 releases after it, **cash is always collected before it is paid out.** No clawback scenario exists.

**Invariants — commerce**
- I-13: `Σ payouts + Σ refunds ≤ Σ captured` per order; nightly reconciliation against Razorpay.
- **I-14 (restated):** payout tranche *N* requires 3*N* sessions at `completed`.
- **I-29:** no learner joins session 6+ with a `pending` charge 2.

---

# 3.11 Marketplace, Parent View, Artefacts

**InstructorListing / CohortListing** — public projections of profile and cohort: denormalised, regenerated on change, filterable (level, language, timezone, start date). Search at this scale is `pg_trgm` + filters; no search engine.

**ReportSnapshot** — the parent's monthly artefact (V1 §6.5): `(learner_id, cohort_id, period, narrative_md, featured_deal_id, generated_by_model, approved_by_instructor bool)`. The narrative is drafted by the gateway from Twin data **and requires instructor approval before release** — a parent-facing claim about a child is a claim a human signs.

**CohortArtifact** — thin on purpose: `(cohort_id, learner_id nullable, type = 'convention_card', payload jsonb, rendered_url)` — the week-twelve card (V1 §4.9), generated from the term's pinned concept versions.

---

# 3.12 Cross-Cutting Invariant Register

The fourteen rules above (I-1…I-14) plus two global ones, collected for the test suite that asserts them:

- **G-1:** any content shown to a learner traces to a `published` ConceptVersion or a reviewed DecisionPoint rationale — no orphan prose.
- **G-2:** every state machine transition writes an audit row `(entity, from, to, actor, at)` in `ops.audit_log`.

---
---

# Section 4 – Data Architecture

---

# 4.1 One Database, Module Schemas

A single PostgreSQL 16 instance (Neon), one schema per module: `identity, knowledge, ai, twin, marketplace, cohort, scheduling, commerce, parent, ops`. Prisma `multiSchema` maps one model file per module; the ESLint boundary rule (§2.4) plus schema-qualified names make cross-module table access visible in review by construction.

---

# 4.2 The Knowledge Graph in SQL

The tables that carry the asset, in DDL rather than description:

```sql
CREATE TABLE knowledge.concepts (
  id           uuid PRIMARY KEY,
  slug         text UNIQUE NOT NULL,
  title        text NOT NULL,
  cluster      text NOT NULL CHECK (cluster IN (
                 'hand-evaluation','opening-bids','responder-basics','opener-rebids',
                 'notrump-bidding','competitive-basics','declarer-planning',
                 'trump-management','suit-establishment-and-finesses',
                 'entries-and-communication','opening-leads','defensive-signals-basics')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE knowledge.concept_versions (
  id             uuid PRIMARY KEY,
  concept_id     uuid NOT NULL REFERENCES knowledge.concepts(id),
  version_no     int  NOT NULL,
  body_md        text NOT NULL,
  examples       jsonb NOT NULL DEFAULT '[]',
  misconceptions jsonb NOT NULL DEFAULT '[]',
  scope_notes    text,
  citations      jsonb NOT NULL DEFAULT '[]',
  author_id      uuid NOT NULL REFERENCES knowledge.contributors(id),
  status         text NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft','in_review','published','deprecated')),
  published_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (concept_id, version_no)
);
-- Immutability: no UPDATE grant on published rows; enforced by a
-- row-level trigger rejecting UPDATE where OLD.status = 'published'
-- except the single transition published -> deprecated.

CREATE TABLE knowledge.concept_edges (
  from_version_id uuid NOT NULL REFERENCES knowledge.concept_versions(id),
  to_version_id   uuid NOT NULL REFERENCES knowledge.concept_versions(id),
  edge_type       text NOT NULL CHECK (edge_type IN
                  ('prerequisite_of','exception_to','refines','contradicts','alternative_to')),
  note            text,
  author_id       uuid NOT NULL,
  PRIMARY KEY (from_version_id, to_version_id, edge_type)
);
CREATE INDEX ce_from ON knowledge.concept_edges (from_version_id, edge_type);
CREATE INDEX ce_to   ON knowledge.concept_edges (to_version_id, edge_type);

CREATE TABLE knowledge.coverage (
  cluster       text NOT NULL,
  sub_topic     text NOT NULL,
  covered       boolean NOT NULL,
  boundary_note text,
  PRIMARY KEY (cluster, sub_topic)
);
```

**Prerequisite traversal is a recursive CTE**, and at 180–3,000 nodes it is single-digit milliseconds:

```sql
WITH RECURSIVE prereqs AS (
  SELECT to_version_id AS vid, 1 AS depth
  FROM knowledge.concept_edges
  WHERE from_version_id = $1 AND edge_type = 'prerequisite_of'
  UNION
  SELECT e.to_version_id, p.depth + 1
  FROM knowledge.concept_edges e
  JOIN prereqs p ON e.from_version_id = p.vid
  WHERE e.edge_type = 'prerequisite_of' AND p.depth < 6
)
SELECT cv.* FROM prereqs
JOIN knowledge.concept_versions cv ON cv.id = vid AND cv.status = 'published';
```

The grounding check (V1 §7.9) is the composition: coverage lookup → retrieval → **fail closed** if either returns empty.

---

# 4.3 Embeddings and Hybrid Retrieval

One embedding row per *published* concept version: `knowledge.embeddings (concept_version_id PK, model text, vector vector(1536))` with an **HNSW** index (`vector_cosine_ops`). The `model` column is the re-embedding seam — switching embedding models is a backfill job, not a migration.

Retrieval is hybrid and deliberately simple: semantic top-k over embeddings **∩** cluster/coverage filter, then graph expansion of the hits via the CTE above to pull prerequisites and exceptions. Both steps in one database, one transaction, no sync problem — the payoff of §2.6.

---

# 4.4 The Event Store

```sql
CREATE TABLE twin.learner_events (
  seq         bigserial PRIMARY KEY,
  learner_id  uuid NOT NULL,
  event_type  text NOT NULL,
  source      text NOT NULL CHECK (source IN ('diagnostic','practice','session','spaced_review')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  dedupe_key  text UNIQUE,           -- idempotency for retried writes
  payload     jsonb NOT NULL
);
CREATE INDEX le_learner ON twin.learner_events (learner_id, seq);
REVOKE UPDATE, DELETE ON twin.learner_events FROM PUBLIC, app_rw;
```

`skill_state` is a projection table updated synchronously in the same transaction as the event insert (at this scale, projection lag is a complexity we refuse), plus a `rebuild_skill_state(learner_id)` function that replays events from `seq = 0` — the guarantee that the projection is derived, not authoritative. Changing the update rule in future is: deploy, rebuild all, done.

---

# 4.5 Draft Cache and Staleness

`ai.canonical_drafts.cache_key = hash(topic_slug, level, corpus_snapshot_id, prompt_version, model_id)`. A trigger on `concept_versions` status change to `deprecated`/new publish flags every draft whose `pinned_version_ids` intersect the concept as `stale` and enqueues `draft.regenerate`. Serving logic never returns a `stale` draft to a *new* session plan; plans already taught keep their pinned copy — which is exactly the two-learners-two-answers guardrail (V1 §7.12) made mechanical.

The same keying discipline applies to `ai.model_calls` (every inference logged: inputs hash, output, tokens, cost paise, latency) — the raw material for the ₹150/learner cost ceiling check (V1 §8.5) and for `ai.eval_runs`, where the correctness suite records pass/fail per release gate (V1 §7.13).

---

# 4.6 Deal Storage

`deals.deals.pbn` holds the canonical deal; `deals.deal_analyses.dd_tricks` is the 20-cell matrix as jsonb `{"N":{"S":9,"H":8,...},...}`; `solver_version` pins the endplay/DDS build. Decision points are rows, not payload, because they are corpus-reviewed content (I-7). Generation requests carry `generator_seed`, so any reported deal is reproducible in one call — the debugging property that saves days.

---

# 4.7 Queues (pg-boss)

| Queue | Producer → Consumer | Notes |
|---|---|---|
| `deal.generate` | app → worker | constraints + seed; idempotent on seed |
| `deal.solve` | worker internal | DDS solve + analysis write |
| `draft.generate` / `draft.regenerate` | app → worker/gateway | keyed by cache_key |
| `report.monthly` | cron → app | drafts ReportSnapshots for instructor approval |
| `email.send` | app → app | Resend delivery, retry ×3 |
| `recon.commerce` | cron → app | nightly I-13 reconciliation vs Razorpay |
| `eval.run` | CI/manual → gateway | correctness suite |

All jobs idempotent via `dedupe_key`; pg-boss's transactional enqueue means a domain write and its job commit or roll back together.

---

# 4.8 DPDP: Identity Separation, Erasure, Retention

The tension: DPDP grants erasure; the event store is append-only. The resolution is **identity separation with link-severing**, not row deletion.

PII exists only in `identity.*`. Every other module references an opaque `user_id`. Erasure executes as: (1) delete/blank `identity` PII rows and consent evidence payloads; (2) delete report snapshots and artefacts naming the child (no recordings exist at MVP); (3) sever — the `user_id` remaining in `twin.learner_events` now points at nothing and payloads carry no PII by construction (event payloads are audited at review for this; deal choices and dimensions are not personal data once unlinkable). The learning history degrades to anonymous statistics; the person is gone.
> **F-2 — resolved, actioned.** Legal review booked before the first minor enrols. Scope: identity-separation erasure, consent ledger and notice, retention schedule, Singapore data location, breach timelines, and whether guardian-consent-plus-own-credentials satisfies §9 for under-13s (F-4). Budget ₹15,000–40,000.

**Retention schedule** (config table, enforced by jobs):

| Data | Retention |
|---|---|
| Session recordings | *None captured at MVP (§3.9). Phase 2: term end + 30 days* |
| Consent records | Life of account + 3 years (legal basis evidence) |
| Payment raw payloads | 7 years (financial records) |
| Learner events | Life of account; anonymised on erasure |
| Model call logs | 180 days, then aggregate-only |

---

# 4.9 Performance Envelope and Indexing

Sized honestly: at break-even, ~365 learners × ~5 practice deals/week ≈ 1,300 decision events/day; ~60 cohort sessions/week; corpus reads dominated by the draft cache. Peak QPS is single digits. The hot paths and their indexes: event append (PK only), skill lookup (`skill_state` PK), listing search (`pg_trgm` GIN on names + btree filters), traversal (`ce_from`/`ce_to`), embedding search (HNSW). Neon's smallest production tier holds this with an order of magnitude of headroom; the first real scaling event is Phase 3, and it is a bigger instance, not a new architecture.

---

# 4.10 Migrations, Seeds, Corpus Snapshots, Backups

Prisma Migrate, forward-only, applied in CI. Seed data: the twelve clusters, coverage skeleton, admin user, one demo cohort.

**The corpus gets its own discipline:** a nightly `corpus_snapshot` exports all published versions + edges to versioned JSON in object storage. Snapshots are (a) the `corpus_snapshot_id` the draft cache keys on, (b) disaster recovery independent of the database, and (c) reviewable artefacts an expert can read outside the app. Database backup itself is Neon PITR, 7-day window.

---

# 4.11 Captured-Not-Consumed Register

The Phase-3 promises, as concrete rows written from day one (V1 §9.4):

| Promise | Where it lives | Consumed by (later) |
|---|---|---|
| Diagnostic baselines | `twin.diagnostic_baselines` | Qualification Profile like-for-like comparison |
| Decision-level outcomes | `twin.learner_events` | Twin v2, evidence-driven knowledge promotion |
| Cohort composition at start | `cohort.composition_snapshots` | Instructor comparison, institutional evidence |
| Draft acceptance + edit ratio | `ai.instructor_session_plans` | Corpus weak-spot detection, royalty candidacy |
| Recommendation reasons | `twin.learner_events` | Explainability audit, Mastery Engine v2 training signal |

---

# 4.12 The Analytics Seam

No warehouse at MVP. Operational questions are SQL views over live schemas (`ops.v_draft_acceptance`, `ops.v_cohort_funnel`, `ops.v_referral_share`, `ops.v_ai_cost_per_learner` — the Section 9.5 metric table, as views). Product analytics is Plausible, cookieless. When a real warehouse is justified — Phase 3, if ever — the event store and snapshots are already the extract; nothing about today's design has to change.

# Section 5 – Reasoning Layer & AI Gateway

> *"The gateway's job is not to make the model smart. It is to make the model unable to say anything we cannot stand behind."*

---

# 5.1 Scope and the One-Door Rule

Every model call in BridgeOS — every token in, every token out — passes through the `ai-gateway` module. No other module holds an API key, constructs a prompt, or parses a completion. This is the mechanical form of three Volume 1 commitments: provider independence (§7.11), cost discipline (§8.5), and the rule that Bridge expertise never lives in prompts (§7.8).

The gateway is small by design: an interface, a provider adapter, a prompt registry, a cache, a validator, and a logger. The intelligence is in what it is connected to — the Knowledge Network — not in the module itself.

---

# 5.2 The Five Surfaces

Everything the LLM does at MVP, exhaustively. If a proposed feature needs a sixth surface, it needs a design review first.

| # | Surface | Trigger | Cached? | Human gate | Serving-path LLM? |
|---|---|---|---|---|---|
| S1 | **Canonical session draft** | Topic + level requested for the first time | Yes — `cache_key` (§4.5) | Instructor adapts before teaching | No — served from cache |
| S2 | **Concept explanation** | Learner taps "explain" / asks about a covered concept | Yes — per `(concept_version, level)` | None (grounding + validation are the gate) | First request only |
| S3 | **Parent report narrative** | Monthly cron per learner | No (unique per child) | **Instructor approves before release** (§3.11) | Yes, async |
| S4 | **Decision-point rationale** | Learner answers a decision point | — | Pre-authored, reviewed corpus content (§6.5) | **Never** |
| S5 | **Authoring assist** | Corpus author drafting rationales, examples, misconception lists | No | Everything enters the two-reviewer workflow (I-5) | Internal only |

The pattern to notice: **the highest-volume surface (S4) contains no runtime generation at all**, and the two learner-visible generative surfaces (S1, S2) are cache-dominated. This is why the AI budget in §5.9 is small and why a model outage degrades the product rather than stopping it.

---

# 5.3 Gateway Interface and Provider Adapter

```ts
// modules/ai-gateway/types.ts
export interface GenerateRequest {
  promptKey: string;              // registry key, e.g. "draft.session.v"
  variables: Record<string, unknown>;
  grounding: GroundingBundle;     // REQUIRED for learner-facing keys
  tier: "fast" | "capable";       // model class, resolved by adapter
  maxOutputTokens: number;
  traceId: string;                // joins ai.model_calls to the domain action
}

export interface GroundingBundle {
  corpusSnapshotId: string;
  versions: PinnedVersion[];      // full text of retrieved concept versions
}

export interface GenerateResult {
  text: string;
  pinnedVersionIds: string[];     // provenance, extracted + validated (§5.7)
  usage: { inputTokens: number; outputTokens: number; costPaise: number };
  promptVersion: number; modelId: string;
}

export interface ModelProvider {   // the §1.4 seam, made literal
  complete(req: ResolvedPrompt): Promise<RawCompletion>;
  embed(texts: string[]): Promise<number[][]>;
}
```

One `ModelProvider` implementation ships at MVP. Switching providers is: implement the interface, run the eval suite (§5.8), flip a config row. The regression suite — not the adapter — is what actually makes switching safe, which is why it exists from week one.

`tier` maps to two configured models: `fast` for intent parsing and S5 assists; `capable` for S1–S3. The mapping lives in config, not code.

---

# 5.4 The Prompt Registry

Prompts are data, versioned, and gated exactly like corpus content — because a prompt change can alter what a learner is told just as surely as a corpus change can.

```sql
CREATE TABLE ai.prompts (
  key          text NOT NULL,          -- 'draft.session', 'explain.concept', ...
  version      int  NOT NULL,
  template     text NOT NULL,          -- with {{variable}} slots
  tier         text NOT NULL CHECK (tier IN ('fast','capable')),
  max_output   int  NOT NULL,
  grounding_required boolean NOT NULL,
  active       boolean NOT NULL DEFAULT false,
  eval_run_id  uuid REFERENCES ai.eval_runs(id),  -- the run that cleared it
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, version)
);
```

**Activation rule:** a prompt version cannot become `active` without a passing `eval_run_id`. This is enforced in the service, so "quick prompt tweak in production" is structurally impossible — the tweak goes through the same gate as everything else.

Registry contents at MVP: `draft.session`, `explain.concept`, `report.parent`, `assist.rationale`, `assist.examples`, `intent.parse`, `refuse.compose`. Seven keys. A prompt library is a smell.

---

# 5.5 The Pipeline as Code

Volume 1 §7.9 draws the pipeline; this is its module decomposition, shown for S2 — the surface with the most moving parts:

```mermaid
sequenceDiagram
    participant L as Learner UI
    participant K as knowledge module
    participant G as ai-gateway
    participant P as Provider
    participant DB as Postgres

    L->>K: explain(conceptSlug, learnerId)
    K->>DB: coverage check (cluster, sub_topic)
    alt not covered
        K-->>L: Refusal (§5.6) — nearest covered topics
    else covered
        K->>DB: hybrid retrieval (§4.3) + edge expansion
        alt retrieval empty
            K-->>L: Refusal — fail closed (I-6)
        else grounded
            K->>G: generate(explain.concept, grounding, level from Twin)
            G->>DB: cache lookup (concept_version, level)
            alt cache hit
                G-->>L: cached explanation + provenance
            else miss
                G->>P: resolved prompt (grounding text inlined)
                P-->>G: completion
                G->>G: provenance validation (§5.7)
                alt validation fails
                    G->>DB: log incident, no retry with same prompt
                    G-->>L: Refusal — "checked answer unavailable"
                else passes
                    G->>DB: cache write + model_calls log
                    G-->>L: explanation + "where this comes from"
                end
            end
        end
    end
```

Two properties worth stating in words. **The refusal paths outnumber the success path** — three ways to decline, one way to answer, which is the fail-closed posture as control flow. And **the learner's level enters as a prompt variable, never as a grounding source** — the Twin shapes *how* something is explained; it can never shape *what is true*.

---

# 5.6 Refusal as a Designed Surface

A refusal is a product screen, not an error. It contains: an honest one-liner ("this is outside what I can answer reliably yet"), the two or three **nearest covered topics** (same cluster, `covered = true`), and — for enrolled learners — "bring it to your next session", which writes a `question_for_instructor` row the coach sees in their session view.

Every refusal is logged: `ai.refusals (learner_id, query_text, matched_cluster, reason ∈ {coverage, empty_retrieval, validation_failed}, occurred_at)`.

**This table is corpus-planning gold.** The most-refused questions *are* the next authoring priorities — demand-driven corpus growth, measured rather than guessed (V1 §7.4's "questions asked most often are the syllabus"). `ops.v_refusal_topics` ranks them weekly.

---

# 5.7 Provenance Validation — What Is Mechanical and What Is Not

Honesty about what the validator proves, because overclaiming here would be ironic.

**Mechanically guaranteed, per response:**
- Generation context contained *only* retrieved published versions (construction: the prompt template has no other knowledge slot).
- The output's `sources` block is non-empty and every ID in it ∈ the grounding bundle (parse + set check).
- Cited versions were `published` at the pinned `corpus_snapshot_id`.
- Responses failing any check are rejected before display (V1 §7.12, row 1).

**Not mechanically guaranteed:** that every *sentence* faithfully reflects its cited source. Sentence-level entailment checking is a research problem, not an MVP component. The compensating controls are (a) the smallest possible generative surface (§5.2), (b) the correctness suite as a release gate (§5.8), and (c) refusal-by-default outside coverage. This is the honest version of "traceable": structurally always, semantically to the strength of the eval evidence.

---

# 5.8 The Correctness Suite

The Evaluation Engine's MVP form (V1 §7.13): a fixed case bank, run as a release gate.

```sql
CREATE TABLE ai.eval_cases (
  id            uuid PRIMARY KEY,
  category      text NOT NULL CHECK (category IN ('correctness','refusal','draft_quality')),
  input         jsonb NOT NULL,        -- question or draft brief
  expected_disposition text NOT NULL CHECK (expected_disposition IN ('answer','refuse')),
  rubric        jsonb NOT NULL,        -- key points that MUST appear / MUST NOT appear
  authored_by   uuid NOT NULL,         -- a coach, not an engineer
  UNIQUE (category, input)
);

CREATE TABLE ai.eval_runs (
  id uuid PRIMARY KEY, trigger text NOT NULL,     -- 'ci','prompt_change','model_change','corpus_change'
  model_id text, prompt_versions jsonb, corpus_snapshot_id uuid,
  passed int, failed int, disposition_errors int, verdict text
        CHECK (verdict IN ('pass','fail')),
  created_at timestamptz DEFAULT now()
);
```

**Grading, in two tiers.** *Disposition* (answer vs refuse) is exact-match automated — an answer where refusal was expected is a hard fail regardless of content quality, matching Volume 1's asymmetry that wrong-confident costs more than wrong-silent. *Content* is checked against the rubric by a judge-model pass **plus a standing human audit: a coach hand-grades a random 15% of every run**, and any human/judge disagreement converts that case to human-graded permanently. The judge assists; it never has final authority — the same principle the whole platform runs on, applied to its own QA.

**Gate policy:** `verdict = fail` on any disposition error or any regression against the previous run blocks: prompt activation, model change, and corpus snapshot promotion. The bank starts at ~60 coach-authored cases (5 per skill dimension) and grows from every incident and every interesting refusal.

---

# 5.9 Cost Model and Controls

The arithmetic behind the ₹25k/month line (§1.2), so the budget is a calculation rather than a hope. Assumed blended pricing for a capable-tier model at current market rates; the config holds actual prices.

| Surface | Volume/month at break-even | Tokens (in/out per call) | Calls hitting the model | Est. ₹/month |
|---|---|---|---|---|
| S1 drafts | ~40 topic-level pairs, regenerated on corpus change ×2 | 12k / 6k | ~80 | ~1,200 |
| S2 explanations | 365 learners × ~10 asks | 4k / 700 | ~15% miss ≈ 550 | ~2,800 |
| S3 parent reports | 365 | 3k / 500 | 365 | ~2,200 |
| S5 authoring assist | active corpus work | 4k / 1.5k | ~600 | ~4,500 |
| Embeddings + intents (fast tier) | — | — | — | ~1,500 |
| **Total** | | | | **≈ ₹12,000** |

Half the envelope, with headroom for prompt experimentation. The controls that keep it there:

- **Per-learner ceiling:** `ops.v_ai_cost_per_learner` (from `ai.model_calls`); alert at ₹100/learner/month, investigation mandatory at ₹150 (V1 §8.5).
- **Monthly circuit breaker:** at 80% of budget, S5 pauses; at 100%, S2 serves cache-or-refuse only and S3 queues. Config rows, not deploys. Teaching (S4, cached S1/S2) is unaffected — **the product's core loop runs at zero marginal AI cost**, which is the design, not a coincidence.
- Every call logged with `cost_paise` at write time; no end-of-month surprises by construction.

---

# 5.10 Guardrails Mapped to Mechanisms

Volume 1 §7.12's failure table, closed out — each row now names the component that enforces it:

| V1 failure | Mechanism here |
|---|---|
| Fabricated convention/meaning | Grounding-only prompt construction + §5.7 validation |
| Confident answer outside coverage | Coverage check → refusal path (§5.5, §5.6) |
| Stale explanation after revision | Snapshot-keyed caches + staleness trigger (§4.5) |
| Contradicting partnership agreements | *Phase 2 — no partnership context exists at MVP; noted, not built* |
| Over-narrow personalisation | Level as prompt variable only; alternatives surfacing is corpus-side (V1 §7.6) |
| Silent regression on model change | Eval gate, `trigger = 'model_change'` (§5.8) |
| Poor drafts → supply collapse | `acceptance` + `edit_ratio` columns (§3.6) → `ops.v_draft_acceptance` weekly |

**Invariants — gateway**
- **I-15:** no module other than `ai-gateway` may hold provider credentials (CI secret-scope check).
- **I-16:** learner-facing prompt keys have `grounding_required = true`; the gateway rejects such requests with an empty bundle.
- **I-17:** no prompt version activates without a passing eval run.
- **I-18:** every model call writes `ai.model_calls` in the same transaction as its cache write.

---
---

# Section 6 – Deal Engine

> *"The deal is the atom of the product. Get its pipeline right and the platform teaches; get it wrong and everything downstream is decoration."*

---

# 6.1 Role and the Two-Mode Split

The Deal Engine produces the playable deals of Volume 1 §5.3. Its single most important design decision resolves a tension left implicit until now: deals must feel generated-to-order, but invariant **I-7 requires every learner-facing decision point to be reviewed content** — and review cannot happen at runtime.

The resolution is two modes with a hard wall between them:

- **Authoring mode** (tooling + worker + humans): briefs → candidate deals → solving → decision-point annotation → two-person review → **publication into pools**.
- **Serving mode** (pure selection): a learner needs practice → an SQL query picks a published deal from the right pool → served. **No generation, no LLM, no unreviewed content, near-zero marginal cost.**

"Personalised practice" is therefore *selection* personalisation — the right reviewed deal for this learner now — not content personalisation. At a corpus of a few hundred deals across twelve dimensions and five difficulty bands, selection gives every learner a distinct path without a single unreviewed sentence reaching them. Runtime generation of novel annotated deals is a Phase 3 question, contingent on the eval evidence, and is deliberately out of MVP scope.

---

# 6.2 Worker Integration: endplay

The Python worker (`bridgeos-deals`, §2.1) wraps **endplay** — the maintained library that bundles Bo Haglund's DDS *and* dealer-style constrained generation behind one API. Nothing Bridge-computational is written by us (V1 §9.8).

Worker endpoints (internal, job-queue driven — the HTTP surface exists only for authoring tools):

| Endpoint / job | In | Out |
|---|---|---|
| `deal.generate` | constraint brief, seed, count | candidate deals (PBN) or `unsatisfiable` |
| `deal.solve` | deal_id | `dd_tricks` 20-cell matrix, par score, par contracts |
| `deal.validate` | deal_id + decision points | consistency report (§6.5 checks) |

`solver_version` (endplay + DDS build) is pinned per analysis row (§4.6); a library upgrade re-solves the published pool as a batch job and diffs the matrices — any changed cell on a published deal is an incident, because it means feedback shown to learners changed.

**Performance reality:** a single-deal DDS solve is ~10–100 ms; generation against beginner-level constraints converges in a handful of attempts. A batch of 500 candidates generates and solves in minutes on the worker's smallest instance. Capacity is a non-issue; it is listed once here so nobody optimises it.

---

# 6.3 Constraint Briefs

A brief is the reproducible recipe for a deal, stored on the row (`deals.constraints`, §3.5):

```json
{
  "brief_version": 1,
  "seed": 84121,
  "dealer": "S", "vul": "None",
  "hands": {
    "S": { "hcp": [15,17], "shape": "balanced" },
    "N": { "hcp": [8,11], "holds": { "spades": {"min_len": 5} } }
  },
  "condition": "hcp(south)>=15 && hcp(south)<=17 && shape(south, any 4333 + any 4432 + any 5332)",
  "pedagogy": {
    "primary_dimension": "notrump-bidding",
    "secondary_dimensions": ["hand-evaluation"],
    "difficulty": 2,
    "intent": "1NT opening with 5-card-major responder; transfer decision"
  }
}
```

`condition` is a dealer-syntax expression executed by endplay; the structured `hands` block is its human-readable mirror, kept so authoring tools can render the brief without parsing dealer syntax. `seed` + brief ⇒ byte-identical regeneration (§4.6). `unsatisfiable` after 50k attempts returns an error to the author — over-constrained briefs are an authoring bug, surfaced immediately, never retried silently.

---

# 6.4 Decision Points: the Knowable Rule, Operationalised

Section 3.5 defined the columns; these are the authoring rules that give them meaning.

**`knowable_best` is set by the author, assisted but never decided by the solver.** The workflow shows the author the DD matrix and the standard line for the level, and the author commits the answer a competent player *at this level, with this information* should choose — citing the concept version that says why. Where `knowable_best ≠ dd_best`, the author must fill `dd_divergence_note` explaining what the table could not know; the Deal Player shows it *after* feedback, labelled as hindsight (V1 §5.3, I-8).

**Consistency checks run at `deal.validate`, and publication is blocked on failure:**

- Every option in `options` is a legal call/card in the recorded position.
- `knowable_best` ∈ `options`; `dd_best` ∈ `options` or explicitly marked `outside_options`.
- `concept_version_id` is `published` and its `cluster` = the point's `dimension` (I-7 tightened).
- If phase = `play`: the scripted line up to this point (§6.8) is legal and consistent with the analysis.
- `difficulty` within ±1 of the deal's band (a hard point on an easy deal confuses calibration).

**Rationale text is corpus, full stop.** `rationale_md` may be drafted via S5 assist, but it enters the same two-reviewer gate as a concept version (I-5 applies via `deals.deal_reviews`, same shape as `ConceptReview`). At beginner level a good rationale is 3–6 sentences: what the choice signals, what a stronger player infers, and the one misconception it usually reflects.

---

# 6.5 The Authoring Workflow

```mermaid
flowchart LR
    B["Author writes brief<br/><i>dimension, difficulty, intent</i>"] --> G["Worker generates<br/>10 candidates + DD analysis"]
    G --> S["Author selects 1–3<br/><i>discards the boring ones</i>"]
    S --> A["Annotate decision points<br/><i>S5 drafts rationale,<br/>author edits, cites concept</i>"]
    A --> V["deal.validate<br/><i>mechanical checks §6.4</i>"]
    V -->|fails| A
    V -->|passes| R["Second reviewer<br/><i>plays the deal cold,<br/>approves or bounces</i>"]
    R -->|approve| P["<b>Published to pool</b><br/><i>dimension × difficulty tags</i>"]
    R -->|bounce| A

    classDef gate fill:#1f2937,stroke:#111827,color:#ffffff
    class V,R gate
```

The second reviewer's instruction is deliberately specific: *play the deal cold before reading the annotations*. A reviewer who reads the rationale first confirms it; one who plays first catches the decision point that is ambiguous at the table — which is the only failure that matters.

**Throughput and budget honesty.** With this tooling, an experienced coach reviews-and-annotates 4–6 deals per hour. The launch pool (§6.7) therefore costs **80–110 coach-hours**, which sits inside the 200–250-hour corpus estimate (V1 §8.6) at roughly a 60/40 split between concept authoring and deal annotation. If concept authoring overruns, deal count is the buffer that flexes — 300 published deals teach; 220 concepts without deals do not.

---

# 6.6 Pools and Serving Selection

A published deal carries `primary_dimension`, `secondary_dimensions[]`, `difficulty (1–5)`, `purpose`. Serving is one query:

```sql
SELECT d.id FROM deals.deals d
WHERE d.status = 'published'
  AND d.primary_dimension = $dim
  AND d.difficulty BETWEEN $lo AND $hi          -- from SkillState mastery band
  AND NOT EXISTS (                              -- not seen in 45 days
    SELECT 1 FROM twin.learner_events e
    WHERE e.learner_id = $learner
      AND e.event_type = 'deal_completed'
      AND (e.payload->>'deal_id')::uuid = d.id
      AND e.occurred_at > now() - interval '45 days')
ORDER BY random() LIMIT 1;
```

**Spaced review needs no separate content** (V1 §5.6): when a dimension comes `due_at`, selection targets deals whose `secondary_dimensions` include it while `primary_dimension` sits at the learner's current level — the earlier concept re-appears *inside* a harder deal, exactly as specified, purely through tagging.

**The diagnostic** is a versioned, frozen set: `diagnostic_set v1` = 15 hand-picked deals, one-plus per dimension, difficulty-graded, reviewed hardest of all. It never rotates mid-cohort-intake — baselines must be comparable (§3.7) — and re-versioning it is a Knowledge-Council-grade decision even at MVP.

**Launch pool targets:** 12 dimensions × difficulties 1–3 × ~8 deals ≈ **300 published deals**, plus the 15-deal diagnostic, plus ~40 session-embedded deals referenced by canonical drafts. Difficulty 4–5 pools fill during Horizon 3 as learners approach them — authoring follows the cohort, not the plan.

---

# 6.7 The Deal Player Contract

The frontend renders from one JSON payload; the worker and app assemble it, the player adds nothing:

```json
{
  "deal_id": "…", "purpose": "practice",
  "hands": { "N": "KQ3.T92.AQJ4.J85", "E": "…", "S": "…", "W": "…" },
  "visible_to_learner": ["S", "dummy_after_lead"],
  "auction": [
    { "seat": "S", "call": "1NT", "explain_ref": "cv_…" },
    { "seat": "W", "call": "Pass" }
  ],
  "scripted_play": [ { "trick": 1, "cards": ["W:H5","N:H2","E:HK","S:HA"] } ],
  "decision_points": [{
    "index": 0, "after": {"phase":"play","trick":2,"seat":"S"},
    "prompt": "Plan the hand. What do you play at trick 2?",
    "options": [
      { "id":"a", "card":"S:S4", "label":"Draw trumps" },
      { "id":"b", "card":"S:D3", "label":"Set up diamonds first" }
    ],
    "knowable_best": "b",
    "rationale_md": "…reviewed text…",
    "dd_divergence_note": null,
    "concept_ref": { "version_id":"cv_…", "author":"A. Padhye" }
  }],
  "continuation": "scripted_main_line"
}
```

Attribution rides in the payload (`concept_ref.author`) — the learner sees whose explanation taught them, which is V1 §6.4's visible-attribution promise landing in the UI.

**Scope control — scripted main line.** After a decision point, play continues along the authored line regardless of the learner's choice; feedback explains the choice, and a wrong pick is annotated ("here is where your line loses the trick") rather than played out. Full branching continuation — actually playing the learner's line to its conclusion — is a Phase 2 enhancement requiring per-branch authored annotation or trusted engine play, either of which breaks the reviewed-content wall at MVP.

> **F-3 — resolved.** Scripted main line for MVP, with a **double-dummy fast-forward**: after a losing choice, advance the learner's own line to the trick where it becomes irrecoverable and show that position. This is computed from the existing analysis, so it introduces no unreviewed content (I-7). D-2 validates whether beginners find the reveal sufficient; branching play remains a Phase 2 question with its own corpus budget.

---

# 6.8 Invariants — Deal Engine

- **I-19:** serving mode contains no generation path — any code route from learner request to unpublished deal content fails CI.
- **I-20:** `knowable_best` is human-committed; no pipeline may write it from `dd_best`.
- **I-21:** a solver upgrade that changes any `dd_tricks` cell on a published deal blocks the upgrade until each affected deal is re-reviewed.
- **I-22:** the active `diagnostic_set` version is immutable while any cohort formed against it has not completed.

# Section 7 – Application Services

> *"The clever parts of this system are Sections 5 and 6. This section is the part that must simply never be wrong: seats, money, calendars, and messages to parents."*

---

# 7.1 Service Design Rules

Four rules govern every service in this section, stated once:

1. **State machines are the API.** Every transition in §3.8's diagrams is a named service method; there is no generic `updateStatus()`. Illegal transitions are unrepresentable, not validated.
2. **Money and state commit together.** Any method touching both an enrolment and a payment does so in one transaction, or compensates explicitly (§7.4).
3. **Every externally-triggered action is idempotent.** Webhooks retry, users double-click, jobs re-run. Idempotency keys are parameters, not afterthoughts.
4. **Every transition emits.** Audit row (G-2), and where a human cares, a notification (§7.6). Silence is a bug class.

---

# 7.2 Cohort Service

Owns the forming machine (§3.8) — the workflow the business lives or dies on.

**Interface (module `cohort`):**

| Method | Transition | Guards |
|---|---|---|
| `createCohort(instructorId, spec)` | → `draft` | instructor `verified`; schedule has 12 sessions; fee = configured programme fee |
| `publishCohort(cohortId)` | `draft → forming` | start_date ≥ 14 days out; listing snapshot generated |
| `reserveSeat(cohortId, learnerId)` | creates `Enrolment(reserved)` | seats available incl. reserved (I-12); learner not already in an overlapping cohort; **minor ⇒ consent current (I-1)** |
| `confirmSeat(orderId)` | `reserved → paid`; 4th paid ⇒ cohort `forming → confirmed` | called only by payment webhook (§7.4) |
| `expireReservations()` | `reserved → expired` | cron, TTL 30 min; seat released |
| `reachStartDate(cohortId)` | `forming → postponed` if paid < 4 | cron at start_date − 48h, so families get two days' notice, not zero |
| `reschedule(cohortId, newDate)` | `postponed → forming` | once only; second failure ⇒ `cancel` |
| `cancelCohort(cohortId, reason)` | `→ cancelled` | triggers full refunds for all `paid` (§7.4); instructor + parents notified with reason |
| `beginTerm(cohortId)` | `confirmed → running` | first session started; **writes CohortCompositionSnapshot (§3.8)** |
| `closeTerm(cohortId)` | `running → completed` | session 12 `completed`; triggers final report + convention-card artefact jobs |

**The postponement path is designed as a retention moment, not an apology.** A `postponed` notice to a paid family offers three one-tap choices: hold my seat for the new date / move me to another forming cohort at the same level / refund me. Holding is the default. The difference between "your class is cancelled" and "your class moves to the 14th — keep my seat?" is measured in learners we do not lose at the moment their enthusiasm peaked (V1 §10.7).

**Timezone rule:** a cohort has exactly one `timezone`; all twelve sessions render in it, and a learner enrolling from another zone sees both times at reservation — confirmed by an explicit "I can attend at this local time" checkbox. Cross-zone confusion is a refund generator; we spend one checkbox to prevent it.

---

# 7.3 Scheduling & Attendance Service

Deliberately thin — the `VideoProvider` seam (§1.4) keeps it that way.

- `generateSessions(cohortId)` — on `confirmed`: twelve rows from the schedule spec; collision check against the instructor's other cohorts.
- `provisionRoom(sessionId)` — T-10min: mints room name and signed JWTs (moderator for the instructor, participant for each enrolled learner, identity-bound for attendance). No allocation, no pool, no concurrency limit.
- `openBreakout(sessionId, tables)` — splits the cohort into two rooms of four for same-deal play, then merges for comparison (V1 §6.3).
- `healthCheck(sessionId)` — T-15min: verifies the videobridge is reachable; failure pages ops and surfaces the standby fallback link to the instructor.
- `startSession / endSession(sessionId)` — driven by Jitsi conference lifecycle events; the room is torn down on end.
- `completeSession(sessionId)` — attendance is already computed from participation records; the instructor answers **one question**: the draft-acceptance rating (§3.6). Framed as feedback on our material, not as admin — *"this is how we know whether the drafts are good enough."*
- `overrideAttendance(sessionId, learnerId, present, note)` — exception path.
- `cancelSession / rescheduleSession` — one make-up slot per term; more than two instructor-initiated reschedules flags the cohort to admin.

**Session 3, 6, 9 and 12 completions are privileged events** — each releases a payout tranche (I-14) and each requires at least one learner present, which closes the payout-gaming hole mechanically.

The full lifecycle, from room provisioning to payout trigger:

```mermaid
sequenceDiagram
    autonumber
    participant CR as cron
    participant SC as scheduling
    participant J as Jitsi (self-hosted)
    participant I as Instructor
    participant L as Learner
    participant CM as commerce

    CR->>SC: T-15min: healthCheck(sessionId)
    CR->>SC: T-10min: provisionRoom(sessionId)
    SC->>SC: mint room_name + signed JWTs
    SC->>I: embedded room, moderator JWT
    SC->>L: embedded room, participant JWT
    Note over L,SC: session_no ≥ 6 → charge 2 gate (I-29)
    I->>J: joins as moderator (in-page)
    J--)SC: conference started → status = live
    L->>J: joins via BridgeOS page, deal player beside
    J--)SC: participant joined → SessionParticipation
    Note over SC: ≥ 15 min cumulative ⇒ present = true
    I->>J: openBreakout — two tables of four (V1 §6.3)
    J--)SC: participant left → duration written
    J--)SC: conference ended → room torn down
    I->>SC: completeSession — one question: draft acceptance
    SC->>CM: session count reached 3N?
    CM->>CM: release payout tranche N (I-14, I-24)
```

Note what the instructor does here: joins, teaches, splits the tables, answers one question. Everything else — provisioning, attendance, payout — is derived from events the platform already observes.

---

# 7.4 Commerce Service

The module where review gates are absolute (§1.3 rule 6).

**Enrolment payment flow:**

```mermaid
sequenceDiagram
    participant L as Learner/Parent UI
    participant C as cohort service
    participant M as commerce service
    participant R as Razorpay

    L->>C: reserveSeat()
    C->>M: createOrder(enrolmentId, 900000)
    M->>R: orders.create(amount, receipt=orderId)
    R-->>L: Checkout (UPI/card/netbanking)
    R--)M: webhook payment.captured (async, retried)
    M->>M: verify signature; idempotency on razorpay_payment_id
    M->>C: confirmSeat(orderId)   -- same transaction as Payment insert
    C-->>L: seat confirmed (+ email)
    Note over M,R: webhook missed? reconciliation cron<br/>polls orders in 'created' > 45 min old
```

**Rules that are policy, encoded:**

**Rules that are policy, encoded:**

- **Installment 2** is scheduled by `chargeInstallmentTwo(orderId)`, queued 7 days before session 6, with reminders at 7/3/1 days. Razorpay standing-instruction mandate is attempted at enrolment; where unavailable, the reminder carries a pay link. Two capture attempts, then `payment_overdue`.
- **Session gate:** the join endpoint checks charge 2 status for session_no ≥ 6 (I-29) and returns the pay screen rather than a room.
- **Split settlement:** each tranche creates a Razorpay Route transfer of 20% of programme value to the instructor. Transfers batch daily; failures alert admin same-day.
- **Refunds:** only `cohort_cancelled` and `pre_start_withdrawal` have API paths. Everything else is admin-console credit with reason text (I-25).
- **Reconciliation (I-13):** nightly, per order, against Razorpay's ledger; any paise of drift opens an incident.
- **No stored card data.** Hosted checkout; we hold gateway IDs and raw webhooks only.

**Invariants — services**
- **I-23:** `confirmSeat` is reachable only from a verified webhook or the reconciliation job — never from a user-facing route.
- **I-24:** every Route transfer references tranche *N* with 3*N* sessions at `completed` (restates I-14 at the integration boundary).
- **I-25:** refund API paths exist only for the two automatic reasons; all else is admin console with reason text.

---

# 7.5 Marketplace & Listings Service

Projections, not logic: `regenerateListing(instructorId | cohortId)` rebuilds the denormalised public row on any source change (profile edit, verification, cohort transition). Search is `pg_trgm` + filters (§3.11).

Two rules with product weight:

- **Ordering is neutral** (V1 §8.8's no-paid-placement): forming cohorts sort by start date, instructors alphabetically within level filters. There is no ranking algorithm to game because there is no ranking algorithm.
- **Listings display outcome facts only when they exist** (V1 §8.8): cohorts taught, completion counts — rendered as "New instructor" below five completed cohorts, never as an empty score.

---

# 7.6 Notification Service

One table, one channel at MVP, strict discipline about volume.

`notify.notifications (user_id, template_key, channel='email', payload, status ∈ {queued, sent, failed}, dedupe_key)` — sent via Resend through `email.send` jobs (§4.7), three retries, failures visible in admin.

**The complete MVP template set — nineteen, and the list is closed:**

| Audience | Templates |
|---|---|
| Learner/Parent | seat_reserved, payment_confirmed, cohort_confirmed, cohort_postponed (3-choice), cohort_cancelled_refund, session_reminder_24h, **session_join_link**, **installment_due_7d**, **installment_due_1d**, **installment_charged**, **session_blocked_payment**, term_completed, monthly_report_ready |
| Instructor | application_received, verification_result, cohort_published, cohort_confirmed, enrolment_received, payout_tranche_released, report_awaiting_approval |

Adding a sixteenth requires deleting one or a written justification — notification sprawl is how platforms train users to ignore them, and the parent channel especially is a trust asset we spend carefully (V1 §6.5's no-nagging rule: note there is **no** "your child hasn't practised" template, deliberately).

WhatsApp is the obvious Phase 2 channel for India; the `channel` column and template abstraction are its seam. Not built now: WhatsApp Business API onboarding is real work with zero MVP payoff.

---

# 7.7 Admin Console

The founder's cockpit for Horizon 2–3, plain server-rendered pages:

- **Instructor verification queue** — application → document/reference check → verify/reject with note (V1 §6.4's manual gate, as a screen).
- **Corpus review queue** — versions and deals `in_review`, two-approval tracking (I-5), diff view against prior version.
- **Cohort board** — every cohort by state; forming cohorts with days-to-start and paid count front and centre (the postponement early-warning view).
- **Report approvals** — S3 narratives awaiting instructor sign-off, with nudge-instructor action.
- **Ops dashboards** — the §4.12 views rendered: draft acceptance, funnel, AI cost, refusal topics, reconciliation status.
- **Incident actions** — suspend user, freeze cohort, resend notification, trigger erasure (§8.6) — every action writing `ops.audit_log` with actor and reason (G-2).

---
---

# Section 8 – Security, Privacy & Child Safety (DPDP)

> *"This platform's users include eleven-year-olds. Every decision in this section is made as if their parents are reading it — because they may."*

---

# 8.1 Threat Model, Sized Honestly

Who would attack this system and what they would want, so controls match reality rather than theatre:

| Adversary | Target | Primary controls |
|---|---|---|
| Opportunistic credential stuffing / scraping | Account takeover, email harvest | Argon2id hashing, rate limits, DB sessions revocable server-side |
| Payment fraudster | Fake enrolments, refund abuse | Hosted checkout, webhook signatures, I-23/I-25, nightly reconciliation |
| Malicious or careless insider | Child PII, instructor material | Least-privilege DB roles, audit log, PII confinement (I-3) |
| A predatory adult | Contact with a minor | **§8.4 — the architecture, not a feature** |
| Ourselves, under commercial pressure | Data misuse drift | Hard commitments in schema: no ad tables, no tracking IDs, no training exports (V1 §11.5) |

Explicitly out of scope at MVP: nation-state anything, DDoS beyond platform defaults (Railway/Neon absorb the ordinary), and bug-bounty programmes. A two-person team defends by minimising surface, not by staffing a SOC.

---

# 8.2 Authentication & Session Architecture

- **Auth.js v5, database sessions** (not JWTs): a session is a row we can revoke instantly — non-negotiable when a guardian withdraws consent (I-1) or an instructor is suspended. Session cookie: `HttpOnly`, `Secure`, `SameSite=Lax`, 30-day idle expiry.
- **Passwords:** Argon2id (memory 64 MiB, iterations 3), minimum length 10, checked against a breached-password list at set time. No composition rules, no forced rotation — both are security theatre the industry has retired.
- **Google OAuth** offered alongside; account linking by verified email only.
- **Minors hold their own credentials.** A guardian consents once at activation (§3.3); thereafter the child logs in independently with their own email and password. The account is **commerce-locked** — a minor cannot enrol, pay, or authorise installment 2; those routes are guardian-only. The guardian retains full visibility of progress and reports, and can revoke the child's sessions instantly (DB sessions).

- **Rate limits** (Postgres-backed, same instance): login 5/min/IP + 10/hour/account; password reset 3/hour; explain-requests (S2) 30/hour/learner (doubles as a cost control).
- **Admin routes** additionally require a TOTP second factor. Two admins exist; both enrol before launch.

> **F-4 — resolved.** All minors hold their own credentials. Guardian consents once at activation; the account is commerce-locked and the guardian retains full visibility and instant session revocation. If the F-2 legal review finds this insufficient under §9 for under-13s, that band falls back to guardian-issued device sessions while 13+ keep their own.

---

# 8.3 Authorisation Model

Role composition (§3.3) enforced at the module-service boundary — route handlers check *authentication*; services check *authorisation*, so an internal caller can never skip a check a route would have applied.

Core policy matrix (excerpt; full table lives in `identity` as code + tests):

| Action | learner | guardian | instructor | admin |
|---|---|---|---|---|
| View own Twin / progress | ✔ | ✔ (linked child) | ✔ (own cohort members, dimension-level only) | ✔ |
| Enrol / pay / refund-request | — | ✔ | — | ✔ |
| View child's report | — | ✔ | author+approve own | ✔ |
| Create cohort / session plan | — | — | ✔ (verified) | ✔ |
| See learner contact details | — | own child | **never** (§8.4) | ✔ |
| Corpus authoring / review | — | — | if contributor | ✔ |
| Erasure trigger | — | ✔ | — | ✔ |

The instructor row's contact-details cell is load-bearing: coaches see first names and learning data, never emails, phones or addresses. All logistics flow through the platform's notification templates. This single rule removes the majority of off-platform-contact risk *mechanically* (§8.4) — and it is also, incidentally, gentle anti-disintermediation that never has to be enforced as policy (V1 §6.9).

---

# 8.4 Child Safety Architecture

Volume 1 §10.9 made commitments; this is each one as a mechanism. The design principle: **no private adult–child channel exists to police, because none exists at all.**

| V1 commitment | Mechanism |
|---|---|
| Verified instructors, no self-service | `verification_status` gate on every teaching action (I-2); manual queue (§7.7) with identity document + two community references recorded |
| No private adult–child channels | **There is no messaging feature at MVP.** Instructor↔cohort communication is session-scoped announcements (visible to all guardians of the cohort); instructor↔parent is templated notifications. A DM feature cannot leak what does not exist |
| Parent-linked accounts, verifiable consent | §3.3 guardianship + consent ledger; activation gate I-1; consent UX in §8.5 |
| No recording of children | **Nothing is recorded at MVP** (§3.9). The Jitsi recording component (Jibri) is deliberately not deployed, so no capture path exists. Stated plainly to guardians at enrolment: *we do not record your child's voice or image.* Phase 2 recording will compose deal-view plus instructor audio only, under separately declinable consent |
| Data minimisation | The child's profile is: first name, DOB, guardianship link, learning events. No photo at MVP, no school, no address. Fields that don't exist can't breach |
| Safeguarding policy + concern route | Public policy page (plain language, founder-signed); "Raise a concern" form on every cohort page → `ops.safety_incidents`, admin-paged same day; instructor suspension is one click and freezes all their cohorts pending review |
| Never train external models on child data | I-27 below; contractually mirrored in the model-provider DPA (no-training flag / zero-retention tier selected at the provider) |

**Session-join safety rail:** the child-scoped session can open the meeting URL only within ±20 minutes of a scheduled session of *their* cohort — a child cannot be invited into an ad-hoc call through the platform, and an instructor cannot schedule one that guardians can't see.

---

# 8.5 DPDP Compliance Map

The Act's obligations for a Data Fiduciary handling children's data, each mapped to an implemented control — the table F-2's legal hour reviews:

| DPDP obligation | Implementation |
|---|---|
| Notice: purpose, categories, rights | Layered notice at signup — one plain-language screen (also in Hindi at MVP) + full policy link; version recorded on the consent row |
| **Verifiable parental consent** (§9(1)) | Guardian account verified by email + **payment-instrument verification** (the ₹-value enrolment itself, per the "small transaction establishes adulthood" pattern) before child activation; consent ledger append-only (§3.3) |
| No tracking / behavioural advertising to children (§9(3)) | No ad systems exist (V1 §11.5); analytics is Plausible, cookieless, no user IDs; **I-26** |
| No processing detrimental to a child | Design-level: no gamification hooks, no engagement notifications, no social graph (V1 §1.8, §6.5) |
| Consent withdrawal as easy as grant | One button in guardian settings; effect: child session revoked ≤ 60s (DB sessions), processing frozen, erasure offered |
| Right to erasure / correction | §8.6 pipeline; correction via guardian settings for profile fields, admin for the rest |
| Breach notification to Board + affected users | §8.8 runbook, 72-hour internal clock (statutory timelines confirmed in F-2 review) |
| Grievance officer | Named on the policy page (founder at MVP), `grievances@` inbox, response SLA 7 days, log in `ops.safety_incidents` |
| Data localisation posture | Neon region **ap-southeast-1 (Singapore)** at MVP — DPDP permits transfer absent a negative list; migration to an Indian region is a Neon project move, not an architecture change (confirm in F-2) |

> **F-5 — resolved.** Payment-instrument verification is the primary method: the enrolment charge is a real transaction from an adult-held instrument, establishing both adulthood and relationship without collecting a document we would then have to defend. Where no payment occurs (scholarship, free trial), a five-minute video call with the guardian precedes activation. Aadhaar-linked verification is explicitly rejected on minimisation grounds. Confirm in the F-2 review.

---

# 8.6 The Erasure Pipeline

§4.8's design, as an operated sequence — target completion ≤ 72 hours, tracked per request in `ops.erasure_requests`:

1. Guardian (or adult user) triggers; identity re-verified (fresh auth + email confirm).
2. Sessions revoked; account → `erased` (tombstone: opaque ID + erasure date only).
3. `identity` PII rows blanked; consent evidence payloads deleted (the *fact* of consent grant/withdrawal dates is retained — legal-basis evidence, per retention table §4.8).
4. Recordings: none exist at MVP (§3.9), so no step is required. When Phase 2 introduces recording, this step deletes or short-circuits retention for any recording featuring the learner.
5. Report snapshots and convention-card artefacts naming the child: deleted.
6. `learner_events` retained, unlinkable (payload PII-free by review rule); financial records retained 7 years under their own legal basis, flagged `subject_erased`.
7. Completion notice to the guardian; request row closed with checklist evidence.

---

# 8.7 Data Boundaries with Third Parties

```mermaid
flowchart TB
    subgraph OURS["Our Postgres — single instance"]
        subgraph PII["identity.* — the only PII"]
            P1["name · email · DOB<br/>guardianship · consent ledger"]
        end
        subgraph OPAQUE["Everything else — opaque user_id only"]
            O1["twin.learner_events"]
            O2["knowledge.* corpus"]
            O3["cohort · scheduling · deals"]
            O4["commerce.* — gateway IDs"]
        end
    end

    subgraph OUT["Leaves our systems"]
        Z["Jitsi (self-hosted)<br/><i>display name, room metadata</i><br/>media never persisted"]
        R["Razorpay<br/><i>guardian name + contact, amounts</i>"]
        E["Resend<br/><i>recipient email, template payload</i>"]
        M["LLM provider<br/><i>corpus text, level band, first name</i><br/>no-retention tier, no training"]
    end

    PII -.->|"severed on erasure (§8.6)"| OPAQUE
    PII --> R
    PII --> E
    OPAQUE --> M
    OPAQUE --> Z

    NEVER["<b>Never leaves:</b> child surname · contact · DOB ·<br/>learning history · instructor material · corpus"]

    classDef pii fill:#1f2937,stroke:#111827,color:#ffffff
    classDef never fill:#f3f4f6,stroke:#9ca3af,color:#374151
    class PII pii
    class NEVER never
```

The dotted edge is the erasure mechanism: PII is deleted and the link severed, leaving learning events that are statistics rather than personal data (§4.8). The diagram is also the compliance answer in one picture — worth having ready for the F-2 review and for any school or federation conversation.

The complete external-data map — everything that leaves our database, and what never does:

| Party | Data sent | Never sent |
|---|---|---|
| LLM provider | Retrieved corpus text, learner **level band** and first name for report tone, deal data | Surname, contact, DOB, guardian identity, free-text child chat history (none exists) |
| Razorpay | Payer (guardian) name/contact, amounts | Child identity beyond "programme for 1 learner" |
| Resend | Recipient email, template payload | Learning data beyond the report the guardian is owed |
| Neon/Railway/Sentry | Infrastructure-inherent | Sentry: PII scrubbing on, request bodies off |
| Plausible | Page paths, aggregate | Any identifier |

**Invariants — security & privacy**
- **I-26:** no third-party script executes on learner-facing pages except Plausible; CSP enforces it (`script-src 'self' plausible.io`).
- **I-27:** no export path from `twin.*`, `identity.*` or corpus tables to any training pipeline; provider calls use the no-retention tier and the DPA's no-training clause.
- **I-28:** every admin action on a minor's data writes an audit row with actor, reason and affected-user tombstone reference — surviving even later erasure of the actor.

---

# 8.8 Incident Response, Two-Person Scale

A runbook that assumes the whole response team is the founder and one engineer, because it is:

- **Severities:** SEV-1 child-safety event or active breach (drop everything, same hour); SEV-2 money wrong or auth compromised (same day); SEV-3 correctness incident — wrong Bridge content shipped (V1 §10.6: fix, publish correction, add eval case); SEV-4 everything else.
- **First moves are pre-authorised:** freeze account/cohort, rotate secrets (all in Railway/Neon config, rotation ≤ 30 min), revoke sessions globally (one DB statement — the DB-sessions dividend), take app read-only (config flag).
- **Breach clock:** discovery timestamped in `ops.incidents`; 72-hour internal deadline for Board + user notification per §8.5 row; template letters drafted *now*, in the calm, not during the incident.
- **Every SEV-1/2 gets a written post-mortem** in the repo within a week — blameless, action-itemed, and the actions become eval cases, invariant tests, or checklist lines. A two-person team cannot afford to learn the same lesson twice.

---

# 8.9 Secrets & Supply Chain, Minimum Honest Set

Secrets in platform config only (Railway/Neon), never in repo — CI secret-scan enforces; quarterly rotation calendar for provider keys; per-environment keys (staging keys cannot touch production money or mail). Dependencies: lockfiles committed, Dependabot weekly, `npm audit`/`pip-audit` in CI failing on high severity in the four gated areas (money, auth, child data, corpus). Docker images pinned by digest for the worker. That is the whole programme — proportionate, and actually maintainable at this size.

# Section 9 – Deployment & Operations

> *"Operations for a two-person team is the art of building a system that mostly runs itself, and tells you loudly when it doesn't."*

---

# 9.1 Environments

Three, and only three:

| Env | Purpose | Data | Infra |
|---|---|---|---|
| **local** | Development | Seeded synthetic (§9.2) | Docker compose: Postgres + worker; provider = mock adapter |
| **staging** | Pre-release verification, eval runs, webhook testing | Synthetic + anonymised corpus snapshot; **never production PII** | Railway (app+worker) + Neon branch; Razorpay test mode |
| **production** | The product | Real | Railway + Neon `ap-southeast-1` (§8.5) |

Neon's branching is the quiet win here: staging is a database branch of production's *schema* (never its data), so migration rehearsal is against the true structure at zero sync effort. A fourth environment appears only when a second engineer makes parallel release trains real.

---

# 9.2 Test & Seed Data Strategy

The gap this section closes: nothing earlier said what the system is *tested against*.

- **Synthetic seed** (checked into repo, deterministic): 12 clusters, 30 published concept versions with edges, 40 published deals with analyses, 4 instructors across verification states, 3 cohorts spanning the state machine (forming / running / completed), 25 learners with generated event histories, and one full guardianship + consent chain including a withdrawal.
- **Machine factories** for the two state machines: property-style tests walk every legal transition and assert every illegal one throws (the I-11/I-12 suite writes itself from §3.8's diagrams).
- **Golden corpus fixture**: one frozen mini-snapshot used by retrieval and gateway tests so eval-adjacent tests are reproducible independent of live corpus churn.
- **Rule:** production data never flows down. Debugging a production issue happens against production with audit-logged admin access (I-28), not by copying a child's data to a laptop.

---

# 9.3 CI/CD Pipeline

One pipeline, trunk-based, deploy-on-green to staging, one-click promote to production:

```mermaid
flowchart LR
    PR["PR opened"] --> ST["Static:<br/>types · lint · boundary rule (§2.4)<br/>secret scan (I-15) · dep audit (§8.9)"]
    ST --> UT["Unit + invariant suite<br/><i>I-1…I-28 as executable tests</i>"]
    UT --> MIG["Migration rehearsal<br/><i>apply + smoke on Neon branch</i>"]
    MIG --> GATE{"Touches gated area?<br/><i>money · auth · child data · corpus path</i>"}
    GATE -->|yes| HR["<b>Human line-review required</b><br/><i>merge blocked without approval</i>"]
    GATE -->|no| MRG
    HR --> MRG["Merge → auto-deploy staging"]
    MRG --> EV{"Prompt/model/corpus<br/>change in diff?"}
    EV -->|yes| EVAL["<b>Eval suite (§5.8)</b><br/>fail = no promote (I-17)"]
    EV -->|no| PROM
    EVAL --> PROM["Manual promote → production<br/><i>founder or engineer, one click</i>"]

    classDef gate fill:#1f2937,stroke:#111827,color:#ffffff
    class HR,EVAL gate
```

Deploys are rolling on Railway; rollback is redeploy-previous-image (≤ 5 min). **Migrations are forward-only and expand-contract**: additive change ships first, code cut-over second, destructive cleanup a release later — the discipline that makes rollback safe without down-migrations, which are a fiction at small teams.

---

# 9.4 Backup, Recovery & Continuity

| Asset | Mechanism | RPO / RTO target |
|---|---|---|
| Postgres | Neon PITR, 7-day window | RPO ≤ 5 min / RTO ≤ 1 h |
| Corpus | Nightly snapshot to object storage (§4.10) — independent of DB vendor | RPO 24 h (plus PITR covers intra-day) |
| Secrets/config | Encrypted export after any change, stored offline by founder | RTO ≤ 30 min re-key |

**Restore is rehearsed, quarterly, for real:** PITR-restore staging from production, run the invariant suite against it, time it, log it in the ops journal. An untested backup is a hope. Continuity worst-cases are pre-decided: Neon regional outage → PITR to alternate region (hours, acceptable); Railway outage → app is stateless, redeploy anywhere Docker runs; LLM provider outage → §5.9 already degrades to cache-and-refuse while **teaching continues at zero AI dependency** — the S4 design paying its dividend.

---

# 9.5 Observability & Alerting

Three layers, all boring: **Sentry** (errors, both services, PII-scrubbed), **platform logs** (structured JSON, `traceId` joining app→job→worker→model_call), **the ops views** (§4.12) rendered in admin.

Paging (founder + engineer phones) is reserved for genuine wake-ups: app down ≥ 5 min · webhook signature failures · reconciliation drift ≥ ₹1 (I-13) · payout failure · SEV-1 safety report filed · disposition error in a production eval run. Everything else — cost creep, refusal spikes, draft-acceptance dips — is the **Monday ops review**: a 30-minute standing pass over the six views, journal note written. At this scale, disciplined weekly beats noisy real-time.

---

# 9.6 Cost Envelope, Reconciled

The ₹50k/month line (§1.2), itemised against real vendor tiers:

| Item | ₹/month |
|---|---|
| Railway (app + worker, modest instances) | ~7,000 |
| Neon (production tier + branches) | ~5,500 |
| Resend, Sentry, Plausible, domain/misc | ~4,500 |
| Jitsi VPS (Hetzner-class) + fallback Zoom licence | ~4,500 → ~7,500 |
| **Infra subtotal** | **~22,000 at MVP (envelope ₹25k); ~39,500 at break-even** |
| AI per §5.9 model | ~12,000 (envelope ₹25k) |
| **Total** | **~34,000 at MVP vs ₹50k budget; ~51,500 at break-even** |

Comfortable headroom at both stages — self-hosting video removes the per-seat cost cliff that a licensed or metered provider would impose at break-even. The pressure point is operational rather than financial: if the videobridge becomes a maintenance burden, 8x8's hosted Jitsi (JaaS) is the same API at a usage price, and LiveKit is the Phase 2 option when selective recording is wanted. The `VideoProvider` seam makes either a configuration decision.

---
---

# Section 10 – Build Order & Engineering Standards

> *"The plan is instructor-first because the strategy is instructor-first. If week 8 arrives and no coach is drafting real sessions in the real product, the build is off-track no matter what the burndown says."*

---

# 10.1 The Sequencing Principle, Restated as a Test

Volume 1 (§6.4) and the founder's directive agree: instructors sign up, create, and become discoverable **before** learners arrive. In build terms that means the corpus tools, Instructor Workspace and public profiles are not "backend first" — they are **product first**, shipped to real coaches mid-build, generating real drafts and real acceptance data while learner surfaces are still under construction.

The test that matters: **by end of week 8, at least five verified instructors have adapted and marked acceptance on drafts for real upcoming Horizon-1-style sessions.** Miss that and weeks 9–16 are building demand for unproven supply.

---

# 10.2 The Three Tracks

Sixteen weeks, three parallel tracks, one engineer + founder + design contractor + the corpus coaches:

- **Track E (engineering)** — the weekly plan below.
- **Track C (corpus)** — coach-authored, already running since Horizon 0 (V1 §9.7): concepts → review → deals → diagnostic set → eval cases. Track E consumes its output from week 3; Track C is the critical path and its weekly output is reviewed in the same Monday session as ops.
- **Track D (design)** — answers §'s UI/UX question structurally. Conventional surfaces (listings, checkout, admin) run 1–2 weeks ahead of their build slot. The three interaction-risk screens get **prototype gates**: clickable prototype tested with 3 coaches / 3 learners *before* the build week, findings allowed to amend schema while amendment is cheap.

| Prototype gate | Tests | Must close by |
|---|---|---|
| D-1 Draft-adapt editor | Do coaches edit in-place or copy-out? Does `edit_ratio` survive real behaviour? (§3.6) | End week 4 |
| D-2 Deal Player | Decision-point flow: game or quiz? Feedback timing, `dd_divergence` reveal (§6.7, F-3) | End week 7 |
| D-3 Session close | Two taps honestly achievable for attendance + acceptance? (§7.3) | End week 6 |

---

# 10.3 The Sixteen Weeks

| Wk | Track E delivers | Gate / milestone |
|---|---|---|
| 1 | Repo, CI skeleton (§9.3), environments, module scaffolding, identity schema + auth core | Pipeline green end-to-end |
| 2 | Roles, guardianship + consent ledger, admin shell, audit log | **Review gate: auth** (human line-review) |
| 3 | Knowledge schema + corpus authoring UI v1; import Track C's first 30 concepts | Coaches authoring *in the product*, not in docs |
| 4 | Edges, coverage, review workflow (I-5), embeddings + hybrid retrieval | **D-1 closes**; retrieval returns correct prerequisite chains on golden fixture |
| 5 | Worker: endplay integration, generate/solve/validate; deal authoring UI | First 20 deals authored through the real pipeline |
| 6 | AI Gateway: adapter, prompt registry, draft cache; **S1 drafting live** | **D-3 closes**; first canonical drafts generated |
| 7 | Instructor Workspace: profile, verification queue, draft-adapt (per D-1), session plans | **D-2 closes** |
| 8 | Public instructor + cohort listings; eval suite v1 running in CI (§5.8) | **★ Instructor-first milestone (§10.1): 5+ coaches drafting real sessions** |
| 9 | Cohort service: forming machine, reservations, timezone rule | State-machine invariant suite green (I-11/I-12) |
| 10 | Commerce: orders, checkout, webhooks, reconciliation job | **Review gate: money**; test-mode end-to-end enrolment |
| 11 | Scheduling, Jitsi deployment + IFrame embed + breakouts, derived attendance, session close (per D-3); tranched payouts (Route) | **Review gate: money II** (payouts) |
| 12 | Deal Player build (per D-2); serving selection (§6.6); Twin event capture + SkillState | First full practice loop on staging |
| 13 | Diagnostic flow (frozen set from Track C); Mastery Engine v1; recommendation events | Diagnostic → seeded Twin → first recommendation, end-to-end |
| 14 | Guardian/child session model (F-4 as decided), child-scoped surfaces, parent view + S3 reports | **Review gate: child data**; DPDP checklist walk (F-2/F-5 outcomes applied) |
| 15 | Notifications (all 15 templates), refusal surface (§5.6), listings polish, erasure pipeline drill | Full **restore + erasure rehearsal** on staging (§9.4, §8.6) |
| 16 | Hardening: invariant sweep I-1→I-28, load sanity, incident-runbook dry run, launch checklist | **Exit gate below** |

Slack is real: weeks 15–16 contain no new capability, which is the buffer. If Track C slips, the flex is deal count (§6.5), never review rigour.

---

# 10.4 Horizon-2 Exit Gate

Volume 1 §9.4's criteria, made mechanically checkable before any paid learner cohort forms:

- Five+ verified instructors; **draft acceptance ≥ 70%** on ≥ 20 real session plans (`ops.v_draft_acceptance`).
- 150+ published concept versions; 250+ published deals; diagnostic set v1 frozen (I-22).
- Eval suite: zero disposition errors on the current bank (§5.8).
- One complete money cycle in production-mode rupees: enrol (both plans) → confirm → sessions 1–3 → tranche 1 payout → installment 2 charge → reconcile to the paise.
- Erasure and restore both rehearsed with logged timings.
- F-1 through F-5 all closed and recorded in the decision log.

---

# 10.5 Engineering Standards

The working rules for AI-assisted development at professional grade — the answer to "vibe coding, responsibly":

- **Trunk-based, small PRs** (< ~400 lines diff preferred); every PR names the modules touched and the invariants affected.
- **The invariant register is the test spec.** I-1…I-28 exist as named tests; a PR that would violate one fails CI before any human looks. New invariants require a test in the same PR that introduces them.
- **AI-generated code is reviewed by generatedness**, not trusted by fluency: gated areas get line-review (§1.3 rule 6); everywhere else, the reviewer's checklist is *behaviour under failure* — what does this do when the webhook retries, the job re-runs, the model times out?
- **No dead flexibility.** Interfaces exist at the named seams (§1.4) and nowhere else; speculative abstraction is deleted in review.
- **Docs live in the repo**: this volume, ADRs for any deviation from it (one page: context, decision, consequence), and the ops journal. A decision not written down was not made.
- **Definition of done**: code + tests + invariant check + audit/notification emission where a state changed + ops view updated if a metric moved.

---

# 10.6 After Week 16

Horizon 3 runs on a different rhythm — weekly releases, the Monday ops review as the steering meeting, and Track C continuing permanently (the corpus is never "done"; V1 §7.14's difficulty-4/5 pools and the most-refused-topics queue (§5.6) set its agenda). Engineering priorities from that point are pulled from the funnel views, not from this document: Volume 2 has done its job when the metrics, not the spec, decide what gets built next.

---

*End of Volume 2.*