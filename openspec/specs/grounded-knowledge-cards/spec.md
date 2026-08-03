# Grounded Knowledge Cards Specification

## Purpose
Define how evidence-grounded knowledge-card drafts are generated, reviewed, confirmed and presented accessibly.

## Requirements

### Requirement: Generate a structured draft
The system SHALL use DeepSeek V4 Flash to classify validated, ordered body text and Evidence Blocks and generate a content-determined set of typed draft knowledge cards using a fixed JSON contract containing source structure, stable draft identifiers, `card_type`, nullable parent draft identifier, nullable sibling sequence, title, type-appropriate structured content, non-empty provider-scoped evidence aliases in `evidence_ids`, category, applicable scenarios, tags and answer status where applicable; it MUST NOT mechanically create one card per OCR region, Evidence Block, sentence or paragraph.

#### Scenario: Multiple paragraphs support one viewpoint
- **WHEN** multiple Evidence Blocks express context, reasoning or examples that support the same independently meaningful viewpoint
- **THEN** the system generates one complete card or card section that cites all required `evidence_ids` and keeps dependent sentences and examples with the conclusion they explain

#### Scenario: Source contains distinct viewpoints
- **WHEN** the validated content contains multiple independently meaningful viewpoints
- **THEN** the system may generate multiple cards according to the content rather than a fixed target count and records the generation model, prompt version and generation time for each candidate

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

### Requirement: Bind every source knowledge point to evidence
Every core knowledge point represented as a claim from the source MUST reference at least one stable Evidence Block whose effective integrated text and locator are deterministically resolvable to immutable body-text spans or OCR regions and source images.

#### Scenario: Knowledge point has valid integrated evidence
- **WHEN** the system proposes a core knowledge point
- **THEN** it stores one or more `evidence_ids` that resolve to the original integrated paragraph, any reviewed paragraph revision, and the underlying source locators

#### Scenario: Knowledge point uses image-derived integrated evidence
- **WHEN** a core knowledge point is supported by an Evidence Block built from image OCR
- **THEN** its evidence context resolves the source image order and hash, original block text, contributing OCR text and bounding boxes, provider confidence metadata if available, and OCR provider/model/version without requiring per-region human verification

#### Scenario: Proposed knowledge point has no valid evidence
- **WHEN** grounding validation cannot resolve any cited Evidence Block or source span for a proposed knowledge point
- **THEN** the system excludes the point from source-grounded knowledge or explicitly reclassifies it as an AI suggestion

### Requirement: Separate information provenance
The system MUST distinguish source-grounded knowledge, AI-generated suggestions and user-authored notes in both storage and presentation.

#### Scenario: AI infers an applicable scenario
- **WHEN** an applicable scenario is useful but is not explicitly supported as an author claim
- **THEN** the system labels it as an AI suggestion and does not present it as source-grounded knowledge

#### Scenario: User adds an interpretation
- **WHEN** the user records an idea that extends beyond the source
- **THEN** the system stores it as a user note and does not attach source-grounded status without evidence

### Requirement: Require human confirmation
The system SHALL make one knowledge card and its cited integrated paragraphs the unit of human review, SHALL allow the user to confirm, edit or delete that card, and MUST NOT require separate confirmation of each contributing OCR region.

#### Scenario: User accepts the card and integrated paragraphs
- **WHEN** the user reviews the knowledge point, all cited effective Evidence Block text, reliability warnings and available source-image context and confirms the card once
- **THEN** the system records the card-level reviewer action and requests transition to a confirmed knowledge asset regardless of the number or `human_verified` state of contributing OCR regions

#### Scenario: User edits a grounded knowledge point
- **WHEN** the user changes the statement of a grounded knowledge point
- **THEN** the system revalidates its Evidence Block bindings and prevents confirmed grounded status until at least one valid integrated paragraph supports the revised statement

#### Scenario: User edits an integrated paragraph
- **WHEN** the user corrects or consolidates a cited integrated paragraph
- **THEN** the system stores a separate reviewed paragraph revision, retains the original Evidence Block and OCR provenance, and revalidates affected knowledge points before confirmation

#### Scenario: User deletes a candidate
- **WHEN** the user deletes a knowledge-card candidate during review
- **THEN** the system removes it from pending review without deleting shared source data, Evidence Blocks or OCR regions

### Requirement: Provide an evidence review workbench
The system SHALL provide a review workbench that presents each knowledge card's distilled knowledge point, cited integrated paragraphs, semantic reliability and source-image context in one task context, with card-level confirm, edit and delete controls and no required per-OCR-region verification controls.

#### Scenario: Review on a desktop viewport
- **WHEN** the user reviews a draft at a 1440px viewport
- **THEN** the interface presents the editable knowledge point and corresponding integrated paragraphs in a coordinated layout that keeps each `evidence_id` and its source image visibly associated

#### Scenario: Review on a mobile viewport
- **WHEN** the user reviews a draft at a 375px viewport
- **THEN** the interface presents the knowledge point followed by its integrated paragraphs, reliability warnings and expandable source images in a readable single-column sequence and keeps the card-level actions reachable

#### Scenario: Inspect image-derived integrated evidence
- **WHEN** the user reviews a knowledge point bound to an image-derived Evidence Block
- **THEN** the workbench displays the integrated paragraph, its semantic reliability and reason, image order and corresponding source image while keeping OCR provider confidence clearly distinct and treating contributing OCR regions as optional diagnostic detail

#### Scenario: One card cites many OCR regions
- **WHEN** a knowledge card's Evidence Blocks resolve to many contributing OCR regions
- **THEN** the workbench creates one card-level review task and does not require one click, checkbox or decision for each OCR region

#### Scenario: Semantic reliability is low or unknown
- **WHEN** a cited Evidence Block has `low` or `unknown` semantic reliability
- **THEN** the workbench displays a paragraph-level warning and allows the user to review the source image, revise the integrated paragraph, confirm the whole card or delete it without splitting the paragraph back into region-level tasks

#### Scenario: Evidence integrity fails
- **WHEN** a cited Evidence Block, source locator, preserved image or stored image hash cannot be resolved or verified
- **THEN** the workbench blocks card confirmation and displays a specific evidence-integrity failure

#### Scenario: Inspect provenance types
- **WHEN** a draft contains source-grounded points, AI suggestions and user notes
- **THEN** the interface uses distinct labels and visual treatments so the three provenance types cannot be mistaken for one another

#### Scenario: Confirm a dense draft
- **WHEN** a draft cites multiple integrated paragraphs
- **THEN** the interface preserves the user's card-level review progress, exposes validation errors next to the affected paragraph and does not require restarting or individually approving its OCR regions

### Requirement: Maintain accessible review controls
The system SHALL expose semantic labels, visible keyboard focus and an operable tab order for title editing, point editing, evidence inspection and confirmation.

#### Scenario: Complete review with a keyboard
- **WHEN** the user navigates the review workbench without a pointing device
- **THEN** every editable field, evidence disclosure and primary or destructive action can be reached and operated with a visible focus indicator
