## 1. Lock the Review-Boundary Contract

- [x] 1.1 Add regression tests proving a card backed by image Evidence Blocks can be confirmed when contributing OCR Regions have `humanVerified=false`
- [x] 1.2 Add regression tests proving one card that cites many OCR Regions produces one card-level review task and no required region-level decisions
- [x] 1.3 Update domain types and validation contracts to represent Evidence Block semantic reliability, assessment provenance, original text and optional reviewed text without conflating them with OCR provider confidence

## 2. Add Semantic Reliability Assessment

- [x] 2.1 Update the DeepSeek aggregation prompt to assess Evidence Blocks against post body text and neighboring paragraph context using `high`, `medium`, `low` or `unknown` plus a concise reason
- [x] 2.2 Extend the fixed JSON schema to return `evidence_assessments` and content-determined `knowledge_cards` with non-empty `evidence_ids`
- [x] 2.3 Validate assessment IDs, allowed reliability values, card references, duplicate candidates and malformed output before draft creation
- [x] 2.4 Persist assessment model, prompt version, time, reliability and reason separately from OCR provider confidence and API provenance
- [x] 2.5 Add model-adapter tests covering coherent paragraphs, ambiguous paragraphs, missing provider confidence, invalid assessment output, dependent context and example-to-conclusion grouping

## 3. Preserve Aggregate Evidence Revisions

- [x] 3.1 Add a forward and rollback migration for Evidence Block semantic assessments and separate reviewed-paragraph revisions without rewriting existing OCR Regions or block text
- [x] 3.2 Extend database adapters and retrieval models to resolve original text, reviewed text, effective text, reliability and the complete block-to-region-to-image provenance chain
- [x] 3.3 Implement paragraph-level revision persistence with reviewer identity/time and revalidation of every affected knowledge point
- [x] 3.4 Add persistence tests proving paragraph edits preserve the original Evidence Block, OCR text, coordinates, hashes and historical `human_verified` metadata

## 4. Move Confirmation to the Knowledge Card

- [x] 4.1 Remove the confirmation-service rule that requires every image OCR Region referenced by a card to be `humanVerified`
- [x] 4.2 Keep deterministic blocking for missing `evidence_ids`, invalid source locators, image-hash mismatch and unsupported revised knowledge points
- [x] 4.3 Treat `low` or `unknown` semantic reliability as a visible card-level review warning rather than a trigger for per-region verification
- [x] 4.4 Record one card-level confirmation as the user's review of the current knowledge point and all cited effective integrated paragraphs
- [x] 4.5 Add service and API lifecycle tests for card-level confirm, knowledge-point edit, paragraph edit and candidate delete while shared source evidence remains intact

## 5. Replace the OCR Checklist in the Review Workbench

- [x] 5.1 Remove the “逐条核验图片 OCR 证据” instruction, per-region verify controls and region-verification progress gate from the pending-review UI
- [x] 5.2 Render one review unit per knowledge card containing the distilled viewpoint, cited integrated paragraphs, reliability labels/reasons and associated source images
- [x] 5.3 Add card-level confirm, edit and delete actions, including paragraph editing that clearly distinguishes original and reviewed text
- [x] 5.4 Keep contributing OCR Regions available only as optional read-only diagnostic provenance if exposed, never as required review controls
- [x] 5.5 Verify keyboard operation, visible focus, error placement and layouts at 375px, 768px and 1440px

## 6. End-to-End Verification

- [x] 6.1 Add representative real-problem fixtures where one card depends on many OCR lines, context spans several paragraphs, and an example must remain attached to its conclusion
- [x] 6.2 Verify the full chain from OCR Region through Evidence Block and semantic assessment to knowledge card review, including separate OCR confidence and semantic reliability labels
- [x] 6.3 Verify that low-reliability content can be reviewed or revised once at paragraph/card level while evidence-integrity failures still block confirmation
- [x] 6.4 Run unit, persistence, API, workflow and browser regression suites and document the changed human-review boundary and compatibility behavior
