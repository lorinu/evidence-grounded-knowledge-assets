## MODIFIED Requirements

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
