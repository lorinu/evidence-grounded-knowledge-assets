## Context

The current ingestion workflow constructs validated body-text and OCR Evidence Blocks, asks one knowledge generator for a flat `knowledge_cards` array, validates evidence references and persists independently reviewable card drafts. The current card contract has one general-purpose viewpoint plus category, tags and suggestions; it cannot represent a framework and its ordered steps, a question collection and its individually retrievable questions, or the provenance difference between a question-only source and a source-provided answer.

The product direction is task-first retrieval. A user should be able to retrieve concrete resume guidance while modifying a resume, retrieve individual interview questions for practice, distinguish question-only material from source-provided Q&A, and move from a leaf result back to its collection, framework and original evidence. Existing evidence integrity, card-level human confirmation, revision provenance, safe ingestion and no-external-knowledge retrieval boundaries remain mandatory.

## Goals / Non-Goals

**Goals:**

- Represent six generated card types: `framework`, `step`, `guide`, `collection`, `question` and `qa`.
- Preserve one parent level and deterministic sibling order for source-derived card sets.
- Make future independent use, not source formatting or length, the decomposition rule.
- Preserve explicit answer provenance and prohibit invented answers for question-only sources.
- Make one related card set a resumable human-review task while retaining independent trust and audit decisions for every card.
- Retrieve useful leaf cards directly while retaining parent and source navigation.
- Make the behavior testable through deterministic synthetic golden decomposition and retrieval examples.
- Extend existing review, library, detail and search surfaces without replacing their information architecture.

**Non-Goals:**

- General graph knowledge bases or arbitrary multi-level ontology construction.
- Manual drag-and-drop hierarchy authoring or user-defined taxonomy administration.
- AI-generated interview answers, answer grading, mock-interview conversation or spaced repetition.
- General visual understanding beyond the existing bounded text OCR workflow.
- OCR acquisition retry behavior, cached OCR-result reuse and recovery from inaccessible source pages.
- Automatic merging of semantically similar cards across different sources.
- A live-provider accuracy or production-stability claim; deterministic and mocked-provider validation remain the acceptance authority, while a controlled live-provider smoke may be used only as adapter-compatibility evidence.

## Decisions

### 1. Use a typed two-level hierarchy

New generation supports six public card types. A parent may be a `framework` or `collection`; a child may be a `step`, `question` or `qa`; a `guide` is standalone in the MVP. Hierarchy depth is limited to one parent plus children. Every child belongs to the same source and generation set as its parent and has a unique sibling sequence.

This covers the known use cases while keeping lifecycle, review and retrieval understandable. An unrestricted graph or recursive tree would add orphan handling, complex editing and ambiguous retrieval context before those capabilities are needed.

### 2. Store structural identity separately from versioned content

`knowledge_cards` will carry structural identity and lifecycle fields such as `card_type`, nullable `parent_card_id` and nullable `sibling_order`. `card_versions` will carry versioned type-specific content, including structured sections, nullable question text, nullable answer text and `answer_status`.

Type-specific validation will enforce:

- `question`: question text required, answer text absent, `answer_status=not_provided`.
- `qa`: question and answer required, `answer_status=source_provided`, with separate non-empty `question_evidence_ids` and `answer_evidence_ids`.
- `framework`: overall framing required and eligible for ordered `step` children.
- `collection`: collection framing required and eligible for `question` or `qa` children.
- `step`: independently actionable statement or guidance required.
- `guide`: one task objective and organized guidance required.

Existing knowledge-point and Evidence Block relations remain the canonical grounding mechanism. Structured content does not bypass evidence links.

Alternative considered: store all new fields in an opaque JSON document. Rejected because answer status, card type, parent links and retrieval filters require queryable constraints, although bounded sections can remain versioned JSON.

### 3. Extend one generation response rather than introduce multiple model calls

The generator will return one fixed JSON object containing:

- source-structure classification and rationale evidence;
- a typed card array with temporary stable identifiers;
- parent temporary identifiers and sibling sequence;
- type-specific content, general card evidence and separate question/answer evidence aliases where applicable;
- existing Evidence Block semantic assessments.

Before the request is sent, the application assigns every allowed Evidence Block a deterministic short alias such as `E0001`. The model sees and returns only these aliases. After parsing, the adapter maps every alias back to the corresponding immutable internal evidence ID. An alias that was not present in the request is an unknown evidence reference and rejects the whole set.

The adapter may normalize only bounded, semantics-preserving response variation before domain validation:

- optional or nullable fields omitted by the model may receive the exact schema default;
- a malformed parent reference may be replaced only when the card type and returned set admit exactly one legal parent;
- user-visible content, card type, evidence selection, answer provenance and ambiguous structure are never inferred or repaired.

The application then validates the entire response, resolves temporary identifiers to durable card IDs and saves the set transactionally. Unknown evidence, ambiguous or unresolved parents, genuine orphans, cycles, unsupported types, duplicate cards or ungrounded answers reject the whole set. A uniquely resolvable parent-reference correction is normalization at the provider boundary and is not treated as acceptance of an invalid domain hierarchy.

