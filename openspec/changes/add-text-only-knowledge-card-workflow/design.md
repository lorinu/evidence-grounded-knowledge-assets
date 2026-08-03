## Context

The current application has one mature ingestion path: share-input normalization selects an acquisition URL and safe source identity, runtime composition may select `BrowserXiaohongshuExtractor`, the ingestion graph then always performs image OCR before mixed-evidence construction, generation, grounding, draft persistence and review. `BrowserXiaohongshuExtractor` also captures, verifies and stores ordered images. Reusing either component would violate the requested text-only boundary and could change the frozen OCR behavior.

`知识卡片生成规范 V1.md` is the authoritative business-rule source for the three classifications, type-specific display/storage structures and bad-case definitions. A read-only live audit on 2026-08-01 obtained directly available text from all nine approved sources while blocking 148 image/media requests and making zero OCR calls. It also exposed platform boilerplate, nested DOM duplicates, an overlong metadata title and a repeat-access `300012` challenge page. Live accessibility is therefore useful verification evidence but not a deterministic classification fixture.

## Goals / Non-Goals

**Goals:**

- Provide an independently callable source-to-result workflow for text-dominant Xiaohongshu posts.
- Reuse the current server-side share-input normalization and security policy without routing through the current ingestion workflow.
- Make image/media acquisition and every OCR dependency structurally unreachable from the new workflow.
- Form and persist a strict classification result before generation, then route to one V1-derived generation contract.
- Preserve item-level source fidelity without introducing OCR Regions, Evidence Blocks or mixed evidence.
- Expose enough safe run state for debugging and web presentation.
- Establish deterministic golden fixtures plus bounded, separately reported live-source verification.

**Non-Goals:**

- Changing, deleting or refactoring existing OCR, image acquisition, Evidence Block, mixed-evidence, review, knowledge-card, indexing or retrieval behavior.
- OCR fallback, multimodal interpretation, image download, video/audio processing or general visual understanding.
- Adding generated results to the existing trusted knowledge library, review lifecycle or search index in this change.
- Prompt self-optimization, feedback learning, multi-agent orchestration or vector-retrieval redesign.
- Claiming stable Xiaohongshu access from one successful audit.

## Decisions

### 1. Use a separate composition root, service, endpoint and workflow

The new workflow will be constructed from `TextOnlyExtractor`, `TextContentClassifier`, `TypedTextCardGenerator` and `TextOnlyRunRepository`. Its dependency graph will not accept `OcrProvider`, image storage, Evidence Block builders or mixed-evidence utilities. The new API will use `/api/text-card-runs`; it will not call `KnowledgeService.ingest()` or `/api/ingestions`.

Alternative considered: add a `textOnly` branch to the current LangGraph ingestion workflow. Rejected because the existing graph has unconditional OCR and evidence stages, and a mode branch would make frozen behavior and no-OCR proof harder to audit.

### 2. Add a DOM-only Playwright extractor instead of reusing the image extractor

The extractor will reuse `normalizeSourceInput`, safe URL identity, allowed-host, redirect/final-item and loopback-proxy policies. It will create a browser context that aborts `image` and `media` resource requests, attaches no response-body image collector, writes no files and returns only title, cleaned body, safe source URL and extraction diagnostics. It may reuse pure HTML text parsing utilities only when called with the text sufficiency boundary enabled.

Alternative considered: reuse `BrowserXiaohongshuExtractor` and ignore its returned images. Rejected because the class still downloads, verifies and persists image bytes and can fail on carousel ordering.

### 3. Clean and validate content before judging sufficiency

Extraction will remove known platform chrome, agreement/login/comment text and challenge content; prefer the narrowest complete post-text candidate; remove exact duplicates and nested parent/child containment duplicates; reject final-page identity mismatch; and constrain abnormal titles. A challenge/login/error signature, including the observed `300012` page, is `page_inaccessible`, never body text. The initial post-cleaning sufficiency policy will require at least one substantive block and 200 normalized characters, exposed as a text-only-specific configuration value so later evidence can revise it explicitly.

Alternative considered: reuse only the current raw character threshold. Rejected because the live audit showed that platform boilerplate and repeated containers can inflate length beyond the threshold.

