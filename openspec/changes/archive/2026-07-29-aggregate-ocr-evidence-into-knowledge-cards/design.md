## Context

The ingestion pipeline already preserves localized OCR regions with source-image identifiers, order and bounding boxes, and the knowledge workflow already requires grounded claims and human confirmation. The missing layer is a semantic boundary between those systems: localized OCR regions currently become review evidence at their extraction granularity, so line wrapping and layout segmentation leak into knowledge generation and the review queue.

The design introduces two explicit transformations:

```text
OCR Region -> Evidence Block -> Knowledge Candidate -> Human-reviewed Knowledge Card
```

OCR remains responsible for recognizing and locating text. Evidence construction restores paragraph context. Knowledge aggregation determines semantic card boundaries. Human review operates on those cards while retaining access to all source evidence.

## Goals / Non-Goals

**Goals:**

- Build deterministic paragraph-level Evidence Blocks from OCR regions without changing the OCR provider or model.
- Preserve a reversible provenance chain from every knowledge candidate to Evidence Blocks, OCR regions and source images.
- Generate a content-determined set of complete knowledge candidates instead of one candidate per OCR fragment or sentence.
- Enforce a fixed JSON response contract and reject invalid or ungrounded model output.
- Make the knowledge card, not the OCR region, the unit of confirmation, editing and deletion.

**Non-Goals:**

- Retrain, replace or tune the OCR model.
- Perform general visual understanding beyond localized text recognition.
- Automatically confirm or publish generated knowledge without human review.
- Depend on routine manual merging to repair systematic fragmentation.
- Define a fixed target number of cards per source.

## Decisions

### 1. Add an explicit Evidence Block model

Each Evidence Block has a stable `evidence_id`, merged text, source `image_id` and `image_order`, an ordered list of contributing OCR-region identifiers, and the regions' original bounding boxes. Evidence Blocks remain derived evidence; they do not overwrite localized OCR records.

Keeping both representations makes paragraph construction repeatable and lets the review workbench render original evidence even if merge rules evolve.

### 2. Construct Evidence Blocks deterministically within each image

The constructor groups regions by image, orders images by `image_order`, and orders regions within an image by vertical position with horizontal position as a deterministic tie-breaker. Adjacent regions are merged only when configured geometry, font-size and punctuation signals indicate continuation.

Vertical gap is normalized against the participating regions' text or bounding-box height so the rule is not tied to one image resolution. When the OCR provider does not expose font size, bounding-box height is used as the documented proxy. Terminal punctuation, list or heading markers, strong indentation changes and large vertical gaps act as boundaries. Evidence Blocks do not cross image boundaries; the later semantic aggregation step can cite blocks from multiple images.

This deterministic layer is preferred over asking the language model to reconstruct raw reading order because its decisions are reproducible and independently testable.

### 3. Aggregate knowledge from Evidence Blocks using a fixed contract

The model receives ordered Evidence Blocks with stable identifiers and returns one JSON object:

```json
{
  "knowledge_cards": [
    {
      "title": "string",
      "viewpoint": "string",
      "evidence_ids": ["evidence-id"],
      "category": "string",
      "tags": ["string"],
      "applicable_scenarios": ["string"]
    }
  ]
}
```

The generation instructions require the model to identify topics, combine blocks supporting the same viewpoint, keep dependent context with that viewpoint, and keep examples with the conclusions they explain. The number of cards is determined by distinct complete viewpoints in the content, not by sentence or Evidence Block count.

The server validates the response against the JSON schema, rejects unknown or empty `evidence_ids`, requires at least one cited Evidence Block per card, and rejects duplicate card payloads before creating drafts. Model output never creates or rewrites source evidence.

Each returned object becomes one independent draft Knowledge Card with one grounded knowledge point whose statement is the complete `viewpoint`. Existing card metadata remains available: the viewpoint is also used as the one-sentence summary, while category, tags and explicitly non-grounded applicable scenarios retain their existing provenance treatment.

Programmatic validation complements prompt constraints: prompting guides semantic grouping, while schema and reference validation enforce the parts that can be checked deterministically.

### 4. Preserve card-to-source traceability

Each draft knowledge card stores the exact Evidence Block references returned for its viewpoint. Resolving those references yields the original merged text, contributing OCR regions and source image. Editing a viewpoint triggers the existing grounding validation before confirmation; editing does not silently replace the cited source.

One ingestion run can create multiple independent draft cards. The run records their ordered `cardIds` and keeps `cardId` as the first candidate for backward-compatible navigation. All candidates share one persisted source document and its immutable Evidence Blocks; deleting one candidate does not delete shared evidence or sibling candidates.

### 5. Review knowledge candidates as cards

The pending-review interface iterates over knowledge candidates rather than OCR regions. Each card presents:

- the distilled viewpoint;
- the cited original Evidence Block text;
- the corresponding source image or image region;
- confirm, edit and delete actions.

Confirm promotes the validated draft through the existing lifecycle. Edit keeps the card in draft until its grounding is revalidated. Delete removes the draft candidate from pending review without deleting the immutable source, OCR regions or Evidence Blocks.

Manual merging can be added later as an exception path if observed failures justify it, but it is not the primary mechanism for this change.

## Risks / Trade-offs

- **[Incorrect line merging]** Related layout does not always imply shared meaning. → Keep merge rules deterministic and conservative, preserve contributing regions, and test paragraph boundaries independently from knowledge aggregation.
- **[Multi-column or irregular layouts]** Vertical ordering alone can interleave unrelated text. → Use horizontal position as a deterministic tie-breaker and treat strong horizontal or indentation changes as boundaries rather than unconditional continuation.
- **[Unavailable font metadata]** The OCR provider may not return font size. → Use bounding-box text height as a documented proxy and allow the font signal to be absent.
- **[Model over-merges distinct viewpoints]** Reducing fragmentation can create overly broad cards. → Require explicit evidence references, retain card-level editing/deletion, and measure semantic completeness separately from card-count reduction.
- **[Model still generates sentence-level cards]** Prompt constraints are not absolute. → Use the fixed response contract, reject duplicate payloads, and evaluate the generation behavior on representative multi-line and example-plus-conclusion cases.
- **[Existing drafts use region-level references]** New and old drafts may have different evidence granularity. → Apply the new pipeline to newly parsed sources; do not silently rewrite existing drafts.

## Migration Plan

1. Add Evidence Block and one-run-to-many-card persistence while retaining existing OCR-region records and the first-card compatibility field.
2. Route newly completed ingestions through Evidence Block construction and schema-validated aggregation.
3. Update the review workbench to resolve card citations through Evidence Blocks.
4. Leave existing pending drafts unchanged unless an explicit reprocessing action is introduced separately.
5. Roll back by disabling the new routing for future ingestions; preserved OCR regions allow the prior flow to continue without source-data loss.

## Open Questions

- The initial vertical-gap, indentation and punctuation thresholds must be calibrated against representative parsed images before being treated as stable defaults.
- Whether a future exceptional card-merge action is needed should be decided from observed post-release review behavior, not assumed in this change.
