## 1. Application Foundation

- [x] 1.1 Convert the root Node package into a TypeScript application with separate web, API, domain, workflow and infrastructure modules, plus lint, type-check and test commands.
- [x] 1.2 Add validated environment configuration for database location, allowed Xiaohongshu hosts, LLM provider, embedding provider, model identifiers, request limits and retrieval thresholds without logging secrets.
- [x] 1.3 Add SQLite migrations for source documents, evidence spans, knowledge cards, card versions, knowledge points, point-evidence links, AI suggestions, user notes, workflow runs and indexing outbox records.
- [x] 1.4 Implement typed domain entities and repository interfaces that enforce draft, confirmed, failed and deleted lifecycle states.
- [x] 1.5 Add local development setup documentation and deterministic fake LLM/embedding providers so the application and tests run without production credentials.

## 2. Existing Safe Text Content Ingestion Baseline

- [x] 2.1 Implement supported-source URL parsing, hostname allowlisting, DNS/IP safety checks, bounded redirects, response-size limits and request timeouts.
- [x] 2.2 Define the `ContentExtractor` contract and implement a Xiaohongshu text extractor that returns ordered text blocks, available metadata, canonical URL and extraction diagnostics.
- [x] 2.3 Implement stable source-block locators, normalized raw text and content fingerprints used by downstream evidence references.
- [x] 2.4 Implement the original baseline extraction-sufficiency checks that reject inaccessible, boilerplate-only and image-dominant inputs before any LLM call (superseded for the revised MVP by section 8).
- [x] 2.5 Add the original baseline single-URL ingestion API and job-status API with explicit supported, failed and text-only-boundary responses (to be extended by section 8).
- [x] 2.6 Add fixture-backed and security tests covering supported URLs, malformed URLs, disallowed redirects, private-network destinations, oversized responses and insufficient text.
- [x] 2.7 Using a user-authorized ordinary Xiaohongshu share link, complete and document the real end-to-end path “page access → ordered image acquisition → OCR → evidence binding → draft generation”; classify any page, image, OCR or grounding failure explicitly and do not substitute fixtures or mocks for this validation.

## 3. Evidence-grounded Card Generation

- [x] 3.1 Define versioned structured-output schemas and prompts for title, one-sentence summary, knowledge points, proposed evidence references, category, tags and AI-suggested applicable scenarios.
- [x] 3.2 Implement evidence segmentation that creates stable, ordered evidence spans from the immutable extracted source version.
- [x] 3.3 Implement deterministic grounding validation for evidence identifiers, locators and normalized quoted text.
- [x] 3.4 Implement the LangGraph ingestion workflow from content extraction through draft persistence, including observable node state, bounded retry rules and explicit terminal failure states.
- [x] 3.5 Persist the original extraction, AI draft, evidence bindings, model identifier, prompt/schema version, latency and error metadata without overwriting provenance.
- [x] 3.6 Exclude unsupported points from grounded knowledge or store them separately as AI suggestions, and keep user notes in a distinct provenance type.
- [x] 3.7 Add unit and integration tests proving that no grounded knowledge point can be generated or confirmed without at least one verifiable source span.

## 4. Human Review and Asset Lifecycle

- [x] 4.1 Build the draft-review API for accepting or editing the proposed title, knowledge points and evidence bindings and for marking an extraction incorrect.
- [x] 4.2 Implement transactional confirmation that revalidates every grounded point, stores the user revision separately and promotes only valid drafts to confirmed assets.
- [x] 4.3 Build the review interface with source text, visible point-to-evidence links, title and point editing, accept-all support, AI-suggestion labels and user-note separation.
- [x] 4.4 Implement list, detail and revision views for drafts, confirmed assets and failed reviews with provenance metadata available for inspection.
- [x] 4.5 Implement editing of confirmed assets as new revisions, including evidence revalidation and index refresh only after validation succeeds.
- [x] 4.6 Implement confirmed deletion that removes cards from active retrieval and records a recoverable soft-deletion state.
- [x] 4.7 Add lifecycle tests covering draft isolation, failed confirmation, accepted drafts, edited points, provenance preservation, revision failure and deletion.

## 5. Search Indexing and Retrieval

