## ADDED Requirements

### Requirement: Construct paragraph-level Evidence Blocks
The system MUST transform valid localized OCR regions into paragraph-level Evidence Blocks before knowledge generation, MUST group regions by source image, MUST use deterministic image and region reading order, and MUST use documented distance, font-size or text-height, indentation and punctuation signals to decide whether adjacent regions belong to the same block.

#### Scenario: Merge continued lines into one Evidence Block
- **WHEN** adjacent OCR regions from the same image are close in reading order and their geometry, font-size or text-height, indentation and punctuation signals indicate that the text continues
- **THEN** the system creates one ordered Evidence Block containing their combined text

#### Scenario: Preserve a paragraph boundary
- **WHEN** adjacent OCR regions have a large normalized vertical gap, a strong layout change or punctuation and structure signals that indicate separate paragraphs
- **THEN** the system creates separate Evidence Blocks instead of merging the regions solely because they are vertically adjacent

#### Scenario: Keep images as deterministic boundaries
- **WHEN** sequential OCR regions belong to different source images
- **THEN** the system creates image-scoped Evidence Blocks and does not merge the regions across the image boundary

#### Scenario: Use text height when font size is unavailable
- **WHEN** the OCR provider does not expose a documented font-size value
- **THEN** the system uses bounding-box text height as the documented size proxy or treats the size signal as unavailable without inventing font metadata

### Requirement: Preserve Evidence Block provenance
Every Evidence Block MUST have a stable `evidence_id` and MUST preserve its merged text, source image identifier and order, contributing OCR-region identifiers, original region text and bounding-box locators so that downstream knowledge and review can resolve the block back to immutable source evidence.

#### Scenario: Resolve a block to its OCR regions
- **WHEN** downstream generation or review requests an Evidence Block by `evidence_id`
- **THEN** the system returns the block text and the ordered contributing OCR regions with their source-image and bounding-box provenance

#### Scenario: Reconstruct blocks without overwriting OCR evidence
- **WHEN** Evidence Block construction rules are rerun for a source
- **THEN** the system preserves the original OCR-region records and creates a traceable derived block result rather than overwriting localized OCR evidence

### Requirement: Hand off Evidence Blocks to knowledge generation
The system MUST supply validated, ordered Evidence Blocks rather than individual OCR regions as the image-text input to knowledge generation.

#### Scenario: Start knowledge generation from OCR text
- **WHEN** localized OCR regions have passed validation and Evidence Block construction succeeds
- **THEN** the system invokes knowledge generation with ordered Evidence Blocks and their stable `evidence_id` values

#### Scenario: Evidence Block construction fails
- **WHEN** valid localized OCR regions cannot be deterministically ordered or converted into provenance-preserving Evidence Blocks
- **THEN** the system records a classified evidence-construction failure and does not fall back to presenting every OCR region as an independent knowledge-review item
