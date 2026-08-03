## MODIFIED Requirements

### Requirement: Recognize localized text in source images
The system SHALL invoke an independent `OcrProvider` for each verified source image and SHALL store localized OCR provenance containing at least `image_id`, `image_order`, `image_hash`, `ocr_text`, `bounding_box`, nullable provider `confidence`, `confidence_source`, `ocr_provider`, `ocr_model` and `ocr_model_version`; OCR regions and any historical `human_verified` values SHALL remain auditable provenance and MUST NOT become individual user-review tasks or confirmation prerequisites.

#### Scenario: OCR succeeds for an image
- **WHEN** the OCR provider returns valid localized Chinese text for a verified source image
- **THEN** the system stores ordered OCR regions using a documented bounding-box coordinate convention and binds every region to that image's identifier and hash without creating one pending human-review task per region

#### Scenario: Provider does not return region confidence
- **WHEN** the selected OCR API does not return a documented region-level confidence value
- **THEN** the system stores `confidence` as `null`, records `confidence_source` as unavailable and does not synthesize a numeric provider confidence or require a user to supply one

#### Scenario: Send an image to the OCR API
- **WHEN** the system invokes Alibaba Cloud Model Studio/DashScope Qwen OCR for a verified source image
- **THEN** it sends the locally verified bytes as a Base64 Data URL, records the provider/model/version and API region, and does not require the provider to fetch the original Xiaohongshu CDN URL

#### Scenario: OCR output is malformed
- **WHEN** OCR output lacks required region coordinates, refers to an unknown image or fails schema validation
- **THEN** the system rejects the affected OCR evidence, records a classified provider failure and does not pass it to Evidence Block construction or knowledge generation

#### Scenario: OCR quality is insufficient
- **WHEN** available provider confidence or deterministic geometry and text checks indicate that OCR quality is insufficient for content needed by the post
- **THEN** the system marks ingestion as failed or incomplete with the affected image and reason and does not guess missing text or create per-region human confirmation work

## ADDED Requirements

### Requirement: Construct integrated Evidence Blocks
The system MUST deterministically construct ordered paragraph-level Evidence Blocks from valid OCR regions, MUST give each block a stable `evidence_id`, and MUST preserve its original merged text, source image identity and ordered contributing OCR-region references.

#### Scenario: Adjacent regions continue one paragraph
- **WHEN** OCR regions on the same image are adjacent in reading order and their normalized distance, text-height or font-size signal, indentation and punctuation indicate continuation
- **THEN** the system merges them into one Evidence Block in deterministic order and preserves every contributing region reference

#### Scenario: A paragraph boundary is detected
- **WHEN** a large normalized gap, terminal punctuation, heading or list marker, or strong layout change indicates a new logical paragraph
- **THEN** the system starts a new Evidence Block instead of exposing either block's individual OCR regions as review items

#### Scenario: A user later revises integrated text
- **WHEN** the user corrects an integrated paragraph during knowledge-card review
- **THEN** the system stores the reviewed paragraph text and review metadata separately and does not overwrite the Evidence Block's original merged text or its OCR-region provenance

### Requirement: Assess Evidence Block semantic reliability
The system SHALL use the configured language model to assess each Evidence Block against available post body text, neighboring blocks and paragraph context, SHALL return a fixed-schema semantic reliability level and reason, and MUST preserve the assessment model, prompt version and time separately from OCR provider confidence.

#### Scenario: Paragraph is semantically consistent
- **WHEN** an Evidence Block is coherent and consistent with the post body and neighboring context
- **THEN** the system records an allowed semantic reliability level, a concise reason and the assessment provenance for that `evidence_id`

#### Scenario: Paragraph is ambiguous or inconsistent
- **WHEN** an Evidence Block appears incomplete, contradictory, context-dependent or semantically implausible
- **THEN** the system records `low` or `unknown` semantic reliability with a reason so the containing knowledge card can present a paragraph-level warning

#### Scenario: OCR provider confidence is unavailable
- **WHEN** a region has no provider-supplied confidence but the model can assess paragraph coherence
- **THEN** the system keeps provider confidence as `null` and records the LLM result only as semantic reliability without fabricating character-recognition accuracy

#### Scenario: Reliability output is invalid
- **WHEN** the model returns an unknown `evidence_id`, an unsupported reliability value or a response that fails the fixed JSON schema
- **THEN** the system records a classified assessment failure and does not silently accept or invent a reliability result
