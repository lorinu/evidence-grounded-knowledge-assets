# Grounded Knowledge Cards Specification

## Purpose
Define how evidence-grounded knowledge-card drafts are generated, reviewed, confirmed and presented accessibly.

## Requirements

### Requirement: Generate a structured draft
The system SHALL use DeepSeek V4 Flash to identify topics and generate a content-determined set of draft knowledge cards from validated, ordered body text and Evidence Blocks using a fixed JSON contract containing a title, complete viewpoint, non-empty `evidence_ids`, category, applicable scenarios and tags; it MUST NOT mechanically create one card per OCR region, Evidence Block or sentence.

#### Scenario: Multiple paragraphs support one viewpoint
- **WHEN** multiple Evidence Blocks express context, reasoning or examples that support the same independently meaningful viewpoint
- **THEN** the system generates one complete knowledge-card candidate that cites all required `evidence_ids` and keeps dependent sentences and examples with the conclusion they explain

#### Scenario: Source contains distinct viewpoints
- **WHEN** the validated content contains multiple independently meaningful viewpoints
- **THEN** the system may generate multiple cards according to the content rather than a fixed target count and records the generation model, prompt version and generation time for each candidate

#### Scenario: Model returns invalid aggregation output
- **WHEN** the model response fails the fixed JSON schema, cites unknown Evidence Blocks, contains an empty viewpoint or duplicates a candidate
- **THEN** the system rejects the invalid output with a classified error and does not create an ungrounded draft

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
