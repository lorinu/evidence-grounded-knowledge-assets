## Context

The collection form currently uses a browser URL input and sends its value unchanged to the ingestion API. The server validates only that the request contains a non-empty string, and the safe-source parser immediately constructs `new URL(rawInput)`. Ordinary Xiaohongshu copy/share output is not a pure URL: it contains a sequence number, title, emoji, share code and one access-bearing URL. Native browser validation therefore blocks the primary input before submission, and the server would reject the same text even if it reached the API.

The existing acquisition pipeline already enforces source-host allowlists, redirect checks, target-post identity and SSRF controls. This change must normalize the user's input before that boundary without weakening it. It must also preserve access parameters such as `xsec_token` long enough to reach the target post while preventing those parameters and the surrounding share text from entering durable storage or logs.

## Goals / Non-Goals

**Goals:**

- Accept pure links and ordinary Xiaohongshu share messages through the same collection journey.
- Extract exactly one unique supported Xiaohongshu HTTPS URL deterministically on the server.
- Preserve the complete extracted URL only for acquisition, including all query parameters required by Xiaohongshu.
- Persist only a safe, query-free source identity or verified canonical URL.
- Produce distinct errors for no URL, unsupported-only URLs and multiple supported URLs.
- Keep the existing redirect, post-identity, hostname and SSRF validation authoritative.
- Cover the real share-message shape and boundary cases with deterministic tests.

**Non-Goals:**

- Supporting arbitrary webpages or non-Xiaohongshu sources.
- Using an LLM to interpret share text or select among multiple links.
- Automatically importing an entire favorites collection.
- Persisting the raw share message for later analysis.
- Changing OCR, card generation, review or retrieval behavior.

## Decisions

### 1. Parse share input on the server; use the client only for presentation

The ingestion API remains the normalization authority. The client will use a text-oriented control instead of `type="url"` and will submit the unmodified field value. It may provide immediate empty-state guidance, but it will not decide which URL is trusted.

This avoids divergent browser/server parsers and prevents an API caller from bypassing the input contract. Client-only extraction was rejected because it would leave the API unable to accept the same documented input safely.

### 2. Introduce a deterministic supported-source input parser

A pure domain/infrastructure function will scan the bounded input string for HTTPS URL candidates, remove only a documented set of trailing sentence/bracket punctuation, parse candidates with the platform URL parser, and filter them using the existing allowed-source host matcher.

Identical normalized supported URLs are deduplicated. Exactly one unique supported candidate succeeds. Zero URL candidates returns `source_url_missing`; URL candidates with no supported host return `unsupported_source`; more than one distinct supported candidate returns `multiple_supported_sources`.

The parser will not use a broad “take everything after https” substitution, an LLM, or first-match wins. Those alternatives are ambiguous and make safety behavior difficult to test.

### 3. Separate acquisition URL from persisted source identity

The parser returns two values:

- `acquisitionUrl`: the complete supported URL, including query parameters, held only in memory and passed to browser/safe acquisition;
- `safeSourceUrl`: the same validated scheme, host and path with query and fragment removed.

After navigation, the extractor may replace `safeSourceUrl` with the verified query-free canonical post URL. Workflow-run creation and source persistence must receive only the safe value; retries that require access parameters remain within the active in-memory workflow and must not reconstruct tokens from storage.

Persisting the complete extracted URL was rejected because it would retain `xsec_token`. Removing the query before acquisition was rejected because the earlier real validation showed that a token-free URL can redirect to the generic feed.

### 4. Keep the API payload compatible while clarifying semantics internally

The existing `{ "url": string }` request shape can remain for compatibility, but its value is treated as source input rather than a guaranteed URL. Internal variables and contracts will use names such as `sourceInput`, `acquisitionUrl` and `safeSourceUrl` to prevent accidental persistence.

A future versioned API may rename the field to `sourceInput`, but that is not required for this focused fix.

### 5. Bound input and redact failures

The server will impose a modest maximum input length suitable for one share message. Parsing errors expose only stable failure codes and safe Chinese messages. Application logs and telemetry must not include request bodies, raw candidates, query strings, share codes or token-bearing URLs.

The collection interface may preserve the user's field value in browser memory after a recoverable error, but it will not place the share text into URL query parameters, local storage or analytics.

## Risks / Trade-offs

- [Xiaohongshu changes its share-text punctuation] → Keep candidate extraction independent of surrounding wording and cover a documented Unicode punctuation set with tests.
- [A URL legitimately ends with a character treated as punctuation] → Trim only punctuation that cannot be required by the observed Xiaohongshu URL shape, then validate with `URL`; preserve `=`, `&`, percent encoding and all query data.
- [Multiple links create ambiguous intent] → Reject rather than silently choosing the first link.
- [Token leaks through workflow errors or persistence] → Model acquisition and safe URLs as separate values, pass only the safe value to repository methods, and add database/log assertions.
- [Short links require tokens across redirects] → Preserve the complete short URL for the existing bounded redirect workflow and derive the safe canonical identity only after verified navigation.
- [Changing `type="url"` reduces native URL validation] → Server validation remains authoritative and the interface presents precise domain-specific errors.

## Migration Plan

1. Add the deterministic parser and unit tests without changing the active route.
2. Integrate parsing at the ingestion API/service boundary and separate acquisition from persisted source identity.
3. Update the collection form and messaging, preserving the current API payload for compatibility.
4. Add API, workflow and browser regressions using realistic share messages and pure links.
5. Run the full security, ingestion, UI and OpenSpec validation suites.

Rollback restores URL-only form behavior and direct URL parsing. No database migration is required because the change reduces newly persisted URL data; existing records containing query strings, if any, are outside automatic cleanup and should be audited separately before any destructive migration.

## Open Questions

- Whether a later privacy change should add a one-time audited migration to redact query strings from historical `source_url` records.
- Whether the client should display a non-sensitive preview containing only the extracted post host and path before submission.
