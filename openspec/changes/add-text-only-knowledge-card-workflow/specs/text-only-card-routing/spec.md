## ADDED Requirements

### Requirement: Classify the primary expression purpose before generation
For every supported cleaned source, the system SHALL invoke a classification-only LLM and validate strict JSON containing exactly `type`, `confidence` and `reason`, where `type` is one of `interview`, `knowledge`, `experience` or `unsupported`; classification MUST use the source's primary expression purpose rather than isolated keywords.

#### Scenario: Classify question-only interview experience
- **WHEN** the source primarily records real job interview questions and most questions have no complete source-provided answers
- **THEN** the classifier returns `interview` even when the post contains personal introduction or brief reflection

#### Scenario: Classify reusable knowledge explanation
- **WHEN** the source primarily explains a reusable concept, method, process, framework, metric or sequence for learning
- **THEN** the classifier returns `knowledge` even when the title contains interview-related words

#### Scenario: Classify experience-derived judgment
- **WHEN** the source primarily expresses judgments, lessons or recommendations formed through the author's personal, professional, hiring or job-seeking experience
- **THEN** the classifier returns `experience` without turning the author's position into a universal fact

#### Scenario: Classify unsupported content
- **WHEN** the content is insufficient, outside the three classes, irreducibly mixed or too unreliable for faithful card generation
- **THEN** the classifier returns `unsupported` with a concise reason

### Requirement: Persist classification before routing
The system MUST persist the validated classification, confidence, reason, model, prompt version, time and decision source before invoking any generation prompt, and MUST make that classification independently retrievable after later success or failure.

#### Scenario: LLM classification succeeds
- **WHEN** a supported extraction receives a valid classifier response
- **THEN** the system commits it with `classificationSource=llm` before selecting a generator

#### Scenario: Extraction gate returns unsupported
- **WHEN** deterministic acquisition or sufficiency rules establish that directly available body text is unsupported
- **THEN** the system records an `unsupported` decision with `classificationSource=extraction_gate` and the extraction reason without calling the classifier

#### Scenario: Classifier output is invalid
- **WHEN** the classifier response is not valid JSON, violates the schema or contains an unknown type
- **THEN** the run fails with a classified safe provider-response error and does not invoke generation

### Requirement: Route exactly one generation contract
The system SHALL route `interview`, `knowledge` and `experience` to their respective versioned V1-derived prompts and strict schemas, and MUST NOT invoke a generator for `unsupported`.

#### Scenario: Route interview classification
- **WHEN** the persisted type is `interview`
- **THEN** the system invokes only the interview-question-set generator and records its template type and version

#### Scenario: Route knowledge classification
- **WHEN** the persisted type is `knowledge`
- **THEN** the system invokes only the knowledge-learning generator and records its template type and version

#### Scenario: Route experience classification
- **WHEN** the persisted type is `experience`
- **THEN** the system invokes only the experience-learning generator and records its template type and version

#### Scenario: Stop unsupported classification
- **WHEN** the persisted type is `unsupported`
- **THEN** the run ends as `unsupported` with its reason and no generation request

#### Scenario: Validate only the routed card family
- **WHEN** a supported classification is routed to generation
- **THEN** the prompt states the complete frozen wrapper and type-specific required fields and the response is validated against only that routed result schema before source-fidelity checks

#### Scenario: Report a schema mismatch safely
- **WHEN** the provider returns valid JSON that violates the routed frozen schema
- **THEN** the run fails without retry and exposes only bounded field paths and validation issue codes, never the raw provider response or invalid values

### Requirement: Generate interview question sets without answers
The interview generator SHALL return one `interview_question_set` containing nullable source-provided company and role, a title and source-ordered questions; every question MUST contain source wording, an optional faithful normalization, a concise AI-derived assessment focus and a source-resolving quote, and MUST NOT contain an answer.

#### Scenario: Generate source questions
- **WHEN** the source contains explicit interview questions or entries that can be directly restored as questions
- **THEN** the generator preserves those questions in source order, omits greetings and self-introduction workflow, and creates no additional questions

#### Scenario: Remove overview duplication
- **WHEN** a broad interview outline repeats later concrete questions
- **THEN** the output retains the concrete questions and does not duplicate the outline as separate questions

#### Scenario: Ignore non-question headings
- **WHEN** labels such as `项目深挖` or `并发 Agent / 上下文` name sections but cannot be directly restored as interview questions
- **THEN** the system does not create standalone questions from those labels

