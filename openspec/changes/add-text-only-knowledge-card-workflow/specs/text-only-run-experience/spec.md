## ADDED Requirements

### Requirement: Maintain an independent text-only run lifecycle
The system SHALL expose an additive text-only run lifecycle with the stages `queued`, `extracting`, `classifying`, `generating` and the terminal states `completed`, `unsupported` or `failed`, and MUST keep these runs separate from existing OCR workflow runs and review tasks.

#### Scenario: Complete a supported run
- **WHEN** extraction, classification, routing, generation and validation succeed
- **THEN** the run becomes `completed` and exposes its classification and typed card result

#### Scenario: Complete as unsupported
- **WHEN** extraction or classification determines that the source is outside the text-only boundary
- **THEN** the run becomes `unsupported`, retains the specific reason and contains no generated result

#### Scenario: Provider or validation fails
- **WHEN** a required model call or strict response validation fails
- **THEN** the run becomes `failed`, retains any previously committed extraction and classification state, and exposes only a safe classified failure

### Requirement: Persist safe text-only diagnostics
For each run, the system SHALL persist the safe source URL, extracted title, cleaned body, extraction diagnostics, classification type/confidence/reason/source, selected template type/version, final validated result or failure/unsupported reason and relevant timestamps, and MUST NOT persist raw share text, query parameters, access tokens, HTML, images, OCR data or raw provider responses.

#### Scenario: Inspect a completed run
- **WHEN** a user or test retrieves a completed text-only run
- **THEN** the response includes the extracted title/body, classification details, actual template and final typed cards without access-bearing source data

#### Scenario: Inspect a generation failure
- **WHEN** generation fails after classification was committed
- **THEN** the response still exposes the prior classification and safe generation failure while omitting secrets and raw provider output

### Requirement: Expose dedicated text-only APIs
The system SHALL provide endpoints to create and retrieve text-only runs without changing the behavior or response contracts of `/api/ingestions`, card review, library or retrieval APIs.

#### Scenario: Start text-only processing
- **WHEN** the client posts one source input to `/api/text-card-runs`
- **THEN** the server returns the new run identity and begins only the text-only lifecycle

#### Scenario: Poll run progress
- **WHEN** the client retrieves `/api/text-card-runs/:id`
- **THEN** the server returns the current stage and all safe state already committed at that stage

#### Scenario: Use the existing OCR endpoint
- **WHEN** a client continues to post to `/api/ingestions`
- **THEN** the server executes the existing OCR-capable ingestion behavior unchanged

### Requirement: Present a dedicated text-only web experience
The application SHALL provide an additive responsive page for submitting a Xiaohongshu share message or URL and SHALL display text-only processing state, extracted content, classification type/confidence/reason, selected template, final typed cards or the specific unsupported/failure outcome.

#### Scenario: Review classification before or after generation
- **WHEN** classification has been committed
- **THEN** the page can present its type, confidence and reason independently of whether generation is still running, completed or failed

#### Scenario: Display unsupported body text
- **WHEN** a run ends because sufficient direct body text is unavailable
- **THEN** the page states that the current version supports only directly extractable body text and does not offer or imply OCR fallback

#### Scenario: Display completed typed cards
- **WHEN** generation succeeds
- **THEN** the page renders the V1 type-specific fields, source correspondence and hierarchy where applicable without labelling the result reviewed, confirmed or indexed

#### Scenario: Present interview cards without inline source evidence
- **WHEN** a completed result contains an `interview_question_set`
- **THEN** each visible interview item contains only the normalized question and AI-derived assessment focus, while `rawQuestion` and `sourceQuote` remain in the persisted result for backend traceability and are not rendered inside the card

#### Scenario: Use a narrow viewport
- **WHEN** the text-only page is opened at a 375px viewport
- **THEN** submission, progress, classification, source text, unsupported messages and generated cards remain readable and keyboard-operable without horizontal scrolling

### Requirement: Make no-OCR isolation verifiable
The implementation and automated tests MUST demonstrate that a text-only run cannot call Qwen OCR, fake OCR, image capture, image persistence, OCR Region construction, Evidence Block construction or mixed-evidence assembly.

#### Scenario: Run with a throwing OCR spy
- **WHEN** a text-only end-to-end test is executed while every OCR method would throw if called
- **THEN** the run completes or returns unsupported with zero OCR calls

#### Scenario: Audit image storage and OCR records
- **WHEN** a text-only test run finishes
- **THEN** no source-image file, image record, OCR run, OCR Region or Evidence Block attributable to that run exists

#### Scenario: Regress existing OCR behavior
- **WHEN** the complete pre-existing OCR and review regression suite runs after this change
- **THEN** its externally observable behavior remains unchanged

### Requirement: Report deterministic and live verification honestly
The system documentation and evaluation output MUST distinguish implementation/unit evidence, nine-fixture classification and generation results, and time-specific live-source accessibility, and MUST NOT describe one successful audit as stable population-level Xiaohongshu support.

#### Scenario: Publish verification results
- **WHEN** validation results are recorded
- **THEN** they separately report fixture totals, expected/actual classification, template selection, bad-case assertions, OCR call count and current live-access outcomes
