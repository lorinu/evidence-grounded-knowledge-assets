# Text Content Ingestion Specification

## Purpose
Define secure Xiaohongshu text-and-image ingestion, bounded OCR processing and provenance-preserving evidence construction.

## Requirements

### Requirement: Submit one supported source
The system SHALL allow the user to submit either one pure Xiaohongshu URL or one complete Xiaohongshu share message at a time, SHALL deterministically extract exactly one unique supported Xiaohongshu HTTPS URL on the server, and SHALL reject missing, ambiguous or unsupported source input before remote acquisition.

#### Scenario: Submit a pure supported URL
- **WHEN** the user submits a valid Xiaohongshu HTTPS URL without surrounding share text
- **THEN** the system preserves the complete URL for acquisition and creates an ingestion job for that single source

#### Scenario: Submit a complete share message
- **WHEN** the user submits text containing a title, sequence number, emoji, share code or other surrounding content and exactly one supported Xiaohongshu HTTPS URL
- **THEN** the system extracts the URL, preserves its path and complete query string for acquisition, and creates one ingestion job without requiring the user to edit the share message

#### Scenario: Submit a Xiaohongshu short link
- **WHEN** the user submits a pure or embedded HTTPS URL on an allowed Xiaohongshu short-link host
- **THEN** the system extracts the short link and passes it to the existing bounded redirect and destination-validation workflow

#### Scenario: Ignore adjacent share punctuation
- **WHEN** a supported URL in share text is immediately followed by ordinary sentence or bracket punctuation that is not part of the URL
- **THEN** the system removes only that adjacent punctuation and preserves all valid URL path and query characters

#### Scenario: Reject input without a URL
- **WHEN** the submitted text contains no HTTPS URL
- **THEN** the system rejects the input without remote access and explains that no Xiaohongshu link was found

#### Scenario: Reject an unsupported source
- **WHEN** the submitted text contains URLs but none belong to the supported Xiaohongshu source allowlist
- **THEN** the system rejects the submission without fetching or storing remote content and explains that the source is unsupported

#### Scenario: Reject multiple supported sources
- **WHEN** the submitted text contains more than one distinct supported Xiaohongshu URL
- **THEN** the system rejects the input without remote access and asks the user to submit one source at a time

### Requirement: Extract body text, ordered images and provenance
The system SHALL safely extract the available title, body, author, canonical source URL and ordered post images from an ordinary Xiaohongshu share URL, SHALL preserve the extracted source snapshot and image fingerprints, and SHALL record when and from where the content was obtained.

#### Scenario: Extract available post text
- **WHEN** a supported source exposes body text
- **THEN** the system stores the extracted text, available source metadata, canonical URL, extraction timestamp and a content fingerprint

#### Scenario: Extract ordered post images
- **WHEN** a supported source contains one or more accessible post images
- **THEN** the system stores their declared order, stable image identifiers, verified image hashes, acquisition metadata and durable authorized image references

#### Scenario: Preserve source ordering
- **WHEN** the extractor produces multiple text blocks or images
- **THEN** the system preserves deterministic source order and assigns stable locators that can be referenced by typed evidence

### Requirement: Recognize localized text in source images
The system SHALL invoke an independent `OcrProvider` for each verified source image and SHALL store localized OCR evidence containing at least `image_id`, `image_order`, `image_hash`, `ocr_text`, `bounding_box`, nullable `confidence`, `confidence_source`, `human_verified`, `ocr_provider`, `ocr_model` and `ocr_model_version`.

#### Scenario: OCR succeeds for an image
- **WHEN** the OCR provider returns valid localized Chinese text for a verified source image
- **THEN** the system stores ordered OCR regions using a documented bounding-box coordinate convention and binds every region to that image's identifier and hash

#### Scenario: Provider does not return region confidence
- **WHEN** the selected OCR API does not return a documented region-level confidence value
- **THEN** the system stores `confidence` as `null`, records `confidence_source` as unavailable, initializes `human_verified` as false and does not synthesize or guess a numeric confidence

#### Scenario: Send an image to the OCR API
- **WHEN** the system invokes Alibaba Cloud Model Studio/DashScope Qwen OCR for a verified source image
- **THEN** it sends the locally verified bytes as a Base64 Data URL, records the provider/model/version and API region, and does not require the provider to fetch the original Xiaohongshu CDN URL

#### Scenario: OCR output is malformed
- **WHEN** OCR output lacks required region coordinates, refers to an unknown image or fails schema validation
- **THEN** the system rejects the affected OCR evidence, records a classified provider failure and does not pass it to knowledge generation

#### Scenario: OCR quality is insufficient
- **WHEN** available provider confidence, deterministic geometry/text checks or human review indicate that OCR quality is insufficient for content needed by the post
- **THEN** the system marks ingestion as failed or incomplete with the affected image and reason and does not guess missing text

### Requirement: Preserve OCR API privacy and cost provenance
The system MUST exclude API credentials and Base64 image payloads from logs and MUST record sufficient non-secret metadata to audit OCR latency, token usage, cost and provider failures.

#### Scenario: OCR API call completes
- **WHEN** a Qwen OCR request succeeds or fails
- **THEN** the system records request time, provider, model/version, API region, latency, available usage/cost data and classified outcome without logging credentials or Base64 image bytes

