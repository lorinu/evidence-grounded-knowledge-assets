## ADDED Requirements

### Requirement: Persist typed hierarchical assets
The system SHALL durably store every generated card's type, nullable parent, nullable sibling sequence, type-specific content and answer status with its existing lifecycle, revision, generation and evidence provenance, and MUST enforce hierarchy integrity within a source.

#### Scenario: Persist a parent and ordered children
- **WHEN** a valid related draft set is saved
- **THEN** the system atomically stores the parent before its children, preserves deterministic sibling order and can reload the same hierarchy without loss

#### Scenario: Reject a cross-source parent
- **WHEN** a card attempts to reference a parent belonging to another source
- **THEN** persistence rejects the relationship and leaves no partial hierarchy

#### Scenario: Revise a typed card
- **WHEN** a user edits type-specific grounded content
- **THEN** the system creates a new revision, revalidates affected evidence and retains prior structured content and provenance

#### Scenario: Read a pre-migration flat card
- **WHEN** an existing flat card is loaded after migration
- **THEN** the system preserves its content and lifecycle through an explicit backward-compatibility representation without pretending that historical generation performed the new structure classification

### Requirement: Maintain hierarchy-aware lifecycle behavior
The system MUST prevent lifecycle actions from creating active orphaned assets and SHALL make the effect of confirming, rejecting, editing or deleting a parent or child explicit.

#### Scenario: Confirm one child
- **WHEN** a user confirms a valid child while its parent remains a draft
- **THEN** the child becomes independently indexable and its parent context remains available as draft context without being represented as confirmed knowledge

#### Scenario: Delete a confirmed parent
- **WHEN** a user requests deletion of a confirmed parent that has active children
- **THEN** the interface identifies the children and requires an explicit choice that either deletes the hierarchy or detaches the children while preserving their source context

#### Scenario: Delete one child
- **WHEN** a user deletes one child card
- **THEN** sibling cards remain active, their relative order remains deterministic and the parent no longer presents the deleted child as available knowledge

### Requirement: Persist review tasks and independent card decisions
The system SHALL persist one review task for every source generation set, stable membership for every related card, current per-card decision state and append-only per-card review events; batch interaction metadata MUST supplement rather than replace each card's lifecycle and revision provenance.

#### Scenario: Create a review task with a generated set
- **WHEN** one validated related card set is persisted
- **THEN** the system atomically creates one `pending` review task and one `pending` membership record for every generated card

#### Scenario: Start and resume grouped review
- **WHEN** a user opens or returns to a partially reviewed set
- **THEN** the system exposes `pending`, `in_progress` or `completed` task state and restores each card's current decision and revision without requiring repeated OCR-region review

#### Scenario: Apply an eligible-card batch
- **WHEN** the server validates a current batch selection
- **THEN** it atomically writes a separate card review event and lifecycle transition for each eligible card using one shared batch action identifier

#### Scenario: Batch validation fails
- **WHEN** the batch contains a stale, invalid or ineligible card
- **THEN** the system applies no partial card decisions and returns the current per-card eligibility reasons

#### Scenario: Complete a review task
- **WHEN** every active task member has a terminal card decision
- **THEN** the system marks the task completed and retains all individual and batch review events

#### Scenario: Audit one batch-confirmed card
- **WHEN** an auditor inspects a card that was confirmed through a batch action
- **THEN** the system can show that card's evidence, reviewer, decision, prior and new revision, timestamp, review-task identifier, batch method and shared batch action identifier independently of its siblings

### Requirement: Present typed hierarchy within existing product surfaces
The review queue, grouped review workbench, knowledge library and card detail surfaces SHALL display typed and hierarchical assets without introducing a separate taxonomy-management or graph-authoring product in this change.

#### Scenario: Browse a mixed library
- **WHEN** confirmed framework, step, guide, collection, question and Q&A assets exist
- **THEN** library cards expose a concise type label and parent context while retaining existing category, tags, provenance and time information

#### Scenario: Browse pending review tasks
- **WHEN** one or more source generation sets still contain pending cards
- **THEN** the review queue shows one task per set with decided, pending and attention-required counts instead of one unrelated queue item per OCR region

#### Scenario: Review a large question collection
- **WHEN** one review task contains a collection and many question or Q&A children
- **THEN** the workbench supports set navigation, anomaly-focused filtering, individual decisions and eligible-card batch confirmation without hiding excluded cards

#### Scenario: Open a parent asset
- **WHEN** a user opens a framework or collection
- **THEN** the detail view presents its ordered active children and allows navigation to each child

#### Scenario: Open a child asset
- **WHEN** a user opens a step, question or Q&A card
- **THEN** the detail view presents its parent and source navigation without requiring a graph visualization

#### Scenario: Use typed hierarchy on target viewports
- **WHEN** review, library or detail is rendered at 375px, 768px or 1440px
- **THEN** type labels, parent navigation, ordered children, answer status and evidence disclosures remain readable and operable without unintended horizontal scrolling

### Requirement: Bound the initial UI scope
The MVP UI SHALL support reviewing, browsing and navigating generated hierarchies and answer provenance, and MUST NOT imply support for manual hierarchy authoring, arbitrary drag-and-drop reparenting, generated interview answers, spaced repetition scheduling or user-defined taxonomy administration.

#### Scenario: User views a question-only card
- **WHEN** a question has no source-provided answer
- **THEN** the UI offers question inspection and source navigation without an action that silently generates an answer

#### Scenario: User views hierarchy controls
- **WHEN** a related card set is displayed
- **THEN** the UI provides only the lifecycle and navigation controls required by this change and does not expose unsupported graph-editing affordances
