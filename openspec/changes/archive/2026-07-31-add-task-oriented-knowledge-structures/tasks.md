## 1. Domain Contract and Persistence

- [x] 1.1 Add domain enums and discriminated types for the six generated card types, source-structure classes, answer status, parent relationship, sibling order and type-specific versioned content.
- [x] 1.2 Add schema-level validators for allowed parent-child combinations, maximum hierarchy depth, same-source parents, unique sibling order and question-versus-Q&A answer invariants.
- [x] 1.3 Create forward and rollback SQLite migrations for structural card fields and versioned typed content, including an internal non-generated compatibility representation for historical flat cards.
- [x] 1.4 Update repository writes to persist a validated related card set transactionally and reject cross-source, orphaned, cyclic or partially invalid hierarchies.
- [x] 1.5 Update repository reads and revision mapping to round-trip legacy, parent, child and standalone cards without losing existing evidence, lifecycle or generation provenance.
- [x] 1.6 Add migration and repository tests for fresh databases, historical rows, all six generated types, hierarchy constraints, revision preservation and rollback preconditions.
- [x] 1.7 Add domain types and database migrations for review tasks, stable card membership, per-card decision state, optimistic task version and append-only individual/batch review events.
- [x] 1.8 Add persistence tests proving that a batch action retains independent card decisions, revisions, reviewers and timestamps through a shared batch action identifier.

## 2. Structure Classification and Card Generation

- [x] 2.1 Define and version the new fixed generator JSON schema for source structure, temporary card identifiers, hierarchy, type-specific content, answer status, evidence assessments, deterministic short evidence aliases, general evidence references and separate Q&A question/answer evidence references.
- [x] 2.2 Rewrite the grounded-card prompt to apply the independent-future-use decomposition rule and cover framework, guide, question collection and Q&A collection behavior without a target card count.
- [x] 2.3 Update the DeepSeek adapter to parse the typed response, deterministically map request-scoped evidence aliases back to immutable internal IDs, apply only schema-equivalent defaults and uniquely resolvable parent-reference normalization, and reject unsupported types, unknown aliases, ambiguous or unresolved parents, invalid order, cycles, ungrounded answers and ambiguous Q&A associations.
- [x] 2.4 Update the fake generator with deterministic typed outputs that cover standalone guides, frameworks with steps, question collections and Q&A collections.
- [x] 2.5 Add unit tests proving that question-only generation cannot contain answer text and that Q&A requires source-grounded question and answer evidence.
- [x] 2.6 Add unit tests for over-fragmentation boundaries, dependent context, duplicate body/OCR content, evidence-alias resolution, unknown-alias rejection, uniquely resolvable parent normalization, ambiguous-parent rejection, valid hierarchy and complete-set rejection on any unresolved structural error.

## 3. Ingestion, Grounding and Lifecycle

- [x] 3.1 Update the ingestion workflow to validate and resolve temporary generated identifiers into one durable related card set before any draft is saved.
- [x] 3.2 Extend grounding validation to cover framework sections, steps, guide recommendations, collection framing, question text and source-provided answer text.
- [x] 3.3 Persist related drafts and one pending review task atomically and expose the task identifier, card identifiers and hierarchy in ingestion results without changing the safe source-input boundary.
- [x] 3.4 Extend individual confirmation and revision handling so each card remains an explicit trust unit and confirming one card never confirms unresolved relatives.
- [x] 3.5 Implement explicit parent rejection and deletion behavior that prevents active orphaned cards and supports delete-set or detach-children choices where required.
- [x] 3.6 Implement a server-side eligible-card batch-confirmation transaction that recomputes type, hierarchy, evidence-integrity, semantic-reliability and revision eligibility before writing any decision.
- [x] 3.7 Reject stale or partly ineligible batch requests without partial application and return current per-card exclusion reasons for follow-up review.
- [x] 3.8 Mark a review task completed only after every active member has a terminal confirmed, edited-and-confirmed or rejected decision, and preserve resumable partial progress otherwise.
- [x] 3.9 Add API and workflow tests for partial review, eligible batches, low/unknown-reliability exclusion, validation exclusion, stale batches, per-card audit events, task completion, parent deletion and evidence preservation.
- [x] 3.10 Preserve safe provider, response, JSON, schema, evidence-reference and structure error classifications through ingestion instead of collapsing all provider-boundary failures into a generic generation error.

## 4. Review and Knowledge-Asset UI

