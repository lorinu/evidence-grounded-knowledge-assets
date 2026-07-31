# Task-Oriented Knowledge Structures Specification

## Purpose
Define how validated sources are classified and decomposed into evidence-grounded, task-oriented card structures for future retrieval, practice and use.

## Requirements

### Requirement: Classify source knowledge structure
The system SHALL classify each validated source into one primary knowledge structure before creating card drafts, using exactly one of `framework`, `guide`, `question_collection` or `qa_collection`, and SHALL record the classification, model, prompt version and source evidence used for the decision.

#### Scenario: Source presents an ordered method
- **WHEN** a source explains one overall method through multiple ordered stages that remain useful independently
- **THEN** the system classifies the source as `framework` and makes the stage order available to decomposition

#### Scenario: Source presents one task-focused narrative
- **WHEN** a source uses natural language to explain one task such as improving a resume and its parts do not form independently useful knowledge units
- **THEN** the system classifies the source as `guide` rather than splitting it because of paragraph, sentence, image or Evidence Block boundaries

#### Scenario: Source lists questions without answers
- **WHEN** a source contains interview or practice questions but supplies no answer for those questions
- **THEN** the system classifies it as `question_collection` and records that answers were not provided

#### Scenario: Source supplies question-answer pairs
- **WHEN** a source contains distinguishable questions and source-provided answers
- **THEN** the system classifies it as `qa_collection` and preserves each supported question-answer association

### Requirement: Generate typed task-oriented cards
The system SHALL generate new drafts using the card types `framework`, `step`, `guide`, `collection`, `question` and `qa`; every generated card MUST contain a stable draft identifier, type-appropriate structured content and at least one valid source `evidence_id`.

#### Scenario: Generate a framework set
- **WHEN** a source is classified as a framework with independently useful ordered stages
- **THEN** the system creates one `framework` parent card and one ordered `step` child card for every supported stage

#### Scenario: Generate one guide
- **WHEN** a source is classified as a single task-focused guide whose sections do not independently satisfy the decomposition rule
- **THEN** the system creates one `guide` card with a task objective, organized guidance and cited evidence without manufacturing child cards

#### Scenario: Generate a question collection
- **WHEN** a source is classified as a question collection
- **THEN** the system creates one `collection` parent card and one independently retrievable `question` child card for each distinct supported question

#### Scenario: Generate a Q&A collection
- **WHEN** a source is classified as a Q&A collection
- **THEN** the system creates one `collection` parent card and one independently retrievable `qa` child card for each distinct supported question-answer pair

### Requirement: Decompose by independent future use
The system MUST create a child card only when that child can be independently understood, retrieved, practiced or used to perform a task, and MUST NOT split content solely because of length, sentence boundaries, paragraph boundaries, image boundaries or Evidence Block count.

#### Scenario: Context depends on a conclusion
- **WHEN** a sentence, example or explanation cannot express an independently useful point without its surrounding conclusion
- **THEN** the system keeps it in the same card as that conclusion

#### Scenario: Step can guide an action independently
- **WHEN** one supported stage has a clear purpose and enough source-grounded detail to guide that stage independently
- **THEN** the system creates a `step` child while retaining its relationship to the framework parent

#### Scenario: Duplicate content appears in multiple source regions
- **WHEN** body text and OCR Evidence Blocks repeat equivalent knowledge
- **THEN** the system generates one logical card or card section and retains all required evidence references instead of duplicating the card

### Requirement: Maintain valid card hierarchy
After any permitted provider-boundary normalization, every generated card set SHALL form an acyclic hierarchy with at most one parent level in the MVP; each child MUST reference a parent from the same source and generation set, and siblings MUST have unique deterministic sequence values.

#### Scenario: Validate a generated hierarchy
- **WHEN** a model response contains parent and child draft identifiers
- **THEN** after permitted normalization the system accepts the hierarchy only if all parent references resolve, no card references itself, no cycle exists, the depth is at most two cards and sibling order is unique

#### Scenario: Normalize a uniquely resolvable parent
- **WHEN** a child cites a malformed parent identifier but its card type and the returned generation set contain exactly one legal parent
- **THEN** the provider adapter may deterministically bind the child to that parent before validating the complete hierarchy

#### Scenario: Model returns an ambiguous parent or genuine orphan
- **WHEN** a child cites a malformed parent identifier and the returned generation set contains no legal parent or more than one legal parent
- **THEN** the system rejects the complete generated card set with a classified structure error and persists no partial hierarchy