### 4. Separate classification and generation into two persisted model boundaries

The classifier will receive only cleaned title/body and return strict JSON with `type`, `confidence` and `reason`. The system will commit that result, its model and prompt version, and `classificationSource=llm` before invoking generation. If deterministic extraction rejects the body, the system will instead record an `unsupported` decision with `classificationSource=extraction_gate`, the specific reason and no classifier call. Classification confidence is diagnostic; routing uses the validated `type`, while the classifier contract requires `unsupported` when no reliable dominant purpose exists.

Alternative considered: one model call that classifies and generates. Rejected because classification must be independently inspectable and an unsupported decision must prevent generation.

### 5. Translate V1 rules into four versioned strict schemas

The domain will expose one classification schema and a discriminated union of five internal card types: `interview_question_set`, `knowledge_framework`, `knowledge_point`, `single_knowledge`, and `experience_learning`. The three generator prompts are implementation artifacts derived from the V1 rules and carry independent versions. Changing prompt wording without changing semantics increments the prompt version; changing business fields or behavior requires an OpenSpec change.

Interview questions store the source wording, normalized wording, an AI-derived assessment focus and an exact source quote. They never contain an answer. Knowledge sources produce one `single_knowledge` card for one concept, or one `knowledge_framework` plus linked `knowledge_point` cards for three or more independent steps/modules/methods/subtopics. Experience cards preserve author-relative language, source quotes and source-bounded applicability. Missing source facts remain null or the V1 literal `原文未说明` rather than being invented.

Alternative considered: map the new output directly onto current OCR-oriented `knowledge-cards-v5`. Rejected because that contract requires evidence aliases, Evidence Block assessment and review behavior excluded from this workflow.

### 6. Use lightweight source quotes, not Evidence Blocks

Every generated question, knowledge content item and experience conclusion must carry a quote copied from the cleaned body. Validation checks that normalized quotes resolve to the same source snapshot and rejects the complete generation result on missing or unknown quotes. AI-derived assessment focus is explicitly marked as derived and cannot be presented as a source answer.

Alternative considered: omit source associations for the smaller workflow. Rejected because the V1 bad-case standard requires item-to-source correspondence and fidelity remains necessary even without the OCR evidence subsystem.

### 7. Persist text-only runs in an isolated table

A new `text_card_runs` table/repository will store safe source identity, status/stage, extracted title/body, extraction diagnostics, classification JSON/source/model/prompt version, selected template/version, result JSON, safe failure/unsupported information and timestamps. Raw share text, URL query/fragment, access tokens, HTML, image bytes and raw provider responses are never persisted or logged. This keeps debug state refreshable without changing `workflow_runs` semantics.

Alternative considered: add many nullable columns to `workflow_runs`. Rejected because those rows describe the existing OCR/review lifecycle and would blur lifecycle meanings.

### 8. Provide a dedicated additive web route

The existing OCR collection screen remains intact. A new text-only screen submits to the new API, polls the independent lifecycle and renders extraction, classification type/confidence/reason, selected template, generated typed cards and unsupported/failure states. A completed text-only result is not presented as reviewed, confirmed or indexed.

### 9. Separate deterministic evaluation from live acquisition evidence

The nine user-labelled sources will be represented by sanitized, human-confirmed title/body fixtures with three expected examples per class. Classification and generation assertions run only on fixed fixtures. A separate opt-in live audit uses access-bearing URLs ephemerally, blocks image/media requests, records only safe URLs and aggregate diagnostics, performs no OCR and treats access challenges as current environmental outcomes rather than regression failures.

### 10. Support an opt-in local user-operated browser session without challenge bypass

Anonymous Playwright access is not equivalent to the user's interactive browser session. The 2026-08-01 investigation observed both `300012` risk redirects and `300031` unavailable redirects for a source that the user could open interactively. Xiaohongshu's public `robots.txt` disallows generic automated crawling, and the public sharing platform documents publishing/share capabilities rather than a general note-reading API. The text-only workflow is therefore bounded to user-initiated, one-link-at-a-time personal use and MUST NOT add CAPTCHA solving, automatic challenge retry, browser-fingerprint spoofing, bulk crawling or access-control bypass.

