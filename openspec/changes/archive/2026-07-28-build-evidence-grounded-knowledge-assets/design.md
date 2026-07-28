## Context

The repository now contains a functional TypeScript MVP with text ingestion, evidence grounding, human confirmation, storage, hybrid retrieval and a route-oriented web interface. The previous plan treated image-dominant posts as unsupported. That boundary does not match the real collection journey: the user supplies an ordinary Xiaohongshu share URL, and useful post content is frequently embedded in ordered images. This revision adds bounded image OCR while preserving the evidence and human-confirmation constraints.

The MVP remains a single-user web application that turns one submitted Xiaohongshu share URL at a time into a source-grounded, human-confirmed knowledge asset. The user is not required to upload screenshots or copy body text. Xiaohongshu page and image availability is variable, so access or OCR failure is a normal product state rather than a reason to infer unavailable content.

The durable product value comes from three boundaries:

1. **Evidence-grounded Knowledge Cards**: every source claim points to verifiable body text or a localized OCR region in a preserved source image.
2. **Human-in-the-loop promotion**: AI output is a draft; explicit confirmation creates a trusted asset.
3. **Task-aware Retrieval readiness**: future project-context retrieval can build on structured, traceable assets, but is not implemented now.

## Goals / Non-Goals

**Goals:**

- Provide an end-to-end submit → extract → ground → confirm → store → retrieve workflow.
- Preserve raw source text and stable evidence references.
- Preserve ordered source images, OCR runs, localized text regions and model provenance.
- Prevent unsupported or unconfirmed content from entering the trusted search corpus.
- Support keyword and semantic retrieval with evidence-backed match explanations.
- Keep model, prompt, extraction and human-revision provenance auditable.
- Define a human-labeled evaluation path before feature implementation is declared successful.
- Provide a mobile-first collection journey and a coherent application shell for Dashboard, pending review, library, card detail and search.
- Make point-to-evidence review efficient at desktop and mobile viewport sizes.
- Establish a reusable visual system and require browser-based visual acceptance at representative viewport sizes and data densities.

**Non-Goals:**

- General image understanding, object interpretation and chart reasoning beyond localized OCR.
- Audio transcription or video understanding.
- Automatic synchronization of a Xiaohongshu favorites collection.
- Daily recommendations, spaced review or next-review scheduling.
- Task-aware project retrieval or project-workspace integration.
- Browser extensions, native share-sheet integration, collaboration or multi-user authorization.
- Training or fine-tuning a model from user revisions.
- A complete corporate brand identity, marketing website or native mobile application.
- Native operating-system share-sheet integration; the MVP starts from a copied Xiaohongshu link.

## Decisions

### 1. Use a TypeScript modular monolith

Implement the MVP as a TypeScript application with a web UI, HTTP API and background workflow modules in one repository. Use the existing Node package as the root and keep domain modules separated so extraction, generation, storage and retrieval can be tested independently.

**Rationale:** A modular monolith minimizes deployment and coordination cost for a single-user MVP while preserving boundaries that can later become services.

**Alternatives considered:**

- Python/FastAPI provides a mature LangGraph ecosystem but introduces a second project runtime beside the existing Node package.
- Separate frontend, API and worker services provide isolation but add operational complexity before product value is validated.

### 2. Use LangGraph.js only for stateful AI workflows

Use `@langchain/langgraph` for two explicit graphs:

**Ingestion graph**

```text
safe_fetch_post
  → extract_body_and_ordered_images
  → ocr_images
  → deduplicate_and_order_text
  → build_text_and_image_evidence
  → understand_knowledge
  → structure_draft
  → validate_grounding
  → persist_draft
```

The graph ends with `awaiting_review`. Human confirmation is an explicit application action, not an implicit LLM decision.

**Retrieval graph**

```text
understand_query
  → retrieve_candidates
  → rank_candidates
  → build_grounded_results
```

CRUD, validation and ordinary persistence remain conventional application services rather than LangGraph nodes.

**Rationale:** LangGraph is useful for observable state transitions and retryable AI steps but would obscure simple deterministic operations if used as the entire application framework.

### 3. Treat page and image acquisition as bounded adapters with safe failure

