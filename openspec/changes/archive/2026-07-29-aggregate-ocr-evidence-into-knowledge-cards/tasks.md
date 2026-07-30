## 1. Evidence Block Domain and Persistence

- [x] 1.1 Add Evidence Block and contributing-region reference types to `src/domain/types.ts`, including stable evidence IDs, merged text, source-image identity/order and original region locators
- [x] 1.2 Add a forward and rollback migration for Evidence Block persistence and one-run-to-many-card IDs without overwriting existing OCR-region records
- [x] 1.3 Extend database adapters and test helpers to store and resolve Evidence Blocks and their ordered OCR-region provenance

## 2. Deterministic Paragraph Construction

- [x] 2.1 Implement image grouping and deterministic region reading order using image order, vertical position and horizontal tie-breaking
- [x] 2.2 Implement configurable continuation and boundary rules using normalized vertical distance, available font size or bounding-box text height, indentation and punctuation
- [x] 2.3 Route validated OCR output through Evidence Block construction before knowledge generation and classify construction failures without falling back to region-per-review behavior
- [x] 2.4 Add unit tests covering continued lines, paragraph boundaries, list or heading boundaries, unavailable font metadata, irregular horizontal layout and image boundaries
- [x] 2.5 Add provenance tests proving every generated Evidence Block resolves to its unchanged source image and contributing OCR regions

## 3. Grounded Knowledge Aggregation

- [x] 3.1 Change the knowledge-generator port and DeepSeek request contract to accept ordered Evidence Blocks with stable `evidence_id` values
- [x] 3.2 Add the aggregation prompt rules for topic identification, content-determined card count, dependent-context merging and example-to-conclusion binding
- [x] 3.3 Define and enforce the fixed `knowledge_cards` JSON schema with required title, complete viewpoint, non-empty `evidence_ids` and existing card metadata
- [x] 3.4 Validate referenced Evidence Block IDs, reject unknown references and duplicate card payloads, and record classified validation failures without creating drafts
- [x] 3.5 Persist each generated candidate with its exact Evidence Block bindings and preserve the existing model, prompt-version and generation provenance
- [x] 3.6 Add generator and workflow tests for one viewpoint across multiple blocks, multiple distinct viewpoints, dependent sentences, attached examples, malformed JSON, unknown evidence IDs and duplicate candidates

## 4. Knowledge Card Review

- [x] 4.1 Update pending-review view models and APIs to expose knowledge candidates with their distilled viewpoint, cited Evidence Blocks and resolvable source-image context
- [x] 4.2 Replace flat OCR-fragment review rendering with one review unit per knowledge card while retaining drill-down access to contributing OCR regions
- [x] 4.3 Implement card-level confirm, edit and delete actions, including grounding revalidation after edits and source-evidence preservation after draft deletion
- [x] 4.4 Add responsive and keyboard-accessible states for reviewing card viewpoint, original evidence and source images
- [x] 4.5 Add API and UI tests proving OCR regions are not emitted as separate review cards and confirm, edit and delete operate on the knowledge candidate

## 5. End-to-End Verification

- [x] 5.1 Add representative multi-line, context-plus-conclusion and example-plus-conclusion fixtures to the evaluation corpus without encoding a fixed expected card count for all sources
- [x] 5.2 Verify the end-to-end chain from OCR Region through Evidence Block and Knowledge Candidate to human-reviewed Knowledge Card, including complete provenance resolution
- [x] 5.3 Run the unit, API, workflow and browser regression suites and document paragraph-boundary and knowledge-aggregation verification results