An operator MAY opt into a dedicated local Playwright user-data directory and complete login or verification manually in a visible browser. The application never reads the user's normal Chrome/Edge profile, never asks for or stores a password, never persists cookies in SQLite, and keeps the profile under an ignored local data directory. Anonymous ephemeral access remains the default. A configured local session may improve access but does not convert a `300012`, `300031`, login-only or unavailable page into supported content; those outcomes still stop before either LLM.

Challenge classification occurs after narrow post-content extraction for weak page-shell phrases, but strong risk codes and challenge redirects remain immediate failures. This prevents ordinary login chrome from hiding an already available body while preserving a hard stop for actual platform access controls.

### 11. Align each generation call with one explicit frozen output contract

JSON mode guarantees parseable JSON but does not guarantee the frozen card schema. Each routed generation prompt therefore includes the complete required wrapper and type-specific field contract, including exact literals, nullable fields and the prohibition on additional keys. The generator validates the raw parsed object against the one routed result schema before applying source-fidelity validation; it does not first ask the model to satisfy the five-card-type union.

Schema failures remain terminal and are not automatically retried or repaired. The system records only bounded safe validation diagnostics (field path plus issue code) and never stores the raw provider response or invalid field values. Prompt-only clarification increments the template prompt version without changing any frozen business field or card type.

### 12. Allow an explicit Edge channel with a separate project profile

The optional local session may select Playwright Chromium or the locally installed Microsoft Edge channel. Chromium remains the default for backward compatibility. `msedge` uses the same dedicated-profile, loopback-proxy, one-link-at-a-time and no-challenge-bypass boundaries as Chromium. The login initializer and real extractor must use the same configured channel and project-owned profile directory. The application never points Edge at the operator's normal browser profile, so daily Edge data remains outside application scope.

### 13. Make the backend authoritative for knowledge hierarchy identifiers

The knowledge LLM contract will return only semantic draft content: single-card content or a framework plus source-ordered point content and source quotes. It will not generate `id`, `parentId`, `childId` or `knowledgeStructure`. After strict draft validation, the backend deterministically creates stable identifiers and constructs the final `knowledgeStructure` directly from the same materialized point objects. The assembled result must then pass the unchanged frozen knowledge-card schema and all existing source-fidelity and granularity validation before persistence.

This is contract construction, not retry or repair of an invalid frozen result: relationship fields never exist in provider output and therefore cannot diverge. Raw provider responses remain unpersisted. The final API, database and UI card fields remain unchanged.

## Risks / Trade-offs

- [Xiaohongshu DOM and access state change] → Maintain explicit challenge/boilerplate fixtures, safe classified failures and an opt-in live audit without claiming population-level stability.
- [Blocking images changes page rendering] → Depend only on DOM text that remains present after `domcontentloaded`; return unsupported/page-inaccessible rather than enabling image capture.
- [Nested duplicates distort classification] → Validate cleaned fixtures and add containment-aware deduplication before sufficiency and model calls.
- [LLM chooses a plausible but wrong primary purpose] → Use strict four-way classification, record rationale, retain nine human-labelled golden examples and treat labels as authority.
- [Generator fabricates missing details] → Require source-resolving quotes, nullable/missing-source conventions and whole-response rejection.
- [Two LLM calls add latency and cost] → Use deterministic extraction gates first, temperature zero, no retry beyond the existing bounded provider policy, and never call generation for unsupported content.
- [Isolated results do not appear in the library] → State this boundary in the UI; library integration requires a later change that defines trust/review semantics.

## Migration Plan

1. Add the isolated table and repository with a reversible migration; do not alter existing OCR tables.
2. Add domain contracts, deterministic fixtures and provider adapters behind new composition dependencies.
3. Add the extractor, workflow, service and API while leaving `/api/ingestions` untouched.
4. Add the dedicated web route and UI states.
5. Run unit, provider-contract, API, browser, UI and nine-fixture evaluations, then run the complete existing regression suite and strict OpenSpec validation.
6. Roll back by removing the additive route/composition and applying the down migration; existing OCR data and behavior remain available throughout.

## Open Questions

- None blocking implementation. Future library ingestion and human-review behavior are intentionally deferred to a separate change.
