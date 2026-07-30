export type Evidence = {
  id: string;
  evidenceType: "text" | "image";
  quote: string;
  originalQuote?: string;
  reviewedText?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  locator: string;
  startOffset?: number;
  endOffset?: number;
  imageId?: string;
  imageOrder?: number;
  imageHash?: string;
  boundingBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    coordinateSpace: "normalized_1000";
  };
  confidence?: number | null;
  confidenceSource?: "provider" | "derived" | "unavailable";
  humanVerified?: boolean;
  ocrProvider?: string;
  ocrModel?: string;
  ocrModelVersion?: string;
  imageUrl?: string;
  regionIds?: string[];
  semanticReliability?: "high" | "medium" | "low" | "unknown";
  reliabilityReason?: string;
  assessmentProvider?: string;
  assessmentModel?: string;
  assessmentPromptVersion?: string;
  assessedAt?: string;
};

export type Point = {
  id: string;
  statement: string;
  evidenceIds: string[];
};

export type Card = {
  id: string;
  status: "draft" | "confirmed" | "failed";
  indexStatus: "not_indexed" | "pending" | "indexed" | "failed";
  title: string;
  oneSentenceSummary: string;
  category: string;
  tags: string[];
  knowledgePoints: Point[];
  evidence: Evidence[];
  aiSuggestions: string[];
  userNotes: string[];
  source: {
    rawText: string;
    canonicalUrl: string;
    author?: string;
    images?: Array<{
      id: string;
      imageOrder: number;
      imageHash: string;
      contentType: string;
      byteLength: number;
    }>;
  };
  generation: {
    model: string;
    promptVersion: string;
  };
  revision: number;
  createdAt: string;
  reviewedAt?: string;
};

export type Revision = {
  revision: number;
  title: string;
  createdBy: "ai" | "user";
  createdAt: string;
};

export type SearchResult = {
  cardId: string;
  title: string;
  oneSentenceSummary: string;
  matchReason: string;
  sourceUrl: string;
  knowledgePoints: Array<{ statement: string; evidence: Evidence[] }>;
};

export type Route =
  | { name: "dashboard" }
  | { name: "collect" }
  | { name: "review"; cardId?: string }
  | { name: "library" }
  | { name: "card"; cardId: string }
  | { name: "search"; query: string };
