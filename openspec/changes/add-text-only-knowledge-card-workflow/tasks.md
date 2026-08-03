## 1. Text-Only Contracts and Evaluation Fixtures

- [x] 1.1 Add text-only run status/stage, extraction result, classification result, decision-source, typed card union and safe diagnostic domain types without changing existing OCR workflow types.
- [x] 1.2 Define strict schemas for `interview_question_set`, `knowledge_framework`, `knowledge_point`, `single_knowledge` and `experience_learning`, including required source-quote fields and nullable missing-source fields.
- [x] 1.3 Define text-only extractor, classifier, typed generator and run-repository ports whose dependency graph contains no OCR, image, Evidence Block or mixed-evidence interfaces.
- [x] 1.4 Add sanitized metadata for the nine approved sources with three authoritative labels per supported type and no share codes, query strings or access tokens.
- [ ] 1.5 Capture and human-confirm cleaned title/body snapshots for the nine fixtures when live access is available, then version them as deterministic classification and generation inputs.
- [x] 1.6 Encode the V1 bad-case checks for wrong classification, fabricated answers/facts, invalid granularity, parent/child repetition, missing quote correspondence and universalized personal claims.

## 2. Isolated Persistence

- [x] 2.1 Add a reversible migration for an isolated `text_card_runs` table containing safe source identity, lifecycle state, cleaned extraction, diagnostics, classification provenance, selected template, validated result, safe outcome and timestamps.
- [x] 2.2 Implement a dedicated SQLite text-only run repository with create, stage update, classification commit, terminal-result update and lookup operations.
- [x] 2.3 Add repository tests proving classification is committed before generation state, prior state survives a later failure and no raw share input, query parameter, token, HTML, image or OCR field is persisted.
- [x] 2.4 Verify the migration and repository do not alter existing `workflow_runs`, source, card, OCR, Evidence Block or review rows and support clean rollback.

## 3. DOM-Only Browser Acquisition

- [x] 3.1 Implement an independent Playwright text-only extractor that reuses supported-source, safe URL, redirect/final-item and loopback-proxy security rules.
- [x] 3.2 Abort every browser `image` and `media` request, attach no image response-body collector and expose aggregate blocked-request diagnostics only.
- [x] 3.3 Implement post-title and body candidate extraction without calling the existing image-acquisition class or writing any filesystem artifact.
- [x] 3.4 Remove known platform navigation, agreement, login, comment and generic marketing text before all sufficiency and model operations.
- [x] 3.5 Add exact and containment-aware parent/child candidate deduplication while preserving one complete substantive source order.
- [x] 3.6 Detect login, verification, deleted/unavailable, generic error and observed `IP存在风险`/`300012` challenge pages as `page_inaccessible` regardless of visible character count.
- [x] 3.7 Add bounded title selection for missing, overlong or body-overlapping metadata titles without inventing a source title.
- [x] 3.8 Apply the text-only minimum of one substantive block and 200 cleaned normalized characters, returning the approved `unsupported` boundary message with no fallback.
- [x] 3.9 Add extractor/security tests for supported text, insufficient text, boilerplate inflation, nested duplicates, abnormal titles, challenge pages, redirect/item mismatch and blocked private destinations.

## 4. DeepSeek Classification and Typed Generation

- [x] 4.1 Implement a text-only DeepSeek JSON adapter using the existing official-host, credential-redaction, deterministic-temperature and safe provider-error policies without refactoring the current knowledge generator.
- [x] 4.2 Create and version the classification-only prompt from the V1 primary-purpose rules and validate exactly `type`, `confidence` and `reason`.
- [x] 4.3 Create and version the interview generator prompt/schema, preserving source order, raw and normalized questions, source quotes and AI-derived assessment focus while prohibiting answers and heading-to-question fabrication.
- [x] 4.4 Create and version the knowledge generator prompt/schema, producing one single card for one concept or one non-duplicative framework plus linked children for three or more independent parts.
- [x] 4.5 Create and version the experience generator prompt/schema, preserving author-relative language, explicit background only, source quotes and source-bounded applicability.
- [x] 4.6 Implement routing from the persisted classification type to exactly one generator and prove `unsupported` issues no generation request.
- [x] 4.7 Validate every returned source quote against the cleaned immutable source snapshot and reject the complete result for unknown quotes, fabricated fields, invalid hierarchy/granularity or forbidden content.
- [x] 4.8 Add fake and DeepSeek-contract tests covering valid JSON, invalid envelopes/JSON/schemas, unknown types, safe provider failures, wrong template output and all V1 bad-case rejections.

## 5. Workflow, Service and API

- [x] 5.1 Implement the independent lifecycle `queued -> extracting -> classifying -> generating -> completed` with terminal `unsupported` and `failed` branches.
- [x] 5.2 Record deterministic extraction-gate unsupported decisions with `classificationSource=extraction_gate` and no classifier or generator call.
- [x] 5.3 Commit successful LLM classification and provenance before selecting or invoking a generator, preserving it when later generation fails.
- [x] 5.4 Add a text-only service that normalizes input, creates runs and invokes only the new workflow.
- [x] 5.5 Add `POST /api/text-card-runs` and `GET /api/text-card-runs/:id` with strict request/response validation and safe error handling.
- [x] 5.6 Wire text-only dependencies additively in application composition while leaving `/api/ingestions`, OCR construction and `KnowledgeService` behavior unchanged.
- [x] 5.7 Add API end-to-end tests for success, extraction unsupported, classifier unsupported, provider failure, invalid output, polling state, safe URL persistence and token/log redaction.

## 6. Dedicated Web Experience