Define a `ContentExtractor` interface and an initial Xiaohongshu extractor for post metadata, ordered body blocks and ordered image references. Validate the original URL, image URL and every redirect against an allowlist, resolve destinations, limit redirects, response size and time, and reject loopback, private, link-local and reserved destinations.

In proxy/TUN environments, synthetic DNS results in `198.18.0.0/15` remain disallowed. Before implementation depends on live Xiaohongshu access, a technical spike must validate a safe fetch path that separates trusted proxy transport from application destination authorization, without weakening the SSRF rule. The accepted mechanism must still validate the intended hostname, redirect chain, response type and size.

Extraction produces ordered text blocks and image references with stable locators, source metadata and fingerprints. Original image bytes or a durable authorized snapshot are preserved when policy permits. A deterministic sufficiency policy runs after OCR and evidence construction. It accepts useful body text, useful image OCR, or both, while excluding boilerplate and low-quality OCR.

**Rationale:** The source page structure and accessibility can change. An adapter localizes that volatility, while safe failure prevents hallucinated cards and SSRF exposure.

**Alternative considered:** Requiring screenshot upload or pasted text would simplify acquisition but violates the real input contract. Browser automation or an approved fetch sidecar can be considered in the safety spike, but neither may bypass destination validation.

### 4. Make evidence binding a relational invariant

Represent each grounded knowledge point separately from typed evidence:

```text
source_documents
  ├── source_images
  │     └── ocr_regions
  ├── text_evidence_spans
  ├── image_evidence_regions
  └── knowledge_cards
        ├── card_versions
        ├── knowledge_points
        │     └── point_evidence → typed evidence
        ├── ai_suggestions
        └── user_notes
```

A body-text evidence span stores an exact quote, source-block locator and offsets where available. An image evidence region stores at least `image_id`, `image_order`, `image_hash`, `ocr_text`, `bounding_box`, nullable `confidence`, `confidence_source`, `human_verified`, `ocr_provider`, `ocr_model` and `ocr_model_version`. `bounding_box` uses a documented coordinate convention and remains tied to the immutable image hash. `confidence` is `null` when the provider does not return a documented region-level confidence; `confidence_source` records whether a value is provider-supplied, derived under a versioned method, or unavailable. The system never invents a score. Confirmation requires every grounded knowledge point to have at least one reference whose quote and locator can be deterministically verified against the immutable text snapshot or OCR region. AI-suggested scenarios and user notes use separate record types.

**Rationale:** A free-form evidence string cannot enforce traceability or survive card revisions. Explicit joins make unsupported claims detectable and testable.

### 5. Separate draft creation from asset promotion

Cards begin in `draft`. The confirmation API accepts title and knowledge-point revisions, validates all evidence bindings in a transaction, records the user revision and promotes the card to `confirmed`. Only confirmed cards are eligible for indexing.

If an edit changes a grounded statement, the client must retain or choose supporting evidence and the server revalidates it. An unsupported extension can instead be saved as a user note or AI suggestion.

**Rationale:** “Generated” and “trusted” are materially different states. Persisting both preserves the human decision boundary and enables meaningful acceptance/edit-rate evaluation.

### 6. Use SQLite persistence with hybrid local retrieval

Use SQLite for source, card, revision, evidence and workflow state. Use SQLite FTS5 for lexical retrieval. Store provider-generated embedding vectors with version metadata and compute vector similarity through a replaceable retrieval adapter suitable for the expected personal-MVP corpus. Combine lexical and semantic rankings with deterministic reciprocal-rank fusion, then apply a configurable relevance threshold.

Only confirmed, non-deleted, successfully indexed card versions enter either index. Index updates use an outbox-style pending record so a persisted confirmed asset is never lost when embedding generation fails.

**Rationale:** SQLite keeps the MVP local and operationally simple. The adapter boundary allows migration to a dedicated vector database if corpus size or concurrent use later requires it.

**Alternatives considered:**

- Vector-only retrieval weakens exact-title and keyword matching.
- A hosted vector database adds infrastructure and data-governance complexity before scale requires it.

### 7. Separate OCR from knowledge understanding and validate both deterministically

Use DeepSeek V4 Flash as the knowledge-understanding and card-structuring provider. Define a separate `OcrProvider` whose preferred first implementation calls Alibaba Cloud Model Studio/DashScope Qwen OCR API for image text recognition and text-region localization. OCR is a bounded LangGraph node or tool invoked by workflow state; it is not an autonomous agent and does not decide product policy.

