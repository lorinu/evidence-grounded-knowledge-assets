# Knowledge Asset Management Specification

## Purpose
Define the lifecycle, persistence, indexing consistency and product surfaces for managing personal knowledge assets.

## Requirements

### Requirement: Enforce the knowledge-asset lifecycle
The system SHALL maintain explicit draft, confirmed and failed states, and only a card that passes grounding validation and explicit user confirmation SHALL become a confirmed knowledge asset.

#### Scenario: Newly generated card remains a draft
- **WHEN** AI generation finishes but the user has not confirmed the result
- **THEN** the card remains in draft state and is not represented as a trusted knowledge asset

#### Scenario: Valid card becomes confirmed
- **WHEN** the user confirms a card and all grounded knowledge points pass evidence validation
- **THEN** the system atomically marks the card confirmed and makes it eligible for indexing

#### Scenario: Confirmation validation fails
- **WHEN** the user requests confirmation but a core knowledge point lacks valid evidence
- **THEN** the system leaves the card as a draft and identifies the unsupported knowledge point

### Requirement: Preserve generation and revision provenance
The system MUST preserve the original extracted body text, ordered image records and hashes, OCR regions, nullable provider confidence and its source, historical human-verification decisions, original and reviewed Evidence Block text, semantic reliability assessments, OCR API provider/model/version/region/usage metadata, AI-generated draft, user-confirmed version, generation and assessment model identifiers, prompt versions and relevant timestamps without overwriting earlier provenance.

#### Scenario: User modifies an AI draft
- **WHEN** the user edits a knowledge point or integrated paragraph during card-level confirmation
- **THEN** the system stores the reviewed revision and reviewer metadata separately from the original AI-generated values, Evidence Block text and OCR regions

#### Scenario: Inspect asset provenance
- **WHEN** the user views a confirmed asset
- **THEN** the system can present its source, confirmed knowledge point, effective integrated paragraphs, original evidence, source-image context, OCR and semantic-assessment metadata, and card-level confirmation metadata

#### Scenario: Historical OCR verification data exists
- **WHEN** an asset contains OCR Region `human_verified` values from an earlier workflow
- **THEN** the system preserves them as historical audit metadata but does not represent them as required review completion for the current card

### Requirement: Manage saved cards
The system SHALL allow the user to list, view, edit and delete draft and confirmed cards while preserving lifecycle and evidence rules.

#### Scenario: Edit a confirmed card
- **WHEN** the user edits the title, user notes or grounded knowledge points of a confirmed card
- **THEN** the system creates a revision, revalidates affected evidence bindings and refreshes the search index only after the revision is valid

#### Scenario: Delete a card
- **WHEN** the user confirms deletion of a card
- **THEN** the system removes the card from active storage and all search indexes so it can no longer appear in user-facing results

### Requirement: Keep persistence and indexing consistent
The system MUST avoid exposing a confirmed card in search until its confirmed state and searchable representation are durably stored.

#### Scenario: Indexing succeeds
- **WHEN** a confirmed asset and its searchable representation are stored successfully
- **THEN** the system marks the asset indexed and makes it available to retrieval

#### Scenario: Indexing fails
- **WHEN** creation or refresh of the searchable representation fails
- **THEN** the system retains the confirmed asset, marks indexing as pending or failed, and provides a recoverable retry path without losing provenance

### Requirement: Provide a coherent knowledge-product information architecture
The system SHALL organize collection, pending review, confirmed library, card detail and search into clearly identifiable product surfaces within a consistent application shell.

#### Scenario: Navigate the primary workflow
- **WHEN** the user enters the application
- **THEN** the interface provides clear navigation to the Dashboard, collection entry, pending-review queue, knowledge library and search without requiring the user to scroll through every capability on one page

#### Scenario: Identify pending work
- **WHEN** one or more drafts require confirmation
- **THEN** the Dashboard and review queue expose the pending count and provide a direct path to the next draft

### Requirement: Present a scalable knowledge library
The system SHALL present confirmed assets as scannable knowledge cards with title, summary, category, tags, provenance status and saved or reviewed time, and SHALL support filtering and sorting without obscuring asset status.

#### Scenario: Browse a populated library
- **WHEN** the library contains at least ten representative knowledge assets
- **THEN** the user can scan, filter and open cards without the layout collapsing, excessive empty space or loss of the card's evidence-grounded status

#### Scenario: Open an asset detail
- **WHEN** the user opens a knowledge asset
- **THEN** the detail experience presents the confirmed knowledge, source, evidence, provenance and revision history in a stable hierarchy

### Requirement: Cover core interface states
Every primary product surface MUST define and render loading, empty, populated, error and recoverable retry states appropriate to that surface.

#### Scenario: Open an empty knowledge library
- **WHEN** no confirmed assets exist
- **THEN** the interface explains the next useful action and links to collection or pending review instead of presenting an unexplained blank area

#### Scenario: Data loading fails
- **WHEN** a Dashboard, queue, library or detail request fails
- **THEN** the interface displays a specific error state with a retry action and preserves any safe user input

### Requirement: Maintain a responsive and accessible product shell
The application shell and primary workflows SHALL remain usable at 375px, 768px and 1440px viewport widths and SHALL meet the applicable WCAG 2.2 AA keyboard, focus, contrast and semantic-label expectations for the MVP.

#### Scenario: Resize across target viewports
- **WHEN** the application is rendered at each target viewport
- **THEN** navigation, content hierarchy and primary actions remain visible and operable without unintended horizontal scrolling or overlapping controls