- [x] 6.1 Add an independent text-only route and submission form while retaining the existing OCR collection page and navigation behavior.
- [x] 6.2 Add client polling and stage presentation for link parsing, text extraction, classification and generation with duplicate-submit prevention.
- [x] 6.3 Display cleaned title/body plus independently inspectable classification type, confidence and reason as soon as they are committed.
- [x] 6.4 Render the exact V1 fields for interview, single/hierarchical knowledge and experience cards, including item-level source correspondence.
- [x] 6.5 Render extraction/classification unsupported and failed outcomes truthfully, with the approved no-image-recognition message and no OCR fallback action.
- [x] 6.6 Clearly label completed text-only outputs as generated results rather than reviewed, confirmed, indexed or available in the trusted library.
- [x] 6.7 Add keyboard, focus, semantic-label and responsive visual tests at 375px, 768px and 1440px for processing, unsupported, failed and all three generated result types.

## 7. Isolation and Acceptance Verification

- [x] 7.1 Add a throwing/counted OCR spy and prove every text-only unit, workflow and API path completes or stops with exactly zero OCR calls.
- [x] 7.2 Assert text-only runs create no source-image files, image rows, OCR runs, OCR Regions, Evidence Blocks, mixed-evidence data, review tasks, embeddings or search-index entries.
- [x] 7.3 Run the nine sanitized golden fixtures and require 3/3 `interview`, 3/3 `knowledge`, 3/3 `experience` plus the correct template for every fixture.
- [x] 7.4 Require every golden result to pass its V1 structure, source-correspondence and bad-case assertions, including no interview answers and correct knowledge granularity.
- [x] 7.5 Add an opt-in live-source audit that accepts access URLs ephemerally, blocks image/media requests, stores only safe aggregate results and reports challenge/access outcomes separately from fixture correctness.
- [x] 7.6 Run the complete existing test suite, typecheck, lint, build and UI suite to verify no observable regression in OCR, Evidence Block, review, database, card or retrieval behavior.
- [x] 7.7 Run `git diff --check`, secret/query-token reverse scans and `openspec validate --all --strict`, then record exact fixture, live-access and no-OCR verification status without overstating stable source support.

## 8. Real-Page Access Hardening

- [x] 8.1 Record the official-public-interface and live-response investigation, including the no-general-read-API finding, `robots.txt` boundary, `300012`/`300031` observations and the prohibition on CAPTCHA/challenge bypass or bulk crawling.
- [x] 8.2 Add an opt-in ignored local Playwright profile plus a visible operator-controlled session initialization command without reading the user's normal browser profile or persisting credentials in the application database.
- [x] 8.3 Make weak login/verification shell phrases subordinate to a successfully extracted post body while preserving immediate precise failures for strong risk codes, challenge redirects, login-only and unavailable pages.
- [x] 8.4 Add deterministic tests for anonymous/session configuration, challenge categories, valid body plus login chrome and zero classifier/generator/OCR calls on access failures.
- [ ] 8.5 Run focused and complete regressions, strict OpenSpec validation, secret/query-token scans and a new opt-in real-page audit; report anonymous and session-backed outcomes separately.

## 9. Routed Generation Contract Hardening

- [x] 9.1 Add explicit complete JSON contracts to the interview, knowledge and experience generation prompts without changing frozen card fields or business semantics, and increment prompt versions.
- [x] 9.2 Validate provider output against exactly one routed result schema before shared persistence/source checks rather than relying first on the five-card-type union.
- [x] 9.3 Persist bounded safe Schema diagnostics containing only issue paths/codes; never persist raw provider output or invalid values and do not automatically retry or relax validation.
- [x] 9.4 Add contract tests for missing fields, extra fields, wrong literals and safe diagnostics, then run a controlled live-DeepSeek compatibility check against the already persisted real extraction without re-acquiring the page or invoking OCR.
- [x] 9.5 Run focused and complete regressions, build, UI suite, strict OpenSpec validation, diff/secret scans and verify the frozen OCR workflow remains unchanged.

## 10. Interview Question Curation and Presentation

- [x] 10.1 Increment the interview prompt version and require question-value filtering, concrete-over-overview selection, heading exclusion and capability-only assessment focus.
- [x] 10.2 Add deterministic interview validation for workflow questions, heading labels, duplicate questions and answer-bearing assessment focus while preserving backend source correspondence.
- [x] 10.3 Render interview cards as question plus assessment focus only, keep raw question/source quote in the backend result and add focused regression coverage.

## 11. Dedicated Microsoft Edge Session

- [x] 11.1 Add a validated `chromium | msedge` text-only browser-channel setting with backward-compatible Chromium default and no public configuration exposure.
- [x] 11.2 Apply the selected channel consistently to dedicated session initialization and real text-only extraction without allowing the normal Edge profile.
- [x] 11.3 Configure the local session to use an ignored Edge-specific profile, document initialization and verify configuration, Edge launch, focused regressions and frozen OCR behavior.

## 12. Backend-Owned Knowledge Hierarchy

- [x] 12.1 Add a strict knowledge semantic-draft contract that excludes all IDs and relationship fields, increment the knowledge prompt version and require exactly one single draft or one framework plus source-ordered points.
- [x] 12.2 Deterministically materialize stable framework/point IDs, `parentId` and `knowledgeStructure` in the backend, then validate the unchanged final frozen schema and source correspondence.
- [x] 12.3 Add contract and regression tests proving provider IDs/relationship fields are rejected, final relations cannot diverge, invalid quotes still fail and single knowledge remains unchanged.
- [x] 12.4 Run a controlled DeepSeek check against the persisted RAG extraction without page acquisition or OCR, then run complete regressions, build, lint and strict OpenSpec validation.
