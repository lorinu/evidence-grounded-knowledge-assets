## ADDED Requirements

### Requirement: Aggregate Evidence Blocks into complete knowledge candidates
The system SHALL generate knowledge candidates by identifying topics in validated Evidence Blocks and combining the blocks that support the same complete viewpoint. Candidate count MUST be determined by the distinct knowledge expressed by the source and MUST NOT be derived from sentence, OCR-region or Evidence Block count.

#### Scenario: Combine context supporting one viewpoint
- **WHEN** multiple Evidence Blocks provide a conclusion, dependent context or supporting explanation for the same viewpoint
- **THEN** the system generates one complete knowledge candidate that keeps those elements together and cites all supporting Evidence Blocks

#### Scenario: Keep an example with its conclusion
- **WHEN** an Evidence Block contains an example that explains a conclusion expressed in the same or another block
- **THEN** the system includes the example as support for that conclusion and does not generate an independent knowledge candidate from the example alone

#### Scenario: Keep distinct viewpoints separate
- **WHEN** the source contains multiple independently understandable viewpoints
- **THEN** the system generates separate knowledge candidates for those viewpoints even if they share vocabulary or a broad topic

#### Scenario: Do not promote dependent text
- **WHEN** a sentence or Evidence Block cannot independently express a complete viewpoint
- **THEN** the system uses it as context for a supported candidate or leaves it unpromoted instead of creating a sentence-level knowledge candidate

### Requirement: Enforce a fixed grounded-generation response
The knowledge-generation model MUST return schema-valid JSON containing a `knowledge_cards` array, and every returned card MUST contain a non-empty title, a complete distilled viewpoint, one or more `evidence_ids` that resolve to Evidence Blocks supplied in the generation request, a category, tags and explicitly non-grounded applicable scenarios.

#### Scenario: Accept a valid knowledge response
- **WHEN** the model returns JSON matching the required schema and every card cites one or more supplied Evidence Blocks
- **THEN** the system creates draft knowledge cards with those evidence bindings

#### Scenario: Reject malformed model output
- **WHEN** the model returns non-JSON output, an invalid schema, missing required card fields or an empty evidence reference list
- **THEN** the system records a classified generation-validation failure and creates no draft cards from that response

#### Scenario: Reject an unknown evidence reference
- **WHEN** a returned card cites an `evidence_id` that was not supplied to the model or cannot be resolved
- **THEN** the system rejects the affected generation result and does not fabricate or substitute evidence

#### Scenario: Reject duplicate card payloads
- **WHEN** the response contains duplicate knowledge candidates with the same normalized viewpoint and evidence references
- **THEN** the system does not create multiple review cards for the duplicate payloads

#### Scenario: Persist multiple viewpoints independently
- **WHEN** a valid response contains multiple distinct complete viewpoints
- **THEN** the system creates one independent draft Knowledge Card per viewpoint, records their ordered card IDs on the ingestion run and binds every card to the same immutable source and Evidence Blocks

### Requirement: Review complete knowledge cards instead of OCR fragments
The system SHALL make the generated knowledge card the unit of pending human review and SHALL present its distilled viewpoint, cited original Evidence Block text and corresponding source image together with confirm, edit and delete actions. The workbench MUST NOT create a separate review item for every contributing OCR region.

#### Scenario: Review a generated knowledge card
- **WHEN** a user opens a pending knowledge candidate
- **THEN** the interface displays the complete distilled viewpoint, its cited Evidence Blocks and the corresponding source image context in one reviewable card

#### Scenario: Confirm a knowledge card
- **WHEN** the user confirms a card whose viewpoint and evidence bindings pass grounding validation
- **THEN** the system records the confirmation and requests the existing transition to a confirmed knowledge asset

#### Scenario: Edit a knowledge card
- **WHEN** the user edits the distilled viewpoint
- **THEN** the system preserves the card as a draft and revalidates the edited viewpoint against its cited Evidence Blocks before allowing confirmation

#### Scenario: Delete a pending knowledge card
- **WHEN** the user deletes a generated candidate during review
- **THEN** the system removes that candidate from pending review without deleting its immutable source image, OCR regions or Evidence Blocks

#### Scenario: Inspect contributing OCR regions
- **WHEN** the user needs to inspect how cited source text was constructed
- **THEN** the interface can resolve the Evidence Block to its contributing OCR regions and original image locations without turning those regions into separate review cards
