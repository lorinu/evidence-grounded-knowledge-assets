# Evidence Block and Knowledge Aggregation Verification

## Scope

This change verifies the chain:

`OCR Region -> Evidence Block + semantic reliability -> Knowledge Candidate -> card-level reviewed Knowledge Card`.

The human-review boundary is the knowledge point plus its integrated paragraphs. OCR Regions remain immutable, optional diagnostic provenance and are not individual review tasks.

## Automated coverage

- Deterministic image and geometric reading order.
- Continued-line merging and punctuation, indentation, gap and image boundaries.
- Stable Evidence Block identifiers and contributing-region provenance.
- Fixed `evidence_assessments` plus `knowledge_cards` JSON, allowed reliability values, complete assessment coverage, unknown-evidence rejection and duplicate rejection.
- One ingestion producing multiple independent draft cards that share one source.
- Confirmation of image-backed cards while contributing OCR Regions remain `humanVerified=false`.
- Low or unknown semantic reliability is shown as a card-level warning, excludes the card from set-level batch confirmation, and remains resolvable through focused individual review.
- Integrated-paragraph revisions persisted separately from original block text and OCR provenance.
- Evidence ID, source-image hash, geometry and contributing-region integrity remain hard confirmation boundaries.
- Card confirmation, knowledge-point editing, paragraph editing, deletion and retrieval regression.
- Review UI contains one task per related source-generation set, preserves per-card decisions and audit, has no per-region verification controls, and remains responsive and accessible at 375px, 768px and 1440px.

## Acceptance boundary

Card count is content-determined. Verification checks semantic grouping behavior and provenance; it does not assert one global target count for every source. LLM semantic reliability is an explainable content-consistency assessment, not OCR provider confidence or calibrated character accuracy.

## Verified result

- Vitest: 14 files, 62 tests passed.
- Playwright: 26 responsive, accessibility and workflow tests passed across 375px, 768px and 1440px viewports.
- TypeScript typecheck and production build passed.
- ESLint and `git diff --check` passed.
- OpenSpec strict validation passed for `review-knowledge-with-integrated-evidence`.