Generation failures retain classified safe error categories for provider response, JSON parsing, schema validation, evidence-reference validation and structural validation. Ingestion preserves these categories for diagnosis instead of collapsing them into one generic generation error; raw provider responses and access-bearing source data remain excluded from user-facing diagnostics.

Alternative considered: one LLM call for classification followed by another for decomposition. Deferred because it increases cost, latency and cross-call drift; the versioned golden suite will first determine whether the single-call contract is adequate.

### 4. Treat independent future use as the split criterion

The prompt and validators will not target a card count. A child exists only when it can be independently understood, found, practiced or used. Formatting boundaries are never sufficient reasons to split. Parent summaries require their own evidence and cannot be inferred only from generated child titles.

Question collections are represented at two levels: the parent preserves role, topic and source organization; each question becomes a leaf because the user needs to retrieve and practice it independently. Q&A sources follow the same structure, but every leaf also carries a source-grounded answer.

### 5. Make answer provenance a hard invariant

The only public answer statuses in this change are `not_provided` and `source_provided`. A question-only card contains no answer field. A Q&A card requires evidence for both the question and the source-associated answer. Ambiguous associations do not become Q&A.

This is enforced in the model schema, domain validation, persistence constraints, UI labels, search indexing and golden tests. `ai_generated` is deliberately absent so future answer-generation work cannot silently enter this scope.

### 6. Use card-set review tasks with per-card trust decisions

All cards generated from one source in one generation attempt form one `review_task`. The task is the user's unit of review work and carries `pending`, `in_progress` or `completed` status. Each member card independently carries a review decision of `pending`, `confirmed`, `edited_and_confirmed` or `rejected`. The task becomes `completed` only when every active member has a terminal per-card decision.

The review workbench opens the complete related set, including parent, type, sequence, answer status, effective Evidence Blocks and anomaly indicators. The user can edit, confirm or reject individual cards. The user can also select or invoke “confirm all eligible cards”; the server computes eligibility again and atomically confirms only cards that:

- pass card-type, hierarchy and evidence-integrity validation;
- contain no unresolved validation error;
- cite no Evidence Block with `low` or `unknown` semantic reliability;
- have not been edited since the displayed review-task version.

Ineligible cards remain pending and visibly explain why they require individual attention. An individually reviewed low/unknown-reliability card can still be confirmed after the user inspects its evidence; the batch action cannot bypass that explicit decision.

A batch action is an interaction shortcut, not a group trust state. It writes one independent decision and revision transition for every included card. Confirming a selected batch never silently confirms excluded, hidden, stale or newly added siblings.

Review persistence uses:

- `review_tasks` for source/generation-set identity, task status, timestamps and optimistic version;
- `review_task_cards` for stable task membership and current per-card decision;
- append-only `card_review_events` for card identifier, reviewer, decision, individual-or-batch method, shared batch action identifier where applicable, prior/new revision and timestamp.

The existing card status and revision records remain the authoritative knowledge-asset state. Review-task records coordinate work and provide audit context; they do not replace card-level confirmation.

Deleting a parent with active children requires an explicit hierarchy action: delete the set or detach children while retaining source context. No review or lifecycle operation may create an active orphan accidentally.

### 7. Index leaf content directly and use parents as context

Searchable text will include applicable typed fields, category, tags, grounded content and parent title. Question-only cards index no answer content. Q&A cards index only the stored source-provided answer.

Retrieval derives `task_solving`, `practice` or `general` intent from the query and exposes a user override:

- task solving boosts `guide`, `step`, `framework` and relevant `qa`;
- practice boosts `question` and `qa`;
- general preserves broad relevance.

Leaves are primary retrieval units. Frameworks and guides remain direct results when the query seeks an overview. Result diversification prevents many siblings from one source from occupying the complete result list. Explanations remain grounded in confirmed assets and evidence.

Alternative considered: index only parents and expand children after retrieval. Rejected because it cannot reliably find one interview question or one actionable step inside a broad source.

### 8. Bound UI changes to comprehension and navigation

The existing review, library, detail and search surfaces gain:

- concise card-type labels;
- parent and ordered-child navigation;
- visible answer status;
- question/answer presentation for Q&A;
- detected retrieval intent with an override.

The change does not add a graph canvas, hierarchy editor, generated-answer button, taxonomy administration or a separate practice engine. All additions must work at 375px, 768px and 1440px and preserve existing evidence disclosures.

### 9. Use versioned golden contracts before live-provider evaluation

Four synthetic, non-sensitive source fixtures will define human-authored expected structures:

1. Agent evaluation: one framework plus ordered supported steps.
2. Role interview questions without answers: one collection plus question leaves.
3. Interview questions with answers: one collection plus Q&A leaves.
4. Natural-language resume guidance: one coherent guide unless the fixture explicitly marks an independently useful child.

