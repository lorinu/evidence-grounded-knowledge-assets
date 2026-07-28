# Knowledge Retrieval Specification

## Purpose
Define explainable retrieval over confirmed knowledge assets and the evaluation and interface behavior required for dependable reuse.

## Requirements

### Requirement: Retrieve confirmed knowledge assets
The system SHALL support keyword and natural-language queries over confirmed, indexed knowledge assets and MUST exclude drafts, failed cards and deleted cards from user-facing results.

#### Scenario: Keyword query
- **WHEN** the user searches with terms found in confirmed assets
- **THEN** the system returns ranked matching cards based on their confirmed content and evidence

#### Scenario: Natural-language query
- **WHEN** the user describes a concept or vague memory without using the original title
- **THEN** the system performs semantic retrieval and returns ranked confirmed cards that are relevant to the described need

### Requirement: Return explainable and traceable results
Every search result SHALL include the confirmed title, one-sentence summary, relevant knowledge points, a match explanation, supporting body-text or image-OCR evidence and the original source URL.

#### Scenario: Inspect a matched result
- **WHEN** the user opens a search result
- **THEN** the system displays why it matched and allows navigation from each returned grounded point to its evidence and source

#### Scenario: Matched evidence originates from an image
- **WHEN** a returned knowledge point is supported by image OCR evidence
- **THEN** the result identifies the source image and can reveal its OCR text, localized original-image region, confidence availability/source and human-verification state without implying that an unavailable confidence was measured

### Requirement: Ground retrieval output in saved assets
The system MUST base result explanations on stored confirmed assets and their evidence and MUST NOT present external model knowledge as if it came from the user's collection.

#### Scenario: Model generates a result explanation
- **WHEN** an LLM is used to explain relevance
- **THEN** the explanation references only retrieved card data and the response identifies the supporting asset and evidence

#### Scenario: No relevant confirmed asset exists
- **WHEN** retrieval does not find a result above the configured relevance threshold
- **THEN** the system reports that no sufficiently relevant confirmed knowledge asset was found instead of fabricating an answer

### Requirement: Support retrieval evaluation
The system SHALL expose deterministic evaluation inputs and outputs sufficient to measure target-card recall, ranking quality and source traceability against a human-labeled query set.

#### Scenario: Run retrieval evaluation
- **WHEN** an evaluator runs the versioned retrieval test set
- **THEN** the system records the query, expected assets, returned ranking, configuration version and computed retrieval metrics without using model self-evaluation as the sole label

### Requirement: Provide a dedicated knowledge-search experience
The system SHALL provide a dedicated search surface that preserves the user's query, communicates retrieval progress and presents ranked card results with a consistent visual hierarchy.

#### Scenario: Search from the application shell
- **WHEN** the user starts a search from any primary product surface
- **THEN** the application opens the search experience with the query preserved and displays the resulting ranked knowledge assets

#### Scenario: Inspect result evidence
- **WHEN** the user reviews a search result
- **THEN** the title, summary, match reason and matched knowledge points are scannable before evidence details, and evidence can be expanded without losing the result context

#### Scenario: No relevant result exists
- **WHEN** no confirmed asset meets the relevance threshold
- **THEN** the search experience explains that no sufficiently relevant collected knowledge was found and does not visually imply that an external answer was generated

### Requirement: Keep search usable across target viewports
The search input, result hierarchy, evidence disclosures and source actions SHALL remain usable at 375px, 768px and 1440px viewport widths.

#### Scenario: Review search results on mobile
- **WHEN** the user searches at a 375px viewport
- **THEN** result cards use a single-column hierarchy, long evidence text wraps without overflow and the user can return to the result list without losing the query
