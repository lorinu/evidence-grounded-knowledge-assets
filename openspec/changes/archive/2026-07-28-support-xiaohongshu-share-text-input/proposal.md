## Why

The current collection form accepts only a syntactically pure URL, while Xiaohongshu's ordinary copy/share action produces a complete share message containing a sequence number, title, emoji, share code and the URL. Requiring users to manually isolate the URL breaks the primary collection journey and contradicts the intended “paste directly from favorites” experience.

## What Changes

- Accept either a pure Xiaohongshu URL or a complete Xiaohongshu share message in the collection interface and ingestion API.
- Extract exactly one supported Xiaohongshu HTTPS URL on the server, preserving its query string—including access parameters such as `xsec_token`—before applying the existing source, redirect, post-identity and SSRF controls.
- Change the collection control and guidance from URL-only browser validation to a text-oriented “paste share content or link” experience.
- Return distinct, actionable validation outcomes for no supported URL, multiple supported URLs and URLs from unsupported sources.
- Treat the submitted share message and access-bearing URL as ephemeral input: use the complete extracted URL only for acquisition, persist a normalized source identity with query and fragment removed, and exclude raw text, access parameters and URL query strings from logs and telemetry.
- Add regression coverage using an authorized realistic share-message shape plus pure URLs, Xiaohongshu short links, adjacent punctuation, unsupported domains and multiple-link inputs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `text-content-ingestion`: Expand the single-source input contract from a pure URL to either a pure URL or complete Xiaohongshu share text, with deterministic server-side extraction, privacy handling and explicit ambiguity errors.

## Impact

- Collection form markup, client-side submission behavior and user-facing validation messages.
- Ingestion API request validation and the boundary between raw submission input and normalized source URLs.
- Supported-source parsing before the existing safe-fetch/browser acquisition pipeline.
- Logging, workflow-run persistence and telemetry redaction expectations for share text and query parameters.
- Unit, API integration, browser and regression tests for realistic Xiaohongshu share input.
