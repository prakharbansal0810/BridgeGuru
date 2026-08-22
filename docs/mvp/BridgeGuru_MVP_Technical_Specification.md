# BridgeGuru MVP Technical Specification

**Status:** Current source of truth
**Companion:** `BridgeGuru_MVP_Product_Vision.md`
**Objective:** Deliver the differentiated learning loop quickly while preserving clean seams for scale.

## 1. Engineering stance

Build a modular monolith around one PostgreSQL database. Do not build distributed infrastructure for a pilot. Scalability means stable domain boundaries, versioned content and append-only learning events—not microservices.

Prioritise, in order:

1. foundational content and deal correctness;
2. placement and instructor adaptation;
3. learner practice and evidence;
4. reliable session operations; and
5. commodity concerns such as payment automation and advanced compliance.

## 2. MVP architecture

- Next.js/TypeScript responsive web application.
- Server routes and domain services in the existing BridgeGuru modular monolith.
- PostgreSQL/Prisma as system of record.
- Background work may begin in-process or in a Postgres-backed queue.
- External video through the existing provider abstraction.
- LLM access only through an internal AI gateway.

### Domain modules

| Module | Responsibility |
|---|---|
| `identity` | Accounts, roles and invitations |
| `teaching` | Classes, flexible membership, sessions and attendance |
| `knowledge` | Versioned concepts, examples, misconceptions and provenance |
| `content` | Lesson drafts, instructor edits, annotations and publishing |
| `bridge` | Cards, deals, legal play, contracts and decision evaluation |
| `placement` | Assessment attempts, scoring and path recommendation |
| `practice` | Assignments, attempts, feedback and replay |
| `learning` | Append-only events, simple mastery projection and recommendations |
| `operations` | Pilot administration, feedback and metrics |

Modules call typed service interfaces. They do not query another module's tables directly.

## 3. Core data model

### Teaching container

Use one `LearningGroup` model with `mode ∈ {one_to_one, pair, cohort}` and no minimum size. A group has instructor memberships, learner memberships, sessions and assigned material. Do not create separate 1:1 and cohort systems.

### Knowledge and content

- `Concept`: stable identity, level, topic and prerequisite links.
- `ConceptVersion`: immutable reviewed explanation and provenance.
- `Example` and `Misconception`: attached to a concept version.
- `Deal`: versioned deal, contract, decision points and authored explanation.
- `LessonDraft`: selected concept versions, generated structure and metadata.
- `LessonRevision`: instructor-authored immutable revision.
- `DraftOutcome`: used/lightly adapted/rewritten/rejected plus optional reason.

Published learner content always pins versions. Instructor drafts may be regenerated; taught material remains reproducible.

### Placement

- `PlacementAttempt`: version, stage, responses, result, confidence and timestamps.
- `PlacementItem`: reviewed rules, bidding or deal-play item.
- `PlacementResult`: indicative level plus recommended starting concepts.

The first stage identifies true beginners. Learners above that threshold complete bidding snapshots and at least one interactive deal. Never infer competitive proficiency from rules trivia alone.

### Learning evidence

Store append-only `LearnerEvent` records for placement, content completion, decisions, feedback, deals, practice, attendance, instructor assessment and recommendations. A simple projection provides concept status (`not_started`, `learning`, `demonstrated`, `needs_review`). Do not build a predictive learner model for MVP.

## 4. Foundational content system

Every concept contains:

- learner objective;
- concise explanation;
- visual or worked example;
- common misconception;
- instructor guidance;
- one or more decision deals;
- prerequisites and next concepts; and
- review status and provenance.

Generation is allowed for lesson structure, examples and instructor-facing suggestions only when grounded in reviewed content. Generated output stores cited concept-version IDs and remains a draft until the instructor accepts it. The learner does not receive unrestricted model-generated Bridge advice.

### Minimum launch corpus

Ship a coherent path, not a large catalogue:

1. table, seats, partnership and objective;
2. suits, ranks, deal and trick-taking;
3. auction, bid, pass, contract and declarer/dummy;
4. following suit and winning a trick;
5. basic scoring orientation;
6. hand evaluation and balanced hands;
7. opening-bid foundations;
8. responses and partnership fit;
9. elementary declarer planning;
10. elementary defence and signals;
11. finesse and basic probability; and
12. supervised complete-hand preparation.

Each module needs reviewed explanations and enough deals to teach, demonstrate, assess and practise without immediate repetition.

