# Grounded Knowledge Cards Specification

## Purpose
Define how evidence-grounded knowledge-card drafts are generated, reviewed, confirmed and presented accessibly.

## Requirements

### Requirement: Generate a structured draft
The system SHALL use DeepSeek V4 Flash to generate a draft knowledge card from validated, ordered body-text and image-OCR evidence containing a proposed title, one-sentence summary, core knowledge points, category, applicable scenarios and generated tags.

#### Scenario: Generate a complete draft
- **WHEN** validated ordered body-text and OCR evidence completes the knowledge-understanding workflow
- **THEN** the system creates a draft with all required structured fields and records the generation model, prompt version and generation time

### Requirement: Bind every source knowledge point to evidence
Every core knowledge point represented as a claim from the source MUST reference at least one body-text evidence span or image OCR evidence region whose text and locator are deterministically verifiable against the immutable source snapshot.

#### Scenario: Knowledge point has valid evidence
- **WHEN** the system proposes a core knowledge point
- **THEN** it stores one or more typed evidence references containing the quoted text and a stable body locator or verified image identifier, hash and bounding box

#### Scenario: Knowledge point uses image OCR evidence
- **WHEN** a core knowledge point is supported by text localized in a post image
- **THEN** its evidence reference includes the image order, original image hash, OCR text, bounding box, nullable confidence with source, human-verification state and OCR provider/model/version needed to reproduce the review context

#### Scenario: Proposed knowledge point has no valid evidence
- **WHEN** grounding validation cannot verify any evidence span for a proposed knowledge point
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
The system SHALL allow the user to accept or edit the generated title and core knowledge points, review their evidence bindings, and explicitly confirm the card.

#### Scenario: User accepts the draft
- **WHEN** the user verifies the title, knowledge points and evidence bindings and confirms the draft
- **THEN** the system records the reviewer action and requests transition to a confirmed knowledge asset

#### Scenario: User edits a grounded knowledge point
- **WHEN** the user changes the statement of a grounded knowledge point
- **THEN** the system revalidates its evidence binding and prevents confirmed grounded status until at least one valid evidence span supports the revised statement

#### Scenario: User rejects an extraction
- **WHEN** the user marks the extracted content as incorrect
- **THEN** the system retains an auditable failed-review state and does not promote the card to a confirmed asset

### Requirement: Provide an evidence review workbench
The system SHALL provide a review workbench that makes every grounded knowledge point and its body-text or image-OCR evidence inspectable in the same task context before confirmation.

#### Scenario: Review on a desktop viewport
- **WHEN** the user reviews a draft at a 1440px viewport
- **THEN** the interface presents editable knowledge points and source evidence in a coordinated two-pane layout that keeps the current point and supporting body quote or original-image region visibly associated

#### Scenario: Review on a mobile viewport
- **WHEN** the user reviews a draft at a 375px viewport
- **THEN** the interface presents each knowledge point followed by its body quote or image crop, OCR text, confidence availability/source and human-verification control in a readable single-column sequence and keeps the primary confirm action reachable without losing review context

#### Scenario: Inspect image evidence
- **WHEN** the user reviews a knowledge point bound to OCR evidence
- **THEN** the workbench displays the corresponding original image region, OCR original text, confidence value or an explicit “provider did not supply confidence” state, confidence source, human-verification state, image order, OCR provider/model/version and the explicit relationship to that knowledge point

#### Scenario: Human verifies OCR evidence without provider confidence
- **WHEN** the user compares an OCR region with the original image and accepts or corrects it
- **THEN** the system records the human-verification decision and any corrected text separately without fabricating a provider confidence value

#### Scenario: Image evidence cannot be rendered
- **WHEN** the preserved image or referenced region cannot be loaded or verified against its stored hash
- **THEN** the workbench blocks confirmation for affected grounded points and displays a specific evidence-integrity failure

#### Scenario: Inspect provenance types
- **WHEN** a draft contains source-grounded points, AI suggestions and user notes
- **THEN** the interface uses distinct labels and visual treatments so the three provenance types cannot be mistaken for one another

#### Scenario: Confirm a dense draft
- **WHEN** a draft contains multiple knowledge points and evidence spans
- **THEN** the interface preserves the user's review progress, exposes validation errors next to the affected point and does not require restarting the review

### Requirement: Maintain accessible review controls
The system SHALL expose semantic labels, visible keyboard focus and an operable tab order for title editing, point editing, evidence inspection and confirmation.

#### Scenario: Complete review with a keyboard
- **WHEN** the user navigates the review workbench without a pointing device
- **THEN** every editable field, evidence disclosure and primary or destructive action can be reached and operated with a visible focus indicator