### Requirement: Deduplicate and order extracted text
The system MUST deterministically normalize, deduplicate and order body text and OCR text before evidence construction while retaining provenance for every surviving segment.

#### Scenario: Body and image repeat the same text
- **WHEN** equivalent text appears in the post body and one or more OCR regions
- **THEN** the system avoids presenting duplicate knowledge input while preserving references to all verified source locations

#### Scenario: Multiple images contain sequential text
- **WHEN** useful text spans multiple post images
- **THEN** the system orders OCR evidence by `image_order` and then by deterministic region reading order

### Requirement: Validate mixed-evidence sufficiency
The system MUST validate that body-text evidence, image OCR evidence or their combination is sufficient before knowledge generation and MUST NOT create a knowledge-card draft from missing, inaccessible or insufficient evidence.

#### Scenario: Mixed evidence is sufficient
- **WHEN** body text, image OCR text or both pass the configured sufficiency checks
- **THEN** the system marks the source ready for knowledge understanding

#### Scenario: Evidence is unavailable or insufficient
- **WHEN** the page or required images cannot be accessed, or available text and OCR evidence do not pass sufficiency checks
- **THEN** the system marks ingestion as failed with an actionable reason and does not invoke knowledge-card generation

### Requirement: Enforce the bounded OCR MVP boundary
The system SHALL use source images only for OCR text recognition and text-region localization and MUST NOT perform general visual understanding, object interpretation, chart reasoning, audio transcription or video understanding in the MVP.

#### Scenario: Post knowledge exists in image text
- **WHEN** a submitted post provides insufficient body text but its useful content is accessible as readable text in ordered images
- **THEN** the system runs OCR and can continue using verified localized OCR evidence

#### Scenario: Meaning depends on non-text visual interpretation
- **WHEN** useful knowledge requires interpreting objects, diagrams, charts, video or audio rather than reading localized image text
- **THEN** the system reports that the content is outside the bounded OCR MVP instead of inferring a meaning

### Requirement: Constrain remote fetching
The system MUST validate the destination of page and image requests and every redirect, MUST prevent requests to loopback, private-network, link-local, `198.18.0.0/15` or otherwise disallowed destinations, and MUST NOT weaken these rules to accommodate a proxy or TUN environment.

#### Scenario: Share URL redirects to an allowed public destination
- **WHEN** a supported share URL redirects only to approved public source hosts
- **THEN** the system follows the bounded redirect chain and records the final canonical URL

#### Scenario: Share URL redirects to a disallowed destination
- **WHEN** any redirect resolves to a private address or a host outside the source allowlist
- **THEN** the system terminates the request and records a safe extraction failure without exposing internal network details

#### Scenario: TUN DNS returns a synthetic benchmark address
- **WHEN** a page or image hostname resolves to `198.18.0.0/15` in the application fetch path
- **THEN** the system blocks the request unless it uses a separately validated trusted-proxy mechanism that preserves hostname and redirect authorization without treating the synthetic address as a safe public destination

### Requirement: Provide a mobile-first collection experience
The system SHALL provide a focused, responsive text-oriented submission experience that accepts a complete Xiaohongshu share message or pure link and supports the user's primary journey from a mobile Xiaohongshu share action without requiring manual URL extraction or knowledge-management configuration.

#### Scenario: Submit from a narrow mobile viewport
- **WHEN** the user opens the collection experience at a 375px viewport
- **THEN** the share-content field, primary action and support-boundary explanation remain readable and operable without horizontal scrolling

#### Scenario: Paste a complete share message
- **WHEN** the user pastes ordinary Xiaohongshu share text into the collection field
- **THEN** browser URL-only constraint validation does not block submission and the interface identifies the accepted input as "Xiaohongshu share content or link"

#### Scenario: Submission is processing
- **WHEN** the user submits supported share content and processing has not completed
- **THEN** the interface presents a visible processing state, prevents accidental duplicate submission and reports progress through link extraction, page access, image acquisition, OCR, evidence construction and card generation

#### Scenario: Input validation fails
- **WHEN** the submitted content contains no supported URL, an unsupported source or multiple distinct supported URLs
- **THEN** the interface preserves the text locally for correction, presents the specific validation reason and does not imply that remote processing started

#### Scenario: Remote processing fails
- **WHEN** ingestion fails because the page or image is inaccessible, OCR quality is insufficient or content is outside the bounded OCR boundary
- **THEN** the interface preserves the submitted text locally, presents the actionable failure reason and provides a clear retry or return path

### Requirement: Protect ephemeral share input and access parameters
The system MUST treat raw share text and access-bearing query parameters as ephemeral acquisition data, MUST NOT record them in application logs, telemetry or persisted workflow/source records, and SHALL persist only a normalized source identity with query and fragment removed.

#### Scenario: Extract an access-bearing URL
- **WHEN** the unique supported URL contains query parameters such as `xsec_token`, `xsec_source` or other share-access values
- **THEN** the system retains the complete URL in memory through page acquisition but stores only the normalized source scheme, host and path or the verified query-free canonical URL

#### Scenario: Record a validation failure
- **WHEN** share-input parsing or source validation fails
- **THEN** logs, telemetry and error responses contain only a classified failure code and safe explanatory message and do not echo the raw share text or URL query string

#### Scenario: Complete an ingestion
- **WHEN** page acquisition and extraction complete successfully
- **THEN** persisted workflow and source records contain no original share message, share code, access token, query string or fragment