- [x] 4.1 Extend web API models and fixtures with review-task status/version, per-card decision/eligibility, exclusion reasons, card type, parent context, ordered children, answer status and type-specific content.
- [x] 4.2 Update the review queue to show one task per source generation set with total, decided, pending and attention-required card counts instead of one item per OCR region or unrelated child.
- [x] 4.3 Update library cards and filters to present typed assets and concise parent context without adding taxonomy-administration controls.
- [x] 4.4 Update card detail to show ordered children for parents and parent/source navigation for children, with distinct question-only and source-provided Q&A presentation.
- [x] 4.5 Update the grouped review workbench with set navigation, individual decisions, anomaly-focused filtering, eligible-card selection, batch confirmation and visible excluded-card reasons.
- [x] 4.6 Implement explicit UI states for stale batches, invalid hierarchy, low or unknown evidence reliability, missing source answer and parent lifecycle choices without offering generated answers or per-OCR-region approval controls.
- [x] 4.7 Add responsive and keyboard-accessible browser tests for grouped review, eligible batch confirmation, excluded-card follow-up, resume-after-partial-review, library and detail at 375px, 768px and 1440px.

## 5. Task-Oriented Retrieval

- [x] 5.1 Extend searchable representations with applicable typed fields and parent title while ensuring question-only cards index no answer content.
- [x] 5.2 Add retrieval intent classification for `task_solving`, `practice` and `general`, plus a validated explicit override that preserves the original query.
- [x] 5.3 Add type-aware ranking so task-solving favors actionable assets, practice favors question and Q&A leaves, and overview queries can return frameworks with ordered-step context.
- [x] 5.4 Add sibling diversification or grouping so one framework or collection cannot crowd all other relevant sources out of the result set.
- [x] 5.5 Extend result contracts and match explanations with card type, answer status, parent context and supporting evidence without using external model knowledge.
- [x] 5.6 Update the search UI with detected-intent display, user override and responsive question/Q&A results, including an explicit no-collected-answer state.
- [x] 5.7 Add retrieval unit and integration tests for resume task solving, direct single-question retrieval, source-provided Q&A, framework overview, excluded drafts and parent-context correctness.

## 6. Golden Examples and Evaluation

- [x] 6.1 Add a versioned synthetic Agent-evaluation fixture with human-authored expected framework, ordered steps and evidence references.
- [x] 6.2 Add a versioned synthetic role-interview question-only fixture with expected collection, question leaves, `not_provided` status and prohibited answer content.
- [x] 6.3 Add a versioned synthetic interview Q&A fixture with expected collection, Q&A leaves, `source_provided` status and separately asserted non-empty question/answer evidence references.
- [x] 6.4 Add a versioned synthetic natural-language resume fixture whose expected result is one organized guide unless an independently usable child is explicitly labeled.
- [x] 6.5 Implement decomposition evaluation reporting exact per-fixture outcomes and aggregate type, parent-link, sibling-order, answer-status and evidence-reference accuracy.
- [x] 6.6 Extend the human-labeled retrieval manifest and evaluator with resume task, interview practice and Agent-evaluation overview queries plus target-leaf recall, parent correctness, type appropriateness, answer-status, diversity and traceability metrics.
- [x] 6.7 Add deterministic regression tests that fail when the fake or mocked-provider outputs diverge from the golden contracts; do not make live-provider execution a completion requirement.
- [x] 6.8 Add a deterministic large-question-collection review fixture proving one set-level task, per-card decisions, eligible batch behavior, exclusion of flagged cards and completion only after all cards reach terminal decisions.
- [x] 6.9 Run a controlled generation-only live-provider smoke over previously acquired Evidence Blocks and record the result only as prompt, evidence-alias, parser and validator compatibility evidence.

## 7. Verification and Release Boundary

- [x] 7.1 Run type checking, linting and the complete unit/integration test suite and resolve all failures attributable to this change.
- [x] 7.2 Run migration tests on a fresh database and a copy containing historical flat cards, verifying that no historical card is falsely represented as newly classified.
- [x] 7.3 Run the versioned decomposition and retrieval evaluation suites and record their exact configuration, fixtures, prompt/schema versions and results.
- [x] 7.4 Enforce the deterministic acceptance gate: four of four exact decomposition fixtures, 100% required target recall at five, 100% parent-context correctness, 100% answer-status correctness, 100% evidence traceability and rejection of every labeled invalid case.
- [x] 7.5 Run responsive browser checks at 375px, 768px and 1440px for collection-to-grouped-review, eligible batch confirmation, flagged-card resolution, hierarchy navigation, task search and practice search.
- [x] 7.6 Update product and technical documentation with the six public card types, retrieval modes, answer-provenance boundary, hierarchy limit, legacy compatibility, deterministic-evaluation scope and explicit non-goals.
- [x] 7.7 Verify that no application log, fixture or artifact contains credentials, raw share messages, access-bearing URLs, real private source data or unsupported claims of live-provider or population-level accuracy.
- [x] 7.8 Record the T-003 diagnosis, bounded fix, controlled compatibility evidence, release-candidate version and remaining browser-closure boundary without representing OCR acquisition or live-source stability as solved.
- [x] 7.9 Using a fresh complete share message entered interactively and not retained in artifacts, run one browser end-to-end closure from page acquisition and OCR through typed generation and pending review-task creation; report an acquisition or OCR failure at its actual stage rather than treating it as recurrence of T-003 knowledge generation.