- [x] 5.1 Implement confirmed-version searchable text construction and SQLite FTS5 indexing while excluding drafts, failed assets and deleted assets.
- [x] 5.2 Implement a versioned embedding adapter, vector persistence and idempotent indexing outbox with pending, indexed and failed states.
- [x] 5.3 Implement lexical and semantic candidate retrieval, reciprocal-rank fusion, configurable relevance thresholds and deterministic ranking diagnostics.
- [x] 5.4 Implement the LangGraph retrieval workflow for query understanding, candidate retrieval, ranking and source-grounded result construction.
- [x] 5.5 Add retrieval APIs that return confirmed titles, summaries, matched knowledge points, match reasons, evidence spans and source URLs without presenting external model knowledge as collected content.
- [x] 5.6 Build the library and search interface for keyword or natural-language queries, empty/no-relevant-result states, evidence inspection and navigation to the original source.
- [x] 5.7 Add reindex and embedding-version migration commands and verify that indexing failures never discard confirmed assets.
- [x] 5.8 Add retrieval tests covering exact keywords, vague natural-language queries, draft/deleted exclusion, threshold behavior, evidence traceability and provider failure.

## 6. Evaluation and Quality Gates

- [x] 6.1 Define a versioned, human-labeled evaluation manifest containing permitted text fixtures, expected grounded points, expected evidence and natural-language queries mapped to target cards.
- [x] 6.2 Implement extraction evaluation for support-boundary success and explicit failure classification.
- [x] 6.3 Implement grounding evaluation for evidence-binding coverage, unsupported-claim rate and incorrect-evidence rate using human labels as the authority.
- [x] 6.4 Implement retrieval evaluation reporting Recall@5, ranking metrics and source-traceability rate with model, embedding and retrieval configuration versions.
- [x] 6.5 Instrument draft acceptance rate, user edit rate and collection completion time without storing secrets or unnecessary source content in telemetry.
- [x] 6.6 Run unit, integration, workflow and end-to-end tests and record the first reproducible MVP evaluation baseline, clearly separating measured results from unverified targets.
- [x] 6.7 Document the original text-only baseline limitations, data handling, deletion behavior, supported-source boundary and extension points for future multimodal, recommendation and task-aware retrieval capabilities.

## 7. Product Experience and Visual Quality

- [x] 7.1 Create route-level low-fidelity wireframes and an acceptance matrix for Dashboard, Collect, Review, Library, Card Detail and Search, covering loading, empty, error and populated states before changing the current page composition.
- [x] 7.2 Implement a deep-linkable application shell and frontend route boundary for `/`, `/collect`, `/review`, `/library`, `/cards/:id` and `/search`, with desktop and mobile navigation.
- [x] 7.3 Define design tokens and reusable components for typography, color, spacing, surfaces, focus, navigation, knowledge cards, evidence quotes, status badges, actions and operation feedback.
- [x] 7.4 Rebuild the Collect route as a focused mobile-first URL submission journey with duplicate-submit prevention, visible progress, preserved input, actionable failure states and retry behavior.
- [x] 7.5 Build the Dashboard and pending-review queue with confirmed and pending counts, recent activity, direct next actions and meaningful empty or error states.
- [x] 7.6 Build the evidence review workbench with coordinated desktop point/evidence panes, mobile stacked evidence context, review progress, inline validation and a reachable confirmation action region.
- [x] 7.7 Build the populated knowledge Library and Card Detail experiences with filters, sorting, dense scannable cards, provenance, evidence and revision history.
- [x] 7.8 Build the dedicated Search route with query persistence, retrieval progress, ranked result hierarchy, expandable evidence, source navigation and a truthful no-result state.
- [x] 7.9 Add deterministic UI fixtures containing at least ten varied cards and verify responsive behavior, long-content wrapping, horizontal overflow, keyboard focus order and WCAG 2.2 AA-relevant labels and contrast at 375px, 768px and 1440px.
- [x] 7.10 Add browser-based visual checks and capture review screenshots for every core route and required viewport in empty, error and representative populated states.
- [x] 7.11 Run the existing ingestion-to-retrieval regression suite plus route-level integration and accessibility checks, fix visual defects found in screenshot review and document the final visual verification status.

## 8. OCR-backed Ordinary Share-link MVP Delta

