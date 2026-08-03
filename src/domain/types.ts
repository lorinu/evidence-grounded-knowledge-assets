export type AssetStatus = "draft" | "confirmed" | "failed" | "deleted";
export type IndexStatus = "not_indexed" | "pending" | "indexed" | "failed";
export type GeneratedCardType = "framework" | "step" | "guide" | "collection" | "question" | "qa";
export type CardType = GeneratedCardType | "legacy";
export type SourceStructure = "framework" | "guide" | "question_collection" | "qa_collection";
export type AnswerStatus = "not_provided" | "source_provided";
export type RetrievalIntent = "task_solving" | "practice" | "general";
export type ReviewTaskStatus = "pending" | "in_progress" | "completed";
export type CardReviewDecision = "pending" | "confirmed" | "edited_and_confirmed" | "rejected";
export type ReviewDecisionMethod = "individual" | "batch";
export type WorkflowStatus = "queued" | "processing" | "awaiting_review" | "failed" | "completed";
export type WorkflowStage =
  | "queued"
  | "page_access"
  | "image_ocr"
  | "text_normalization"
  | "evidence_construction"
  | "knowledge_generation"
  | "grounding_validation"
  | "draft_persistence"
  | "awaiting_review"
  | "failed";

export interface NormalizedSourceInput {
  acquisitionUrl: string;
  safeSourceUrl: string;
}

export interface SourceBlock {
  locator: string;
  order: number;
  text: string;
}

export interface SourceImage {
  id: string;
  sourceId?: string;
  imageOrder: number;
  imageHash: string;
  contentType: "image/jpeg" | "image/png" | "image/webp" | "image/avif";
  byteLength: number;
  storagePath: string;
  acquiredAt: string;
}

export interface OcrBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  coordinateSpace: "normalized_1000";
}

export type OcrConfidenceSource = "provider" | "derived" | "unavailable";
export type SemanticReliability = "high" | "medium" | "low" | "unknown";
export type OcrOutcome =
  | "success"
  | "low_quality"
  | "rate_limited"
  | "provider_unavailable"
  | "model_unavailable"
  | "malformed_response";

export interface OcrImageInput {
  imageId: string;
  imageOrder: number;
  imageHash: string;
  contentType: SourceImage["contentType"];
  bytes: Uint8Array;
}

export interface OcrRegion {
  id: string;
  imageId: string;
  imageOrder: number;
  imageHash: string;
  regionOrder: number;
  ocrText: string;
  boundingBox: OcrBoundingBox;
  confidence: number | null;
  confidenceSource: OcrConfidenceSource;
  humanVerified: boolean;
  correctedText?: string;
  ocrProvider: string;
  ocrModel: string;
  ocrModelVersion: string;
}

export interface EvidenceBlockRegion {
  regionId: string;
  regionOrder: number;
  text: string;
  boundingBox: OcrBoundingBox;
}

export interface EvidenceBlock {
  evidenceId: string;
  imageId: string;
  imageOrder: number;
  imageHash: string;
  order: number;
  text: string;
  reviewedText?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  semanticReliability: SemanticReliability;
  reliabilityReason: string;
  assessmentProvider: string;
  assessmentModel: string;
  assessmentPromptVersion: string;
  assessedAt: string;
  boundingBox: OcrBoundingBox;
  regions: EvidenceBlockRegion[];
}

export interface EvidenceAssessment {
  evidenceId: string;
  semanticReliability: SemanticReliability;
  reliabilityReason: string;
  assessmentProvider: string;
  assessmentModel: string;
  assessmentPromptVersion: string;
  assessedAt: string;
}

export interface OcrCallMetadata {
  runId: string;
  imageId: string;
  provider: string;
  model: string;
  modelVersion: string;
  apiRegion: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostCny: number | null;
  outcome: OcrOutcome;
  requestId?: string;
  errorCode?: string;
}

export interface OcrResult {
  regions: OcrRegion[];
  metadata: OcrCallMetadata;
}

export interface TextEvidenceReference {
  evidenceType: "text";
  evidenceId: string;
  locator: string;
  quote: string;
}

export interface ImageEvidenceReference {
  evidenceType: "image";
  evidenceId: string;
  imageId: string;
  imageOrder: number;
  imageHash: string;
  quote: string;
  boundingBox: OcrBoundingBox;
  confidence: number | null;
  confidenceSource: OcrConfidenceSource;
  humanVerified: boolean;
  ocrProvider: string;
  ocrModel: string;
  ocrModelVersion: string;
}

export type TypedEvidenceReference = TextEvidenceReference | ImageEvidenceReference;

export interface ExtractedContent {
  sourceUrl: string;
  canonicalUrl: string;
  title: string;
  author?: string;
  blocks: SourceBlock[];
  rawText: string;
  bodyText?: string;
  contentFingerprint: string;
  extractedAt: string;
  images?: SourceImage[];
  ocrRegions?: OcrRegion[];
  evidenceBlocks?: EvidenceBlock[];
  ocrRuns?: OcrCallMetadata[];
}

