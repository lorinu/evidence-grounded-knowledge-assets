## MODIFIED Requirements

### Requirement: Generate a structured draft
The system SHALL use DeepSeek V4 Flash to classify validated, ordered body text and Evidence Blocks and generate a content-determined set of typed draft knowledge cards using a fixed JSON contract containing source structure, stable draft identifiers, `card_type`, nullable parent draft identifier, nullable sibling sequence, title, type-appropriate structured content, non-empty provider-scoped evidence aliases in `evidence_ids`, category, applicable scenarios, tags and answer status where applicable; it MUST NOT mechanically create one card per OCR region, Evidence Block, sentence or paragraph.

#### Scenario: Multiple paragraphs support one viewpoint
- **WHEN** multiple Evidence Blocks express context, reasoning or examples that support the same independently meaningful viewpoint
- **THEN** the system generates one complete card or card section that cites all required `evidence_ids` and keeps dependent sentences and examples with the conclusion they explain

#### Scenario: Source contains an overall framework and independent stages
- **WHEN** the validated content contains one overall method and multiple ordered stages that can each guide future action independently
- **THEN** the system generates one `framework` parent draft and ordered `step` child drafts rather than flattening the method into unrelated cards

#### Scenario: Source contains a question collection
- **WHEN** the validated content contains multiple independently practiceable questions
- **THEN** the system generates a `collection` parent and independently retrievable `question` or `qa` children according to source-provided answer evidence

#### Scenario: Source contains one coherent guide
- **WHEN** the validated content serves one task and its parts are not independently useful outside that guide
- **THEN** the system generates one organized `guide` draft rather than splitting it to reach a fixed target count

#### Scenario: Model returns invalid structured output
- **WHEN** the model response fails the fixed JSON schema, uses an unsupported card type, cites an unknown evidence alias, contains an ambiguous or unresolved parent, genuine orphan or cycle, supplies an ungrounded answer, contains an empty required field or duplicates a candidate
- **THEN** the system rejects the complete invalid output with a classified provider-response, JSON, schema, evidence-reference or structure error as applicable and does not create an ungrounded or partial draft set

## ADDED Requirements

### Requirement: Resolve provider evidence aliases before domain validation
For every generation request, the system SHALL assign each allowed Evidence Block a deterministic short alias, SHALL expose only those aliases to the model, and MUST map every returned alias back to its immutable internal evidence ID before domain validation or persistence. The provider adapter MAY normalize only schema-equivalent omissions and a parent reference for which exactly one legal parent exists; it MUST NOT infer or alter user-visible content, card type, evidence selection or answer provenance.

#### Scenario: Resolve a supplied evidence alias
- **WHEN** the model returns an evidence alias that was assigned in the same generation request
- **THEN** the adapter deterministically resolves it to the corresponding internal Evidence Block ID before grounding validation and persistence

#### Scenario: Reject an unknown evidence alias
- **WHEN** the model returns an evidence alias that was not assigned in the same generation request
- **THEN** the system rejects the complete response with an evidence-reference error and persists no generated card set

#### Scenario: Fill a schema-equivalent omission
- **WHEN** the model omits an optional or nullable field whose exact default is defined by the provider response schema
- **THEN** the adapter may apply that default without changing the meaning, evidence or answer provenance of the generated content

#### Scenario: Normalize a uniquely resolvable parent reference
- **WHEN** a child has a malformed parent reference and its card type and returned generation set admit exactly one legal parent
- **THEN** the adapter may bind the child to that parent before domain validation and records no inferred source content

#### Scenario: Reject an ambiguous structural defect
- **WHEN** no legal parent or more than one legal parent could satisfy a malformed parent reference, or the returned hierarchy contains a genuine orphan or cycle
- **THEN** the system rejects the complete response with a structure error rather than guessing or partially persisting the set

#### Scenario: Preserve safe classified diagnostics
- **WHEN** generation fails at the provider, response, JSON, schema, evidence-reference or structure boundary
- **THEN** ingestion preserves the corresponding classified error without exposing the raw provider response or access-bearing source data in user-facing diagnostics

### Requirement: Ground type-specific content
Every framework section, step instruction, guide recommendation, collection item, question text and source-provided answer represented as source knowledge MUST resolve to at least one valid body-text or image-derived Evidence Block, and the system MUST keep AI suggestions outside those source-grounded fields.

#### Scenario: Ground a question-only card
- **WHEN** the system proposes a `question` draft
- **THEN** its complete question text resolves to source evidence and no answer field is presented as grounded content

#### Scenario: Ground a Q&A card
- **WHEN** the system proposes a `qa` draft
- **THEN** the question resolves through non-empty `question_evidence_ids`, the source-provided answer resolves through non-empty `answer_evidence_ids`, and the evidence preserves their source association

#### Scenario: Ground a parent summary
- **WHEN** a framework or collection parent summarizes its children
- **THEN** the parent summary cites evidence supporting the overall framing and child links do not substitute for source evidence

### Requirement: Review one related card set as a task without weakening card-level confirmation
The system SHALL make all cards generated from one source generation set one resumable review task, SHALL keep each card as the final trust and audit unit, SHALL support individual decisions and eligible-card batch confirmation, and MUST NOT require separate approval of Evidence Blocks or contributing OCR regions.

#### Scenario: Open a framework review task
- **WHEN** a source produces one framework and multiple step drafts
- **THEN** the review workbench opens one task containing the parent and ordered children, preserves progress across the set and exposes the decision state of every card

#### Scenario: Review a question without an answer
- **WHEN** a user reviews a `question` draft with `answer_status=not_provided`
- **THEN** the workbench explicitly labels the missing source answer and does not display model-generated answer content

#### Scenario: Review source-provided Q&A
- **WHEN** a user reviews a `qa` draft
- **THEN** the workbench presents question evidence and answer evidence together while preserving the card-level confirm, edit and delete controls

#### Scenario: Batch-confirm eligible cards
- **WHEN** a user requests confirmation of all eligible cards in a review task
- **THEN** the server atomically confirms each selected card that still passes type, hierarchy, evidence-integrity and revision validation and cites no `low` or `unknown` Evidence Block, while writing an independent card decision for every confirmed card

#### Scenario: Exclude a card requiring attention
- **WHEN** one card has an unresolved validation error, stale revision, evidence-integrity failure or `low` or `unknown` semantic reliability
- **THEN** the batch action leaves that card pending, identifies the reason and does not represent it or the complete task as confirmed

#### Scenario: Individually resolve an excluded card
- **WHEN** a user inspects an excluded card, edits it if necessary and explicitly confirms or rejects it
- **THEN** the system records that card's individual decision without changing unresolved siblings

#### Scenario: Batch request is stale
- **WHEN** any selected card or the review task changed after the version displayed to the user
- **THEN** the system rejects the stale batch without partially applying it and asks the user to review the current set

#### Scenario: Record a batch as per-card audit events
- **WHEN** one batch action confirms multiple eligible cards
- **THEN** every included card receives its own reviewer, decision, prior and new revision, timestamp and batch action identifier so its trust history remains independently auditable

#### Scenario: Complete the review task
- **WHEN** every active card in the set has a terminal `confirmed`, `edited_and_confirmed` or `rejected` decision
- **THEN** the system marks the review task completed without converting the group itself into a trusted knowledge asset

#### Scenario: Preserve paragraph and OCR review boundary
- **WHEN** one card cites Evidence Blocks made from many OCR regions
- **THEN** the user reviews effective integrated paragraphs within the card task, may correct a paragraph when needed and is not asked to approve each Evidence Block or OCR region separately