The evaluator reports exact fixture outcomes and aggregate card-type, parent-link, sibling-order, answer-status and evidence-reference accuracy. Retrieval fixtures cover resume task solving, interview practice and Agent-evaluation overview. These labels are the authority; the model cannot grade itself.

The deterministic implementation acceptance gate requires all four decomposition fixtures to match their complete expected structure, every required retrieval target to appear within the top five results, and 100% parent-context, answer-status and evidence-traceability correctness on the labeled fixture set. These are contract checks over a small synthetic suite, not estimates of live-source or population-level model accuracy.

After deterministic gates pass, a controlled generation-only live-provider smoke may reuse already acquired Evidence Blocks to verify that the current prompt, alias contract, response parser and validator interoperate with the configured provider. Passing this smoke is compatibility evidence only. It does not validate source-page acquisition, OCR retry behavior, decomposition accuracy across live sources or production reliability.

### 10. Migrate historical flat cards without fabricating new provenance

The migration introduces a private compatibility type such as `legacy` for historical rows, which is readable and searchable but never emitted by the new generator. Historical cards are not retroactively labeled as guides or reclassified without a new, explicitly audited generation action.

New hierarchy columns are nullable for legacy rows. Database checks and application validation enforce stricter combinations for newly generated typed cards. Migration tests cover existing data, fresh databases and rollback feasibility.

## Risks / Trade-offs

- [Model over-fragments prose into many cards] → Enforce independent-use rules, exact golden fixtures, duplicate checks and no target card count.
- [Model under-fragments frameworks into one summary] → Require framework fixtures and ordered-stage expectations in the decomposition gate.
- [Question answers are hallucinated or mismatched] → Use a closed answer-status enum, require question and answer evidence and reject ambiguous associations.
- [Parent deletion or partial persistence creates orphans] → Use same-source foreign-key checks, transactional set persistence and explicit parent lifecycle choices.
- [Batch confirmation hides a problematic card] → Recompute eligibility on the server, exclude low/unknown reliability and validation anomalies, show exclusions and require explicit per-card resolution.
- [A stale browser batch-confirms changed cards] → Use review-task/card revision preconditions and reject stale selections without applying a partial batch.
- [One batch action weakens the audit trail] → Write append-only per-card review events with a shared batch action identifier and retain each card's independent revision transition.
- [Many siblings crowd retrieval results] → Add type-aware diversification and measure source diversity alongside target-leaf recall.
- [Intent classification hides relevant results] → Keep `general` behavior and expose a user override with the original query preserved.
- [New schema weakens historical auditability] → Preserve legacy cards with an explicit compatibility representation and do not claim they were generated under the new prompt.
- [Prompt results drift across model versions] → Version the prompt, JSON schema, fixtures and evaluation manifest and store generation provenance.
- [The model copies or mutates long internal evidence IDs] → Expose deterministic short aliases and reject every alias that was not supplied in the request.
- [The model emits a malformed parent reference] → Normalize only when exactly one legal parent exists; reject ambiguous parents, genuine orphans and cycles.
- [A generic workflow error hides the failing contract boundary] → Preserve safe provider, JSON, schema, evidence and structure error categories through ingestion.
- [UI becomes a graph-management product] → Limit the UI to labels, grouped review and navigation; keep authoring and arbitrary reparenting out of scope.

## Migration Plan

1. Add nullable hierarchy and typed-content fields plus database constraints that remain compatible with historical cards.
2. Mark existing rows with the internal legacy compatibility representation without changing their content, evidence, status or generation metadata.
3. Update repository read/write mapping and validate round trips against both legacy and new typed fixtures.
4. Add review-task, membership and append-only per-card review-event persistence without changing historical card confirmation records.
5. Introduce the new generator schema, prompt, deterministic evidence-alias mapping, bounded provider-response normalization and classified generation errors behind a versioned application feature flag or configuration gate.
6. Persist a complete generated set and its review task transactionally only after schema, evidence and hierarchy validation.
7. Add individual and eligible-card batch review APIs with revision preconditions before enabling the grouped review UI.
8. Add typed indexing and retrieval behavior, then rebuild searchable representations for confirmed cards.
9. Enable review, library, detail and search presentation after API contracts and migration tests pass.
10. Run unit, integration, migration, golden decomposition, grouped-review, retrieval and responsive browser checks before making the new generator the default; optionally run a controlled generation-only live-provider compatibility smoke after those deterministic gates pass.

Rollback before new typed assets are created can restore the previous application and rebuild the prior schema from the preserved database backup. After typed assets exist, rollback MUST first export or preserve their complete structured records and MUST NOT flatten them silently into legacy cards.

## Open Questions

- Whether future work should permit user-authored answers for question-only cards; this proposal intentionally leaves them as practice prompts.
- Whether a later evaluation justifies splitting classification and decomposition into separate model calls.
- Whether practice mode later becomes a dedicated workflow with answer hiding, scoring and scheduling; this proposal only defines retrieval and presentation boundaries.
