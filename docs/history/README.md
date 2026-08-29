# Historical documents

**None of this defines current scope.** The launch-facing source of truth is
[`../product/`](../product/); the decision chain that got us from here to there is
[`../decisions/`](../decisions/).

Kept for background, provenance and the occasional "why did we *not* do X" question.

| Folder | What it was |
|---|---|
| [`founder-book/`](founder-book/) | The original **BridgeOS** vision: a cohort-based product (4–8 person cohorts, fixed 12-session terms, a Knowledge Graph corpus, an AI Gateway, installment billing). `volume-1-product-vision.md` and `volume-2-technical-architecture.md` are the two substantive volumes; `ux-architecture-section-8.md` is a stray journey-design chapter. ADR-001 explains why the codebase went a different way. |
| [`design-exploration/`](design-exploration/) | `specification-audit.md` is a line-by-line UI/UX review of the BridgeOS volumes. `reference/` holds the earlier click-through prototype (`*.dc.html`), its design-system bundle, and an IA shell — all built against the superseded vision. |
| [`proposals/`](proposals/) | `real-deal-play-placement-assessment-plan.md` — a two-stage questionnaire + static-bidding placement design. **Explicitly removed**: the shipped MVP uses a dynamically constructed, rules-correct deal instead. Do not reintroduce a memorisable multiple-choice placement test. |
| [`handoffs/`](handoffs/) | One-off prompts written to hand work to a fresh agent session. `2026-08-mvp-validation-prompt.md` is a validation checklist; its file paths predate this reorg. |
