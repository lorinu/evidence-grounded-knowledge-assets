## MODIFIED Requirements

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
- **THEN** the system rejects the input without fetching or storing remote content and explains that the source is unsupported

#### Scenario: Reject multiple supported sources
- **WHEN** the submitted text contains more than one distinct supported Xiaohongshu URL
- **THEN** the system rejects the input without remote access and asks the user to submit one source at a time

### Requirement: Provide a mobile-first collection experience
The system SHALL provide a focused, responsive text-oriented submission experience that accepts a complete Xiaohongshu share message or pure link and supports the user's primary journey from a mobile Xiaohongshu share action without requiring manual URL extraction or knowledge-management configuration.

#### Scenario: Submit from a narrow mobile viewport
- **WHEN** the user opens the collection experience at a 375px viewport
- **THEN** the share-content field, primary action and support-boundary explanation remain readable and operable without horizontal scrolling

#### Scenario: Paste a complete share message
- **WHEN** the user pastes ordinary Xiaohongshu share text into the collection field
- **THEN** browser URL-only constraint validation does not block submission and the interface identifies the accepted input as “Xiaohongshu share content or link”

#### Scenario: Submission is processing
- **WHEN** the user submits supported share content and processing has not completed
- **THEN** the interface presents a visible processing state, prevents accidental duplicate submission and reports progress through link extraction, page access, image acquisition, OCR, evidence construction and card generation

#### Scenario: Input validation fails
- **WHEN** the submitted content contains no supported URL, an unsupported source or multiple distinct supported URLs
- **THEN** the interface preserves the text locally for correction, presents the specific validation reason and does not imply that remote processing started

#### Scenario: Remote processing fails
- **WHEN** ingestion fails because the page or image is inaccessible, OCR quality is insufficient or content is outside the bounded OCR boundary
- **THEN** the interface preserves the submitted text locally, presents the actionable failure reason and provides a clear retry or return path

## ADDED Requirements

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
