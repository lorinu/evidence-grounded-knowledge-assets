## ADDED Requirements

### Requirement: Submit one source to the text-only workflow
The system SHALL accept one pure Xiaohongshu HTTPS URL or one complete Xiaohongshu share message, SHALL use the existing server-side supported-host and unique-URL normalization rules, and MUST keep the acquisition URL separate from the query-free safe source identity.

#### Scenario: Submit complete share text
- **WHEN** the user submits ordinary Xiaohongshu share text containing exactly one supported access-bearing URL
- **THEN** the text-only workflow uses the complete URL only for in-memory acquisition and records only the normalized query-free source identity

#### Scenario: Reject invalid source input
- **WHEN** the input contains no supported URL, more than one distinct supported URL, an unsupported host, credentials or a non-HTTPS URL
- **THEN** the system rejects it before remote access with the existing classified share-input outcome and does not echo the input or query string

### Requirement: Acquire only directly available page text
The system SHALL use Playwright to open the validated source and extract only the post title and directly available body DOM text, MUST abort image and media resource requests, and MUST NOT collect response image bodies, persist images or invoke OCR.

#### Scenario: Text-dominant post contains image elements
- **WHEN** a supported post exposes sufficient body DOM text and also contains image or media elements
- **THEN** the system blocks those resource requests, extracts the text and continues without constructing image records or invoking an `OcrProvider`

#### Scenario: Page lacks sufficient direct text
- **WHEN** useful information is absent from the cleaned body or appears to depend primarily on unavailable image text
- **THEN** the system returns `unsupported` with the reason `当前版本只支持能够直接提取正文文本的帖子，不支持图片文字识别` and does not perform OCR fallback

### Requirement: Preserve remote-access safety
The text-only browser path MUST preserve the existing allowed-source, redirect, final-item identity, trusted-loopback-proxy and disallowed-network boundaries without treating proxy or synthetic DNS behavior as permission to access another destination.

#### Scenario: Final page matches the submitted item
- **WHEN** the submitted source redirects only through allowed hosts and lands on the corresponding Xiaohongshu item page
- **THEN** the system extracts from that page and records its query-free canonical identity

#### Scenario: Final page is not the submitted item
- **WHEN** the final page is on a disallowed host, private destination or a different Xiaohongshu item identity
- **THEN** the system stops with `page_inaccessible` and exposes no internal network or access-token details

### Requirement: Clean body text before sufficiency evaluation
The system MUST normalize whitespace, remove platform navigation/agreement/login/comment boilerplate, remove exact duplicates and nested parent/child containment duplicates, preserve substantive source order and judge sufficiency only on the cleaned result.

#### Scenario: Platform chrome surrounds the post
- **WHEN** the page contains agreement, login, navigation, comment or generic Xiaohongshu marketing text around the post
- **THEN** the extracted body excludes that platform chrome before length checks and model calls

#### Scenario: Parent and child containers repeat content
- **WHEN** one candidate contains the same substantive text already represented by a more precise descendant or equivalent source candidate
- **THEN** the system retains one complete ordered representation rather than passing nested duplicates to classification

#### Scenario: Clean body is sufficient
- **WHEN** the cleaned source contains at least one substantive block and satisfies the configured text-only minimum of 200 normalized characters
- **THEN** the system returns a supported extraction containing `title`, `body` and `sourceUrl`

#### Scenario: Raw length is inflated by non-content text
- **WHEN** the raw page exceeds the character threshold only because of platform chrome, challenge text or repeated containers
- **THEN** the system returns `unsupported` or `page_inaccessible` as applicable and does not invoke classification or generation

### Requirement: Reject challenge and non-content pages
The system MUST detect access challenge, verification, login-only, deleted, unavailable and generic error pages before treating visible text as post content.

#### Scenario: Xiaohongshu returns risk code 300012
- **WHEN** the browser receives a page whose visible state reports `IP存在风险` or challenge code `300012`
- **THEN** the system returns `page_inaccessible`, records a safe reason and does not treat challenge text as a supported body

#### Scenario: Login or verification page has many characters
- **WHEN** a login or verification page exceeds the text-length threshold
- **THEN** the system still rejects it as non-content and does not call either LLM

### Requirement: Produce a bounded title
The system SHALL prefer a post-specific displayed or metadata title, MUST prevent a metadata field containing most of the body from becoming the title, and SHALL use a deterministic bounded fallback without inventing source meaning.

#### Scenario: Metadata title contains the full caption
- **WHEN** the preferred metadata title is abnormally long or substantially overlaps the cleaned body
- **THEN** the system selects a shorter post-specific displayed title or a bounded source-derived fallback

### Requirement: Protect ephemeral source credentials
The system MUST keep raw share text and access-bearing URL query parameters in memory only through acquisition and MUST NOT place them in logs, telemetry, persisted text-only runs, fixtures or user-facing diagnostics.

#### Scenario: Successful access-bearing acquisition
- **WHEN** a share URL with `xsec_token` completes text extraction
- **THEN** every persisted and displayed source URL omits its query and fragment while the cleaned title and body remain available for the text-only run

### Requirement: Bound optional local browser-session reuse
The system MAY reuse an explicitly configured dedicated local Playwright user-data directory for user-initiated, one-link-at-a-time acquisition, but MUST NOT read the user's normal browser profile, collect a password, persist session data in the application database, solve or bypass a challenge, retry automatically through risk controls or perform bulk crawling.

#### Scenario: Operator initializes a dedicated local session
- **WHEN** the operator runs the explicit session-initialization command with a configured ignored profile directory
- **THEN** a visible browser lets the operator complete any ordinary login manually and closes only after operator confirmation without printing credentials or cookies

#### Scenario: Operator selects Microsoft Edge
- **WHEN** the text-only browser channel is configured as `msedge`
- **THEN** both session initialization and real extraction launch the locally installed Microsoft Edge with a project-dedicated profile directory and do not read or modify the operator's normal Edge profile

#### Scenario: Browser channel is omitted
- **WHEN** no text-only browser channel is configured
- **THEN** the workflow continues to use Playwright Chromium so existing configurations retain their behavior

#### Scenario: Dedicated session remains challenged
- **WHEN** a session-backed request reaches `300012`, `300031`, a verification page, login-only page or unavailable page
- **THEN** the workflow returns a precise `page_inaccessible` outcome and does not retry, invoke either LLM or fall back to OCR

#### Scenario: Valid body coexists with login chrome
- **WHEN** a post-specific body is directly available but an unrelated login prompt also exists in page chrome
- **THEN** the system removes the prompt, retains the body and continues without treating the prompt alone as an access challenge
