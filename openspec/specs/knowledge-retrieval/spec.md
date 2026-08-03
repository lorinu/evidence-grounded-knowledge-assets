# Knowledge Retrieval Specification

## Purpose
Define explainable retrieval over confirmed knowledge assets and the evaluation and interface behavior required for dependable reuse.

## Requirements

### Requirement: Retrieve confirmed knowledge assets
The system SHALL support keyword and natural-language queries over confirmed, indexed typed knowledge assets, SHALL classify or accept an override for `task_solving`, `practice` or `general` retrieval intent, SHALL rank independently useful leaf assets as primary results while retaining eligible parent frameworks and guides for overview needs, and MUST exclude drafts, failed cards and deleted cards from user-facing knowledge results.

#### Scenario: Keyword query
- **WHEN** the user searches with terms found in confirmed assets
- **THEN** the system returns ranked matching cards based on their confirmed content and evidence

#### Scenario: Natural-language query
- **WHEN** the user describes a concept or vague memory without using the original title
- **THEN** the system performs semantic retrieval and returns ranked confirmed cards that are relevant to the described need

#### Scenario: Task-solving query
- **WHEN** the user describes a task such as modifying a resume
- **THEN** the system prioritizes relevant confirmed `guide`, `step`, `framework` and source-provided `qa` assets and preserves navigation to their parent and source

#### Scenario: Interview-practice query
- **WHEN** the user asks to practice interviews or selects practice intent
- **THEN** the system prioritizes relevant confirmed `question` and `qa` leaf cards and allows question-only and source-answered results to be distinguished

#### Scenario: Retrieve one question from a collection
- **WHEN** one question inside a confirmed collection matches the query
- **THEN** the system can return that `question` or `qa` child directly without requiring the complete source collection to rank first

#### Scenario: Retrieve an overview
- **WHEN** the query asks for an overall method such as how to evaluate an Agent
- **THEN** the system can return the relevant `framework` parent and expose its ordered confirmed steps

#### Scenario: Exclude unconfirmed hierarchy context
- **WHEN** a confirmed child has a draft, failed or deleted parent
- **THEN** the system can return the confirmed child with source context but does not represent the parent as confirmed knowledge

### Requirement: Return explainable and traceable results
Every search result SHALL include the confirmed title, card type, answer status where applicable, one-sentence summary, relevant grounded content, a match explanation, supporting body-text or image-OCR evidence, the original source URL and available parent context.

#### Scenario: Inspect a matched result
- **WHEN** the user opens a search result
- **THEN** the system displays why it matched and allows navigation from each returned grounded point to its evidence and source

#### Scenario: Inspect a matched child result
- **WHEN** the user opens a matched step, question or Q&A result
- **THEN** the system displays why it matched and allows navigation to its evidence, source and active parent without requiring the parent to be the primary result

#### Scenario: Distinguish question and Q&A results
- **WHEN** a result set contains both question-only and source-answered interview assets
- **THEN** each result visibly identifies `not_provided` or `source_provided` answer status and does not imply that a question-only result contains a collected answer

#### Scenario: Matched evidence originates from an image
- **WHEN** a returned typed asset is supported by image OCR evidence
- **THEN** the result identifies the source image and can reveal its OCR text, localized original-image region, confidence availability/source and human-verification state without implying that an unavailable confidence was measured

### Requirement: Keep retrieval type-aware but evidence-grounded
The system SHALL include card type, task objective, question text, source-provided answer text, parent title, category, tags and grounded content in the searchable representation as applicable, but MUST base user-facing claims and match explanations only on confirmed stored assets and evidence.

#### Scenario: Index a question-only card
- **WHEN** a confirmed `question` card is indexed
- **THEN** its question, role or topic metadata and parent title are searchable while absent answer text contributes nothing to retrieval

#### Scenario: Index a Q&A card
- **WHEN** a confirmed `qa` card is indexed
- **THEN** both its grounded question and source-provided answer contribute to retrieval with preserved answer provenance

#### Scenario: Similar children share one parent
- **WHEN** several matching children belong to one collection or framework
- **THEN** ranking may group or diversify those children to avoid a single parent crowding out all other relevant sources while preserving each child's individual rank evidence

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

### Requirement: Support typed retrieval evaluation
The retrieval evaluation suite SHALL include versioned human-labeled task-solving, overview and interview-practice queries and SHALL measure target-leaf recall, parent-context correctness, card-type appropriateness, answer-status correctness, source diversity and evidence traceability.

#### Scenario: Evaluate resume task retrieval
- **WHEN** the golden query asks for help modifying a resume
- **THEN** evaluation checks that expected guide or step assets rank above unrelated cards and resolve to source evidence

#### Scenario: Evaluate interview practice retrieval
- **WHEN** the golden query asks for role-specific interview practice
- **THEN** evaluation checks that expected question and Q&A leaf cards are retrievable and their answer statuses remain correct

#### Scenario: Evaluate framework overview retrieval
- **WHEN** the golden query asks how to perform Agent evaluation overall
- **THEN** evaluation checks that the expected framework is returned with correct ordered-step context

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

### Requirement: Present task and practice retrieval within the search boundary
The dedicated search experience SHALL expose the detected retrieval intent and a user override, SHALL render typed results within the existing result hierarchy, and MUST NOT generate a synthetic task answer or interview answer outside the confirmed collection.

#### Scenario: Override detected intent
- **WHEN** the user changes the detected intent between task solving, practice and general
- **THEN** the system reruns or reranks the preserved query and clearly reflects the selected mode

#### Scenario: Review practice results on mobile
- **WHEN** question and Q&A results are displayed at 375px
- **THEN** question text, answer-status label, optional source-provided answer disclosure, parent context and evidence controls remain usable in a single-column layout

#### Scenario: No collected answer exists
- **WHEN** a matching question-only card has no source-provided answer
- **THEN** search displays it as a practice question and does not fill the answer using external model knowledge

### Requirement: Keep search usable across target viewports
The search input, result hierarchy, evidence disclosures and source actions SHALL remain usable at 375px, 768px and 1440px viewport widths.

#### Scenario: Review search results on mobile
- **WHEN** the user searches at a 375px viewport
- **THEN** result cards use a single-column hierarchy, long evidence text wraps without overflow and the user can return to the result list without losing the query
