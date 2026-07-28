## 1. Deterministic Share-input Parsing

- [x] 1.1 Define typed normalization results and stable failure codes for missing URLs, unsupported-only URLs, multiple distinct supported URLs and oversized input.
- [x] 1.2 Implement a bounded server-side parser that accepts pure URLs or surrounding share text, extracts HTTPS candidates, trims only documented adjacent punctuation, deduplicates identical supported URLs and preserves the complete selected query string.
- [x] 1.3 Return separate in-memory `acquisitionUrl` and query-free `safeSourceUrl` values while reusing the existing allowed-source hostname validation.
- [x] 1.4 Add unit tests for pure discovery/explore URLs, embedded full-share text, `xhslink.com` short links, Unicode and ASCII trailing punctuation, duplicate identical URLs, missing URLs, unsupported domains and multiple distinct supported URLs.

## 2. Ingestion and Privacy Integration

- [x] 2.1 Integrate normalization at the ingestion API/service boundary before workflow-run creation, keeping the existing request payload compatible while treating its string as source input rather than a guaranteed URL.
- [x] 2.2 Pass the complete acquisition URL only through the active extraction workflow and persist only the query-free safe source identity or verified query-free canonical post URL.
- [x] 2.3 Ensure validation errors, workflow failures, application logs and metrics never echo raw share text, share codes, URL query strings or access parameters.
- [x] 2.4 Add API, workflow and repository tests proving that share text reaches acquisition correctly while raw text, fragments and parameters such as `xsec_token` do not appear in persisted workflow/source records or captured logs.

## 3. Collection Experience

- [x] 3.1 Replace native URL-only form validation with a text-oriented share-content control labeled and described as accepting “小红书分享内容或链接,” with bounded length and mobile-friendly behavior.
- [x] 3.2 Preserve the submitted text only in current page memory for correction or retry, and never place it in browser URL parameters, local storage or analytics.
- [x] 3.3 Present distinct actionable client messages for no link, unsupported source and multiple supported links, and include link extraction as the first visible processing stage.
- [x] 3.4 Add 375px, 768px and 1440px browser tests covering complete share-text paste, pure URL input, keyboard operation, long-text wrapping, local retry preservation and the absence of native URL constraint blocking.

## 4. Regression and Acceptance

- [x] 4.1 Add a realistic fixture derived from the user-provided Xiaohongshu share-message structure with a synthetic non-secret token, plus pure-link, short-link, punctuation, invalid-domain and multiple-link cases.
- [x] 4.2 Run the full type-check, lint, unit, integration, workflow, build, accessibility and responsive visual regression suites and fix any ingestion or UI regressions.
- [x] 4.3 Run OpenSpec strict validation and repository diff checks, and document the updated input contract and privacy boundary.
- [x] 4.4 With a currently authorized complete Xiaohongshu share message, verify the real “paste full text → extract token-bearing URL in memory → acquire target post → persist query-free source identity” path without printing or storing the raw message or token.
