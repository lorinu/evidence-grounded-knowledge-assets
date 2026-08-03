## Why

The current parsing flow treats each localized OCR region as an independent item for human review, even though OCR regions are layout fragments rather than semantic knowledge units. This causes every ingestion run to expose fragmented lines, detached context and isolated examples instead of a content-determined set of complete, reviewable knowledge cards.

## What Changes

- Insert deterministic paragraph construction between localized OCR output and knowledge generation: group regions by source image, order them by image order and reading position, and merge related lines into paragraph-level Evidence Blocks using geometry, font and punctuation signals.
- Preserve the provenance of every Evidence Block through stable `evidence_id` values, source-image references and the identifiers and locations of its contributing OCR regions.
- Change knowledge generation to identify topics and aggregate Evidence Blocks that support the same viewpoint into complete knowledge candidates.
- Persist each complete viewpoint as an independent draft Knowledge Card; one ingestion can therefore produce multiple card IDs that share the same immutable source and Evidence Blocks.
- Require generation to return schema-valid JSON with cited `evidence_ids`; card count is determined by content rather than sentence count, dependent context stays with its viewpoint, and examples stay with the conclusions they explain.
- Change the review workbench from a flat OCR-fragment review to knowledge-card review showing the distilled viewpoint, supporting original evidence and source image, with confirm, edit and delete actions.
- Keep manual card merging as an exceptional fallback rather than the normal remedy for systematic fragmentation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `text-content-ingestion`: Replace direct region-level evidence handoff with deterministic paragraph-level Evidence Block construction while preserving OCR-region and source-image provenance.
- `grounded-knowledge-cards`: Generate a content-determined set of complete knowledge candidates from Evidence Blocks with fixed JSON and valid evidence references, and review those candidates as knowledge cards rather than flat OCR fragments.

## Impact

This change affects the post-OCR evidence-construction pipeline, the knowledge-generation request and response contract, evidence-reference validation, draft-card persistence, and the pending-review interface. The OCR provider and OCR model remain unchanged.