export interface EvidenceSpan {
  id: string;
  evidenceType: "text" | "image";
  locator: string;
  quote: string;
  originalQuote?: string;
  reviewedText?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  startOffset: number;
  endOffset: number;
  imageId?: string;
  imageOrder?: number;
  imageHash?: string;
  boundingBox?: OcrBoundingBox;
  confidence?: number | null;
  confidenceSource?: OcrConfidenceSource;
  humanVerified?: boolean;
  ocrProvider?: string;
  ocrModel?: string;
  ocrModelVersion?: string;
  regionIds?: string[];
  semanticReliability?: SemanticReliability;
  reliabilityReason?: string;
  assessmentProvider?: string;
  assessmentModel?: string;
  assessmentPromptVersion?: string;
  assessedAt?: string;
}

export interface GroundedKnowledgePoint {
  id: string;
  statement: string;
  evidenceIds: string[];
  evidenceTypes?: Array<TypedEvidenceReference["evidenceType"]>;
  groundingStatus: "valid" | "invalid";
}

export interface GeneratedKnowledgeCandidate {
  temporaryId?: string;
  cardType?: GeneratedCardType;
  parentTemporaryId?: string;
  siblingOrder?: number;
  title: string;
  viewpoint: string;
  evidenceIds: string[];
  structuredSections?: Array<{ heading: string; content: string; evidenceIds: string[] }>;
  question?: string;
  answer?: string;
  answerStatus?: AnswerStatus;
  questionEvidenceIds?: string[];
  answerEvidenceIds?: string[];
  category: string;
  tags: string[];
  applicableScenarios: string[];
}

export interface GeneratedKnowledgeCards {
  sourceStructure?: SourceStructure;
  classificationEvidenceIds?: string[];
  evidenceAssessments: EvidenceAssessment[];
  knowledgeCards: GeneratedKnowledgeCandidate[];
}

export interface GenerationMetadata {
  provider: string;
  model: string;
  promptVersion: string;
  schemaVersion: string;
  latencyMs: number;
  generatedAt: string;
}

export interface KnowledgeCard {
  id: string;
  sourceId: string;
  status: AssetStatus;
  indexStatus: IndexStatus;
  cardType: CardType;
  parentCardId?: string;
  siblingOrder?: number;
  title: string;
  oneSentenceSummary: string;
  category: string;
  tags: string[];
  structuredSections: Array<{ heading: string; content: string; evidenceIds: string[] }>;
  question?: string;
  answer?: string;
  answerStatus?: AnswerStatus;
  questionEvidenceIds: string[];
  answerEvidenceIds: string[];
  knowledgePoints: GroundedKnowledgePoint[];
  aiSuggestions: string[];
  userNotes: string[];
  evidence: EvidenceSpan[];
  source: ExtractedContent;
  generation: GenerationMetadata;
  createdAt: string;
  reviewedAt?: string;
  deletedAt?: string;
  revision: number;
}

export interface ReviewKnowledgePoint {
  statement: string;
  evidenceIds: string[];
}

export interface ReviewEvidenceRevision {
  evidenceId: string;
  reviewedText: string;
}

export interface ConfirmCardInput {
  title: string;
  knowledgePoints: ReviewKnowledgePoint[];
  evidenceRevisions?: ReviewEvidenceRevision[];
  userNotes?: string[];
}

export interface SearchResult {
  cardId: string;
  title: string;
  cardType: CardType;
  answerStatus?: AnswerStatus;
  parentCardId?: string;
  parentTitle?: string;
  orderedChildren?: Array<{ cardId: string; title: string; cardType: CardType; siblingOrder: number }>;
  detectedIntent: RetrievalIntent;
  appliedIntent: RetrievalIntent;
  oneSentenceSummary: string;
  score: number;
  matchReason: string;
  sourceUrl: string;
  knowledgePoints: Array<{
    statement: string;
    evidence: EvidenceSpan[];
  }>;
}

export interface WorkflowRun {
  id: string;
  sourceUrl: string;
  status: WorkflowStatus;
  stage: WorkflowStage;
  processedImages: number;
  totalImages: number;
  cardId?: string;
  cardIds?: string[];
  reviewTaskId?: string;
  failureCode?: string;
  failureMessage?: string;
  startedAt: string;
  completedAt?: string;
}

export interface CardRevisionSummary {
  revision: number;
  title: string;
  createdBy: "ai" | "user";
  createdAt: string;
}

export interface ReviewTaskCard {
  cardId: string;
  decision: CardReviewDecision;
  eligible: boolean;
  exclusionReasons: string[];
  cardRevision: number;
}

export interface ReviewTask {
  id: string;
  sourceId: string;
  generationSetId: string;
  status: ReviewTaskStatus;
  version: number;
  cards: ReviewTaskCard[];
  createdAt: string;
  completedAt?: string;
}

export interface CardReviewEvent {
  id: string;
  reviewTaskId: string;
  cardId: string;
  reviewer: string;
  decision: Exclude<CardReviewDecision, "pending">;
  method: ReviewDecisionMethod;
  batchActionId?: string;
  priorRevision: number;
  newRevision: number;
  createdAt: string;
}