Compare `qwen3.5-ocr` with the pinned `qwen-vl-ocr-2025-11-20` snapshot on the same user-authorized images before selecting the MVP model. Evaluation may use the current model alias, but production configuration must pin an exact model/version after selection so results do not drift silently. The application sends verified image bytes as Base64 Data URLs rather than passing ephemeral Xiaohongshu CDN URLs to the provider.

The OCR provider returns schema-validated regions and model metadata. Because the documented Qwen advanced-recognition response provides line text and coordinates but no region-level confidence field, confidence is nullable and its source is explicit. Token log probabilities must not be relabeled as region confidence without a documented, versioned derivation and human evaluation. The generation provider receives only ordered body-text evidence and OCR evidence identifiers/text, then returns schema-validated card output with proposed evidence identifiers. The server—not either model—verifies image hashes, quotes, bounding boxes, locators, confidence provenance and human-verification state. Invalid points are removed from grounded knowledge or reclassified as suggestions before the draft is shown.

All OCR and generation records include provider, model identifier/version, API region/base endpoint identifier, request/schema version, latency, token usage, estimated or billed cost when available, and error status. Secrets remain environment configuration and are never persisted in request/response logs. Raw Base64 payloads are excluded from logs and temporary buffers are released after the OCR result and authorized image snapshot are durably handled.

**Rationale:** Model instructions alone cannot guarantee evidence correctness. Deterministic validation creates an enforceable trust boundary.

### 8. Keep retrieval results card-centric and source-grounded

The MVP returns ranked cards rather than a free-form synthesized answer. Each result includes a match reason derived from stored fields, the matched confirmed knowledge points, evidence quotes and source URL. If an LLM helps phrase a match explanation, its input is restricted to retrieved assets and the output is validated against referenced identifiers.

**Rationale:** Card-centric results make provenance visible and reduce the chance that generated background knowledge is mistaken for collected knowledge. Task-level synthesis remains future work.

### 9. Define evaluation before declaring completion

Create a versioned, human-reviewed evaluation set with authorized body text and post images, expected OCR regions, expected grounded points and natural-language queries mapped to expected cards. Fixtures and mock OCR are valid for deterministic automated tests but cannot establish that live OCR capability is complete. Report:

- page and ordered-image acquisition success within the declared support boundary;
- Chinese OCR text quality, region-localization quality, image-order preservation, latency, token usage, per-image/corpus cost and classified API failure rates;
- confidence availability/source and human verification disagreement rate;
- knowledge-point evidence-binding rate;
- unsupported-claim and incorrect-evidence rates;
- draft acceptance and edit rates;
- collection completion time;
- Recall@5 and ranking metrics for retrieval;
- result source-traceability rate.

Model self-evaluation can be supplemental but cannot supply the authoritative labels.

Before the OCR implementation is represented as operational, call both `qwen3.5-ocr` and `qwen-vl-ocr-2025-11-20` through Alibaba Cloud Model Studio/DashScope using the same user-authorized Xiaohongshu images encoded as Base64 Data URLs. Record API region, exact returned model/version, Chinese recognition quality, region localization, latency, token usage, cost, confidence availability and failures. Select and pin the MVP model from measured evidence; never infer an undocumented confidence. Before live share-link support is represented as operational, complete an end-to-end authorized run from page access through image acquisition, OCR, evidence binding and draft generation.

### 10. Replace the single-page feature stack with product information architecture

Use a consistent application shell and route-oriented surfaces:

```text
/
├── Dashboard
├── /collect
├── /review
├── /library
├── /cards/:id
└── /search?q=...
```

- **Dashboard** summarizes confirmed assets, pending review and recent activity and provides direct next actions.
- **Collect** is a focused, mobile-first URL submission journey.
- **Review** is a queue that opens a dedicated evidence review workbench.
- **Library** supports scanning, filtering and sorting confirmed assets.
- **Card detail** presents confirmed knowledge, provenance, evidence and revision history.
- **Search** preserves the query and renders source-grounded results independently of the library list.

Implement navigation and view composition as frontend modules behind a small router boundary. The route structure must remain deep-linkable and restorable after refresh.