#### Scenario: Model returns a cycle or excessive hierarchy depth
- **WHEN** a hierarchy contains a cycle or its depth exceeds the MVP boundary
- **THEN** the system rejects the complete generated card set with a classified structure error and persists no partial hierarchy

#### Scenario: Parent draft is rejected during review
- **WHEN** a user rejects a parent draft before any related child has been confirmed
- **THEN** the system presents the effect on its children and does not leave hidden or orphaned child drafts

### Requirement: Preserve answer provenance
Every `question` or `qa` card SHALL carry an answer status of `not_provided` or `source_provided`; a `question` card MUST NOT contain an answer, and a `qa` card MUST separately identify question evidence and answer evidence that the source presents as one associated pair.

#### Scenario: Question has no source answer
- **WHEN** the source provides a practice question without an answer
- **THEN** the system creates a `question` card with `answer_status=not_provided` and does not use model knowledge to fill an answer

#### Scenario: Source provides an answer
- **WHEN** the source explicitly associates an answer with a question
- **THEN** the system creates a `qa` card with `answer_status=source_provided`, non-empty `question_evidence_ids` and non-empty `answer_evidence_ids` that resolve independently to the associated source content

#### Scenario: Answer association is ambiguous
- **WHEN** the system cannot establish from source evidence which answer belongs to a question
- **THEN** it creates no `qa` card for that pair and either retains a grounded `question` card or reports the ambiguity for review

### Requirement: Maintain a versioned golden decomposition suite
The system SHALL provide deterministic, synthetic, non-sensitive golden examples with human-authored expected structures and SHALL evaluate generation output against card type, hierarchy, ordering, answer status and evidence-reference expectations without treating model self-evaluation as the ground truth.

#### Scenario: Agent-evaluation framework fixture
- **WHEN** the golden Agent-evaluation source contains an overall method and the supported stages positioning, standard setting, evaluation-set construction, execution and attribution, robustness and regression
- **THEN** evaluation expects one `framework` parent and ordered `step` children covering those supported stages without one-card-per-sentence fragmentation

#### Scenario: Question-only interview fixture
- **WHEN** the golden role-specific interview source contains distinct questions and no answers
- **THEN** evaluation expects one `collection` parent, one `question` child per expected question, `answer_status=not_provided` and no generated answer text

#### Scenario: Interview Q&A fixture
- **WHEN** the golden interview source provides distinct questions with answers
- **THEN** evaluation expects one `collection` parent and one evidence-grounded `qa` child per expected pair with `answer_status=source_provided`

#### Scenario: Resume-guide fixture
- **WHEN** the golden resume source explains one coherent resume-improvement task in natural language
- **THEN** evaluation expects one organized `guide` card unless a human-authored expectation explicitly identifies an independently usable child

#### Scenario: Run the decomposition gate
- **WHEN** the versioned golden suite is executed
- **THEN** it reports exact-structure pass or failure per fixture plus aggregate type, parent-link, order, answer-status and evidence-reference accuracy

### Requirement: Enforce the deterministic acceptance gate
The change MUST NOT be considered complete unless every deterministic golden decomposition fixture passes its exact expected structure, every labeled retrieval query returns its required target and context within the configured top five results, every typed result has correct answer status and resolvable evidence, all invalid hierarchy and answer-provenance cases are rejected, and all required responsive interface checks pass; these fixture results MUST NOT be represented as live-source or general model accuracy.

#### Scenario: All deterministic gates pass
- **WHEN** the implementation is evaluated with the versioned fake or mocked-provider fixtures and labeled retrieval queries
- **THEN** all four decomposition fixtures pass, required target recall at five is 100% for the labeled query set, parent-context correctness is 100%, answer-status correctness is 100%, evidence traceability is 100%, invalid cases are rejected and required viewport checks pass

#### Scenario: One deterministic gate fails
- **WHEN** any expected structure, required top-five target, parent context, answer status, evidence link, invalid-case rejection or required viewport check fails
- **THEN** the change remains incomplete and the exact failing fixture or scenario is reported

#### Scenario: Report acceptance scope
- **WHEN** deterministic acceptance results are documented
- **THEN** the report identifies fixture, provider mode, prompt/schema version and retrieval configuration and explicitly states that no live-source or population-level accuracy conclusion was established

#### Scenario: Run an optional live-provider compatibility smoke
- **WHEN** all deterministic gates pass and the configured live provider is invoked against already acquired Evidence Blocks
- **THEN** the report treats the result only as compatibility evidence for the prompt, evidence-alias mapping, response parser and validator and does not use it to claim live-source accuracy, webpage acquisition success, OCR reliability or production stability
