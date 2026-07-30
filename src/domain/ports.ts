import type {
  ExtractedContent,
  EvidenceSpan,
  GeneratedKnowledgeCards,
  CardRevisionSummary,
  KnowledgeCard,
  OcrImageInput,
  OcrResult,
  SearchResult,
  SourceImage,
  WorkflowRun
} from "./types.js";

export interface ContentExtractor {
  extract(url: string): Promise<ExtractedContent>;
}

export interface KnowledgeGenerator {
  readonly provider: string;
  readonly model: string;
  generate(content: ExtractedContent, evidence: EvidenceSpan[]): Promise<GeneratedKnowledgeCards>;
}

export interface OcrProvider {
  readonly provider: string;
  readonly model: string;
  readonly modelVersion: string;
  readonly apiRegion: string;
  recognize(image: OcrImageInput): Promise<OcrResult>;
}

export interface EmbeddingProvider {
  readonly provider: string;
  readonly model: string;
  readonly dimensions: number;
  embed(text: string): Promise<number[]>;
}

export interface KnowledgeRepository {
  createRun(run: WorkflowRun): void;
  updateRun(run: WorkflowRun): void;
  getRun(id: string): WorkflowRun | undefined;
  getRunForCard(cardId: string): WorkflowRun | undefined;
  getSourceImage(imageId: string): SourceImage | undefined;
  setOcrRegionReview(
    cardId: string,
    regionId: string,
    humanVerified: boolean,
    correctedText?: string
  ): void;
  saveDraft(card: KnowledgeCard): void;
  getCard(id: string, includeDeleted?: boolean): KnowledgeCard | undefined;
  getCardRevisions(cardId: string): CardRevisionSummary[];
  listCards(status?: KnowledgeCard["status"]): KnowledgeCard[];
  confirmCard(card: KnowledgeCard): void;
  markFailed(cardId: string): void;
  softDelete(cardId: string): void;
  saveEmbedding(cardId: string, model: string, vector: number[]): void;
  markIndexStatus(cardId: string, status: KnowledgeCard["indexStatus"], error?: string): void;
  listIndexableCards(): KnowledgeCard[];
  lexicalSearch(query: string, limit: number): Array<{ cardId: string; rank: number }>;
  listEmbeddings(model: string): Array<{ cardId: string; vector: number[] }>;
  searchCardByIds(cardIds: string[]): KnowledgeCard[];
  recordMetric(name: string, value: number, metadata?: Record<string, unknown>): void;
  getMetrics(): Array<{ name: string; value: number; metadata: Record<string, unknown>; recordedAt: string }>;
}

export interface RetrievalService {
  search(query: string, limit?: number): Promise<SearchResult[]>;
}
