## Why

The current product turns validated source evidence into a flat set of one-shape knowledge cards, but the intended product must support future task use: finding actionable guidance, retrieving individual interview questions, practicing source-provided question-and-answer pairs, and navigating from atomic knowledge back to an overall framework. A source-aware, typed and hierarchical knowledge model is needed before prompt tuning can reliably produce or retrieve the right unit.

## What Changes

- Introduce typed knowledge assets for `framework`, `step`, `guide`, `collection`, `question` and `qa`, with explicit parent-child relationships and deterministic child ordering.
- Separate question-only assets from source-provided Q&A assets through an explicit answer-status contract; the system must not invent an answer for a source that provides none.
- Replace flat viewpoint-only generation with source-structure analysis and evidence-grounded decomposition rules that decide when to preserve one guide, create a navigational parent, or create independently retrievable children.
- Expose deterministic short evidence aliases to the model and map them back to immutable internal evidence IDs before validation or persistence; safely normalize only schema-equivalent omissions and uniquely resolvable parent references, while rejecting unknown evidence, ambiguous or unresolved hierarchy, and cycles with classified generation errors.
- Treat all cards produced from one source generation set as one review task, while preserving one independent trust decision, revision trail and audit record per card.
- Allow the user to batch-confirm eligible cards after reviewing the set, automatically excluding cards with unresolved validation failures or low/unknown evidence reliability from the batch; individual edit, confirm and reject actions remain available.
- Make confirmed leaf cards the primary retrieval unit while preserving navigation to their parent card and source; support task-solving and interview-practice query intents without presenting external knowledge as collected evidence.
- Extend review, library, detail and search interfaces only as needed to display card type, hierarchy, answer availability and provenance; defer authoring, spaced repetition, generated answers and a general taxonomy-management UI.
- Add a deterministic golden-example suite covering an Agent-evaluation framework, a question-only interview list, an interview Q&A source and a natural-language resume guide.
- Define acceptance gates for decomposition correctness, answer provenance, evidence grounding, hierarchy integrity, task-oriented retrieval and responsive UI behavior.

## Capabilities

### New Capabilities

- `task-oriented-knowledge-structures`: Defines typed and hierarchical knowledge assets, source-structure classification, decomposition decisions, answer provenance and golden-example expectations.

### Modified Capabilities

- `grounded-knowledge-cards`: Changes the generated-card contract to typed parent and leaf drafts, makes a related card set one review-task context and preserves each card as the final confirmation unit.
- `knowledge-asset-management`: Adds lifecycle, persistence, review-task auditability, navigation and presentation requirements for related parent and child assets.
- `knowledge-retrieval`: Changes ranking and result behavior so task-solving and practice queries retrieve appropriate leaf assets and expose parent/source context.

## Impact

- Domain types and generator JSON schema for card type, type-specific content, hierarchy, ordering and answer status.
- DeepSeek prompt construction, deterministic evidence-alias mapping, bounded response normalization, classified validation errors, grounding validation and deterministic fake-provider fixtures.
- SQLite migrations and repository mapping for hierarchical cards and type-specific fields while preserving existing evidence and revision provenance.
- Ingestion workflow persistence for multiple related drafts and one review task per source generation set.
- Review-task state, membership and append-only per-card review events, including individual or batch decision provenance.
- Searchable representations, ranking inputs, result explanations and retrieval evaluation manifests.
- Review queue and workbench support for set-level progress, anomaly-focused review, eligible-card batch confirmation and per-card decisions, plus library, card detail and search-result presentation across 375px, 768px and 1440px viewports.
- Automated unit, integration, migration, retrieval and browser tests based on versioned synthetic golden examples; a controlled live-provider smoke may provide compatibility evidence, but no live-provider accuracy or production-stability claim is required by this proposal.