#### Scenario: Describe assessment focus
- **WHEN** the model can summarize the capability dimension assessed by a source question
- **THEN** it marks the assessment focus as AI-derived and does not include a standard answer or expand the underlying knowledge point

### Requirement: Generate knowledge cards at source-defined granularity
The knowledge generator SHALL create one `single_knowledge` card for one coherent concept, or one `knowledge_framework` parent plus source-ordered `knowledge_point` children when the source contains at least three relatively independent steps, modules, methods or subtopics; every substantive field MUST carry a source-resolving quote.

#### Scenario: Source explains one concept
- **WHEN** the source coherently explains one concept without at least three independently useful subtopics
- **THEN** the output contains one `single_knowledge` card and no artificial parent/child split

#### Scenario: Source contains a reusable multi-part framework
- **WHEN** the source contains at least three relatively independent steps, modules, methods or subtopics
- **THEN** the output contains one non-duplicative `knowledge_framework` and linked `knowledge_point` children in source order

#### Scenario: Parent and children avoid repetition
- **WHEN** a framework is decomposed
- **THEN** the parent provides only the core overview and ordered knowledge structure while each child contains its own detailed source-grounded content

#### Scenario: Backend constructs framework relationships
- **WHEN** a valid knowledge draft contains one framework and at least three source-ordered points
- **THEN** the backend generates stable framework and point identifiers, assigns every point's `parentId`, and derives every `knowledgeStructure` entry from that same point object rather than asking the LLM to duplicate relationship fields

#### Scenario: Preserve the frozen knowledge result
- **WHEN** the backend materializes a single or hierarchical knowledge draft
- **THEN** the final result still passes the existing frozen `single_knowledge`, `knowledge_framework` and `knowledge_point` schemas and all source-quote validation before persistence

### Requirement: Generate experience-learning cards without universalizing the author
The experience generator SHALL return one `experience_learning` card containing a title, source-explicit author background when available, experience context, content attribute, source-ordered conclusions with source-resolving quotes and a source-bounded applicable scenario.

#### Scenario: Preserve author-relative conclusions
- **WHEN** the source presents recommendations or judgments from personal or professional experience
- **THEN** the output attributes them to the author or experience context and does not rewrite them as industry consensus or universal fact

#### Scenario: Source omits author background
- **WHEN** the cleaned body does not explicitly establish the requested author background
- **THEN** the field remains null and the generator does not infer credentials

#### Scenario: Determine applicable scenario
- **WHEN** the source explicitly identifies a target audience, role, event or use context
- **THEN** the applicable scenario is extracted from that text; otherwise it is exactly `原文未说明`

### Requirement: Validate item-level source fidelity
Every generated interview question, knowledge item and experience conclusion MUST include a quote that resolves to the cleaned immutable source snapshot after documented normalization; the system MUST reject the complete generation result on invented information, unresolved quotes, semantic contradiction or a type-specific structure violation.

#### Scenario: Every item resolves to source text
- **WHEN** a generator returns a valid typed card set
- **THEN** each substantive item can be traced to its corresponding source quote and the stored source snapshot

#### Scenario: Generator invents missing content
- **WHEN** the model creates a question, answer, author fact, conclusion or applicability claim absent from the source
- **THEN** the system rejects the complete response and persists no partial generated result

#### Scenario: Generator returns invalid structure
- **WHEN** an interview result contains an answer, a multi-part knowledge source lacks its required hierarchy, a single concept is over-split, or an experience claim is universalized
- **THEN** the system rejects the complete result with a classified schema, structure or fidelity failure

### Requirement: Evaluate against human-labelled golden samples
The deterministic evaluation suite SHALL contain nine sanitized, human-confirmed text fixtures with exactly three authoritative examples for each supported classification and MUST keep live acquisition outcomes separate from classification and generation correctness.

#### Scenario: Evaluate classification labels
- **WHEN** the versioned nine-sample fixture suite runs
- **THEN** all three interview fixtures classify as `interview`, all three knowledge fixtures as `knowledge`, and all three experience fixtures as `experience`

#### Scenario: Evaluate routed structures
- **WHEN** the nine fixtures complete generation
- **THEN** every fixture invokes only its expected template and satisfies its V1 card structure, quote correspondence and bad-case assertions

#### Scenario: Live source becomes inaccessible
- **WHEN** an access-bearing live source later returns a challenge, login or unavailable page
- **THEN** the live audit records current acquisition status without changing the frozen fixture label or reporting a classifier regression