**Rationale:** The existing linear page mirrors backend workflow order but forces every capability into one scrolling surface. Route-oriented information architecture supports distinct user intents and scales as the knowledge corpus grows.

**Alternative considered:** Retaining one page with tabs would reduce implementation work but would keep collection, review and retrieval coupled and make mobile navigation and deep links weaker.

### 11. Establish a trustworthy editorial design system

The visual direction is **trustworthy, restrained and editorial**, with the feel of a research notebook and evidence review desk rather than a generic administration dashboard. Original evidence is visually prominent; decorative elements must not compete with provenance.

Define design tokens for:

- neutral paper and surface colors;
- accessible text, muted text, evidence, AI-suggestion, user-note, warning and destructive colors;
- display, body and mono/reference typography roles;
- spacing, radii, borders, elevation and motion;
- focus rings, disabled states and interaction feedback.

Build reusable presentation components for:

- application navigation and mobile navigation;
- page heading and contextual action bar;
- knowledge card and status badge;
- evidence quote and source locator;
- review queue item and review progress;
- search command bar and result card;
- loading skeleton, empty state, error state and retry action;
- toast or inline operation feedback.

**Rationale:** A shared system creates hierarchy and consistency across views. It also turns visual quality into reusable implementation rather than page-specific CSS patches.

**Alternative considered:** Adopting a full generic component framework would accelerate basic controls but risks producing the same generic dashboard appearance. The MVP should use semantic primitives and scoped reusable components, adding a library only if it supports rather than dictates the approved direction.

### 12. Design responsive workflows, not only responsive containers

Validate three representative widths:

- **375px mobile:** single-column content, compact mobile navigation, full-width primary actions, stacked point/evidence pairs and a reachable confirmation action region.
- **768px tablet:** adaptive navigation, wider cards and selective two-column summaries without compressing evidence text.
- **1440px desktop:** persistent application navigation, dense library grid/list options and a coordinated two-pane evidence review workbench.

Long titles, evidence quotes, tags and error messages must wrap without horizontal overflow. Destructive actions remain visually separated from primary actions. Keyboard focus order follows the visual task sequence.

**Rationale:** Simply collapsing a desktop grid does not reproduce the mobile collection and review journey. Each viewport needs an explicit interaction pattern.

### 13. Make visual acceptance a release gate

Create a deterministic UI fixture set with at least ten cards covering:

- draft, confirmed, failed and indexing states;
- short and long titles;
- multiple tags;
- long Chinese and English evidence;
- AI suggestions and user notes;
- multiple revisions;
- empty, loading, error and populated views.

Use browser automation to capture Dashboard, Collect, Review, Library, Card Detail and Search at 375px, 768px and 1440px. Review screenshots for hierarchy, clipping, overflow, spacing, readable evidence associations and consistent component states. Add focused automated checks for horizontal overflow, keyboard navigation and primary-action reachability. Screenshot approval complements rather than replaces functional tests.

**Rationale:** DOM and HTTP assertions cannot detect a visually sparse, broken or generic experience. Representative screenshots make the quality bar inspectable and repeatable.

## Risks / Trade-offs

