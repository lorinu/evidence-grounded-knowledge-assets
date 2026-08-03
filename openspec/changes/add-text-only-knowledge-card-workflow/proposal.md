## Why

The existing Xiaohongshu ingestion path couples browser acquisition to ordered-image capture, OCR, Evidence Blocks, mixed-evidence construction and review. Text-rich posts therefore cannot use a small, predictable path that stops cleanly when directly extractable body text is unavailable. A separate text-only workflow is needed so users can turn ordinary text-dominant Xiaohongshu posts into rule-governed knowledge cards without invoking or changing the frozen OCR workflow.

## What Changes

- Add an independent text-only submission and run lifecycle for one Xiaohongshu share message or URL.
- Open the source with Playwright while blocking image and media requests, then extract only the title and directly available body text.
- Clean platform boilerplate, eliminate nested parent/child DOM duplicates, reject challenge/login/error pages, constrain abnormal titles and judge sufficiency only after cleaning.
- Return a normal `unsupported` outcome with the approved text-only boundary message when sufficient body text is unavailable; never fall back to OCR.
- Add a separate DeepSeek classification call that records exactly one of `interview`, `knowledge`, `experience` or `unsupported`, with confidence and reason, before any generation call.
- Route supported classifications to versioned generation prompts derived from `知识卡片生成规范 V1.md`, using separate strict schemas for interview question sets, single or hierarchical knowledge cards, and experience-learning cards.
- Preserve source fidelity through item-level source quotes, prohibit fabricated interview answers and unsupported generalization, and reject complete invalid model outputs rather than accepting partial cards.
- Add a dedicated web experience that exposes extracted text, classification, rationale, selected template, final cards or the unsupported/failure reason.
- Persist safe run diagnostics and generated results without storing raw share text, access-bearing query parameters or image/OCR artifacts.
- Add deterministic fixture regression for the nine approved samples and a bounded live-acquisition verification that records current accessibility separately from classification correctness.
- Preserve all existing OCR, image acquisition, Evidence Block, mixed-evidence, review, database and retrieval behavior without deletion or refactoring.

## Capabilities

### New Capabilities

- `text-only-source-acquisition`: Secure share-link normalization, browser-based text-only page access, body cleaning, challenge detection, sufficiency decisions and a hard no-image/no-OCR boundary.
- `text-only-card-routing`: Two-stage classification and type-specific knowledge-card generation governed by the approved V1 rules, strict schemas, source fidelity and golden-sample evaluation.
- `text-only-run-experience`: Independent run persistence, safe diagnostics, API lifecycle and responsive web presentation of extraction, classification, routing, results and unsupported/failure outcomes.

### Modified Capabilities

None. The existing `text-content-ingestion`, OCR, Evidence Block, grounded-card review and retrieval requirements remain unchanged.

## Impact

- Additive domain contracts and ports for text-only extraction, classification, generation and run persistence.
- A new Playwright text-only extractor and DeepSeek JSON adapters that do not depend on `OcrProvider`.
- New text-only workflow/service/API routes and an additive web route; the existing `/api/ingestions` and OCR collection experience remain intact.
- A small isolated persistence structure for text-only runs and typed result JSON rather than extending the existing OCR workflow state.
- New deterministic fixtures, provider-contract tests, API/UI tests, no-OCR spies, live-source audit tooling and strict OpenSpec validation.