- [x] 8.1 Run a pre-implementation safe-access spike in the actual proxy/TUN environment: verify a design for acquiring Xiaohongshu page HTML and image bytes while preserving hostname/redirect/content checks and without removing or weakening the `198.18.0.0/15` SSRF block; record the tested mechanism, evidence, rejected alternatives and unresolved risks.
- [x] 8.2 Run a pre-implementation Alibaba Cloud Model Studio/DashScope API spike on the same user-authorized Xiaohongshu post images, sending verified bytes as Base64 Data URLs and comparing `qwen3.5-ocr` with `qwen-vl-ocr-2025-11-20`; record API region, exact returned model/version, Chinese recognition quality, region-localization quality, latency, token usage, cost, confidence availability and classified failures, select a pinned MVP model from measured evidence, and clearly separate real API results from fixture or mock tests.
- [x] 8.3 Add validated configuration and provider contracts that assign knowledge understanding/card structuring to DeepSeek V4 Flash and image text recognition/localization to an independent Alibaba Cloud Qwen `OcrProvider`, including API region/base URL, pinned OCR model and secret API-key configuration without modeling OCR as an autonomous agent.
- [x] 8.4 Add reversible SQLite migrations and domain types for ordered source images, image hashes, OCR runs, OCR regions and typed evidence; image evidence must include `image_id`, `image_order`, `image_hash`, `ocr_text`, `bounding_box`, nullable `confidence`, `confidence_source`, `human_verified`, `ocr_provider`, `ocr_model` and `ocr_model_version`.
- [x] 8.5 Extend safe acquisition to extract deterministic image order and fetch verified image bytes through the mechanism accepted by task 8.1, enforcing allowlists, redirect checks, content-type/size/time limits and classified page/image failure states.
- [x] 8.6 Implement the Alibaba Cloud Model Studio/DashScope Qwen `OcrProvider` selected by task 8.2, sending bounded Base64 Data URLs and supporting advanced-recognition text/coordinates, schema validation, coordinate normalization, bounded retry behavior, latency/token/cost telemetry and explicit low-quality, rate-limit, provider-unavailable or malformed-response outcomes.
- [x] 8.7 Implement deterministic normalization, cross-source text deduplication and ordering across body blocks and OCR regions while retaining every source locator, image order and image hash needed for provenance.
- [x] 8.8 Update the LangGraph ingestion workflow to execute safe page access, body/ordered-image extraction, image OCR, text deduplication/ordering, mixed-evidence construction, DeepSeek V4 draft generation, deterministic grounding validation and draft persistence with observable node and failure states.
- [x] 8.9 Update DeepSeek V4 Flash prompts and versioned structured-output schemas so every proposed core point cites body-text or image-OCR evidence identifiers and the model is never asked to infer non-text visual meaning.
- [x] 8.10 Extend deterministic grounding validation to verify typed evidence identifiers, immutable image hashes, OCR quotes, bounding-box geometry, nullable-confidence provenance, human-verification state and provider/model/version provenance before a point can be shown as grounded or confirmed; tests must prove that undocumented or missing confidence is never replaced with a fabricated value.
- [x] 8.11 Extend ingestion, job-status, review, confirmation, asset-detail and retrieval APIs to expose ordered-image/OCR progress, typed evidence and truthful failure classifications without leaking provider secrets or unnecessary source data.
- [x] 8.12 Extend the evidence review workbench at 375px, 768px and 1440px so each OCR-grounded point displays its original image region, OCR original text, confidence value/source or an explicit unavailable state, human-verification control, image order, OCR provider/model/version and explicit point relationship, and blocks confirmation when image evidence integrity fails.
- [x] 8.13 Extend indexing and search result presentation so confirmed points remain searchable from normalized OCR text and matched results can trace back to the preserved original-image region without indexing drafts or failed evidence.
- [x] 8.14 Add deterministic security, provider-contract, geometry, deduplication, workflow, lifecycle and retrieval tests using clearly labeled fixtures/mocks; prove that inaccessible images, malformed OCR, low-quality OCR and non-text visual content fail without guessed knowledge.
- [x] 8.15 Extend the human evaluation manifest and runner for ordered-image acquisition, paired `qwen3.5-ocr` versus `qwen-vl-ocr-2025-11-20` Chinese OCR quality, region localization, confidence availability/source, human-verification disagreement, OCR sufficiency/failure classification, evidence-binding correctness, draft edit/acceptance behavior, API latency, token usage, cost and retrieval traceability; human labels remain authoritative.
- [x] 8.16 Update MVP limitations and operator documentation to state the ordinary-link input contract, bounded Qwen OCR API scope, Base64 image transfer and data-governance boundary, excluded general vision/chart/video/audio capabilities, pinned model/API-region/cost/rate-limit limits, nullable-confidence semantics and the rule that fixtures or mocks do not establish live OCR completion.
- [x] 8.17 After tasks 8.1–8.16, run task 2.7 plus the full unit, integration, workflow, accessibility and responsive visual regression suite, and record measured results and remaining support boundaries before representing the revised MVP as complete.