- **[Xiaohongshu pages may not expose enough stable body text or accessible images]** → Treat acquisition as a measured support boundary, use bounded adapters and fail explicitly; do not infer unavailable visual content or silently expand into general vision.
- **[Proxy/TUN fake-IP DNS can map Xiaohongshu to `198.18.0.0/15`]** → Keep the range blocked; validate an explicit trusted-proxy acquisition design that preserves hostname, redirect, content-type and size checks before enabling live fetch.
- **[Images may be inaccessible, reordered or changed]** → Persist declared order and content hashes, classify acquisition failures and never bind evidence to an image whose bytes were not verified.
- **[OCR can misrecognize Chinese text or return inaccurate regions]** → Apply deterministic geometry/text checks, show the original image crop and OCR text during review, require explicit human verification for evidence used by confirmed points, and fail rather than guess when quality is insufficient.
- **[Qwen OCR does not document region-level confidence]** → Store `confidence = null`, `confidence_source = unavailable` and an explicit `human_verified` state; never fabricate a numeric score or relabel token log probabilities without a validated method.
- **[Qwen model aliases can drift]** → Compare the named candidates during the spike, select an exact dated model/version for production and require an explicit re-evaluation before upgrading.
- **[OCR API adds cost, availability and data-governance dependencies]** → Record API region, token usage, cost and classified provider failures; use bounded retries, redact Base64 payloads from logs and disclose that authorized image bytes are sent to Alibaba Cloud.
- **[A quoted span can exist but fail to entail a generated claim]** → Combine exact quote validation with human confirmation and a labeled grounding evaluation; do not equate substring presence with semantic support.
- **[User confirmation can become tedious]** → Keep review focused on title, core points and visible evidence, support accept-all for already valid bindings, and measure completion time and abandonment.
- **[Embedding provider changes can invalidate rankings]** → Version embeddings and retrieval configuration and provide a reindex operation.
- **[SQLite vector scanning will not scale indefinitely]** → Keep retrieval behind an adapter and define migration triggers based on corpus size and latency.
- **[Deleting provenance may conflict with audit needs]** → Use soft deletion internally for reversible consistency while excluding deleted records from all user-facing retrieval; define permanent purge separately if required.
- **[Source content may change after collection]** → Preserve the extracted source snapshot fingerprint and evidence used at confirmation time rather than silently rebinding to changed remote content.
- **[Generated applicable scenarios can look authoritative]** → Store and display them as AI suggestions, visually distinct from grounded source claims.
- **[A more polished interface can hide provenance behind decoration]** → Treat evidence visibility and provenance labels as primary design constraints and include them in every visual review.
- **[Route and component refactoring can regress the implemented functional flow]** → Preserve API contracts, add route-level integration tests and rerun the existing ingestion-to-retrieval suite after each migration slice.
- **[Fixture-only screenshots can look polished but fail with real content]** → Include long, multilingual and high-density fixture states and repeat a manual pass with user-authorized content when available.
- **[Mobile sticky actions can cover evidence content]** → Reserve layout space, test keyboard and safe-area behavior and assert that the final evidence remains reachable.

## Migration Plan

1. Preserve the existing text-only application and database as the rollback baseline.
2. Complete the proxy/TUN safe-fetch spike without weakening `198.18.0.0/15` SSRF protection.
3. Complete the Qwen OCR API comparison spike using Base64-encoded user-authorized images and select a pinned MVP model.
4. Add configuration and provider boundaries for DeepSeek V4 Flash and `OcrProvider`.
5. Add migrations for source images, OCR runs, OCR regions and typed evidence while retaining existing text evidence.
6. Extend extraction and safe-fetch controls to ordered images and durable image hashes.
7. Add OCR, deduplication/ordering, mixed-evidence construction and deterministic validation nodes to the ingestion graph.
8. Extend card generation, review APIs and the evidence workbench for original-image regions, OCR text, nullable confidence with source, human-verification state and evidence relationships.
9. Extend indexing and retrieval presentation to preserve typed evidence traceability.
10. Add deterministic fixtures and security tests, then run the real user-authorized share-link end-to-end validation.
11. Record OCR, grounding, retrieval, latency, token usage and cost evaluation baselines separately from mock/fixture test results.
12. Run functional regression, accessibility and viewport screenshot review before declaring the revised MVP complete.

Because the repository has no existing application data, no legacy migration is required. Each database migration must have a downgrade or documented restore procedure. Deployment rollback keeps the prior application version and database backup; newly created assets remain readable from the persisted schema or are restored from backup if a migration cannot be reversed safely.

## Open Questions

- Does DeepSeek V4 Flash expose the required structured-output behavior in the selected deployment, or is an adapter-side schema repair step required?
- Which measured candidate, `qwen3.5-ocr` or `qwen-vl-ocr-2025-11-20`, should become the pinned MVP OCR model?
- Which Alibaba Cloud API region meets latency and image-data governance requirements?
- What deterministic geometry/text checks and human-verification policy should classify OCR evidence as sufficient when region confidence is unavailable?
- Which safe proxy/TUN acquisition mechanism can access Xiaohongshu pages and images while preserving the existing `198.18.0.0/15` block?
- Which Xiaohongshu hostnames and redirect patterns are required in the initial allowlist?
- Is the first deployment strictly local, or must it support a remotely hosted single-user instance?
- What corpus size and latency threshold should trigger migration from local vector scanning to a dedicated vector index?