## 5. Interactive deal engine

### Required

- Canonical card, suit, rank, seat, contract, trick and deal types.
- Legal-move enforcement including turn order and following suit.
- Deterministic trick winner.
- Scripted/constrained deal construction and versioned authored deals.
- Decision-point evaluation independent of UI.
- Public-state serializer that never reveals hidden hands early.
- Replay from immutable deal plus play log.

### Acceptable simplifications

- No full BBO table or tournament movement.
- No unrestricted opponent AI.
- Scripted main lines and deterministic teaching bots.
- Curated bidding snapshots instead of a complete auction engine.
- Double-dummy analysis only where it improves a teaching explanation.

One deal player must serve placement, live lesson demonstration and independent practice.

## 6. Instructor session builder

Input: group or learner, session objective, proficiency, duration and selected concepts.

Output: objectives, agenda, explanations, demonstration deals, checkpoints, assigned practice and cited source versions.

Instructor actions: edit, annotate, reorder, save, duplicate, mark taught and record draft outcome. Autosave revisions and retain the taught snapshot. Primary metric: proportion of drafts used or lightly adapted.

## 7. Learner experience

### Rules onboarding

Mobile-friendly, progressive and stateful. Each concept uses a short explanation followed by an interaction. Completion feeds placement but is not conflated with proficiency.

### Placement

Versioned assessment sets and deterministic scoring. Return level, confidence, observed strengths/gaps and recommended starting concepts. Allow instructor override with reason.

### Practice

Assignments reference specific deal and concept versions. Record every decision, legal state, feedback, completion and replay. Recommendation policy begins as explicit rules over placement, assignments and recent errors.

## 8. APIs and contracts

Use role-aware endpoints around domain services for content, lesson drafts, placement, deal state/play/replay, practice, learner progress, groups/sessions and pilot metrics. Validate inputs at route boundaries, derive correctness server-side and return public deal state rather than serialized database records.

## 9. AI gateway and evaluation

All model calls use a provider-neutral gateway with:

- task key and prompt version;
- structured input/output schema;
- cited content versions;
- model, latency, token and cost metadata;
- deterministic caching where safe; and
- refusal outside reviewed coverage.

Maintain a fixed evaluation set for lesson-draft accuracy, rule explanations, provenance and unsupported claims. The release gate is corpus correctness, not model novelty.

## 10. Scale without premature infrastructure

- Keep stateless web instances and object-store-ready asset references.
- Index group, session, concept, deal and learner-event access paths.
- Use cursor pagination for event/history views.
- Keep event writes append-only and projections rebuildable.
- Place video, AI, notification and payment providers behind interfaces.
- Add a worker only when synchronous generation or deal analysis affects latency.
- Do not add microservices, Redis, Kafka, Kubernetes or a graph database for MVP.

At pilot scale, correctness and observability dominate throughput.

## 11. Testing and release gates

### Automated

- Unit tests for legal play, trick resolution, placement scoring and recommendations.
- Property tests for deck and play invariants.
- Integration tests for hidden information and assessment progression.
- Content-schema and provenance validation.
- Theme and responsive rendering checks for brand assets.
- End-to-end path: invite → foundations → placement → session → practice → progress.

### Human

- Two trusted instructors review launch concepts and placement items.
- Instructors teach from every launch lesson draft before broad release.
- A beginner completes onboarding without live help.
- An experienced player checks that placement distinguishes rules knowledge from playing skill.

## 12. Observability and pilot metrics

Capture activation, placement completion, class creation, attendance, draft outcome, practice completion, four-week retention, renewal intent, error rate and AI cost. Provide founder-facing views before general analytics infrastructure. No warehouse is required.

## 13. Delivery order

1. Approve content schema and first 10–12 concepts.
2. Complete reusable deal engine and authored deal format.
3. Build rules onboarding and two-stage placement.
4. Build instructor session drafts, editing and draft-outcome capture.
5. Connect flexible groups/sessions to content and video.
6. Build assignments, learner path and simple progress projection.
7. Add pilot dashboards, feedback and operational hardening.
8. Automate payments or expand marketplace only after usage evidence.

## 14. Definition of done

The technical MVP is complete when the full learning loop runs inside BridgeGuru for 1:1 and group teaching; content and deal outcomes are reproducible; instructors can adapt and teach from grounded drafts; learners receive rules onboarding, placement, practice and an explained next step; and the founder can measure whether those experiences create retention and willingness to pay.
