import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type {
  EmbeddingProvider,
  KnowledgeRepository,
  RetrievalService
} from "../domain/ports.js";
import type { KnowledgeCard, SearchResult } from "../domain/types.js";

interface RankedCandidate {
  cardId: string;
  score: number;
  lexicalRank?: number;
  semanticRank?: number;
}

const RetrievalState = Annotation.Root({
  query: Annotation<string>(),
  limit: Annotation<number>(),
  queryVector: Annotation<number[]>(),
  lexical: Annotation<Array<{ cardId: string; rank: number }>>(),
  semantic: Annotation<Array<{ cardId: string; rank: number; similarity: number }>>(),
  candidates: Annotation<RankedCandidate[]>(),
  cards: Annotation<KnowledgeCard[]>(),
  results: Annotation<SearchResult[]>()
});

function cosine(left: number[], right: number[]): number {
  if (left.length !== right.length || left.length === 0) return -1;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

function fuse(
  lexical: Array<{ cardId: string; rank: number }>,
  semantic: Array<{ cardId: string; rank: number; similarity: number }>
): RankedCandidate[] {
  const candidates = new Map<string, RankedCandidate>();
  for (const item of lexical) {
    candidates.set(item.cardId, {
      cardId: item.cardId,
      lexicalRank: item.rank,
      score: 1 / (60 + item.rank)
    });
  }
  for (const item of semantic) {
    const current = candidates.get(item.cardId) ?? { cardId: item.cardId, score: 0 };
    candidates.set(item.cardId, {
      ...current,
      semanticRank: item.rank,
      score: current.score + Math.max(0, item.similarity) / (60 + item.rank)
    });
  }
  return [...candidates.values()].sort((a, b) => b.score - a.score);
}

export function createRetrievalService(dependencies: {
  repository: KnowledgeRepository;
  embeddingProvider: EmbeddingProvider;
  threshold: number;
  defaultLimit: number;
}): RetrievalService {
  const { repository, embeddingProvider, threshold, defaultLimit } = dependencies;
  const graph = new StateGraph(RetrievalState)
    .addNode("understand_query", async (state) => ({
      queryVector: await embeddingProvider.embed(state.query.trim())
    }))
    .addNode("retrieve_candidates", (state) => {
      const lexical = repository.lexicalSearch(state.query, Math.max(state.limit * 3, 20));
      const semantic = repository.listEmbeddings(embeddingProvider.model)
        .map((item) => ({
          cardId: item.cardId,
          similarity: cosine(state.queryVector, item.vector)
        }))
        .filter((item) => item.similarity > 0)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, Math.max(state.limit * 3, 20))
        .map((item, index) => ({ ...item, rank: index + 1 }));
      return { lexical, semantic };
    })
    .addNode("rank_candidates", (state) => {
      const candidates = fuse(state.lexical, state.semantic)
        .filter((item) => item.score >= threshold)
        .slice(0, state.limit);
      return {
        candidates,
        cards: repository.searchCardByIds(candidates.map((item) => item.cardId))
      };
    })
    .addNode("build_grounded_results", (state) => {
      const scores = new Map(state.candidates.map((item) => [item.cardId, item]));
      const results = state.cards.map((card): SearchResult => {
        const candidate = scores.get(card.id)!;
        const matchModes = [
          candidate.lexicalRank ? "关键词" : "",
          candidate.semanticRank ? "语义" : ""
        ].filter(Boolean).join("和");
        return {
          cardId: card.id,
          title: card.title,
          oneSentenceSummary: card.oneSentenceSummary,
          score: candidate.score,
          matchReason: `${matchModes || "知识资产"}匹配；仅返回已确认卡片中的内容。`,
          sourceUrl: card.source.canonicalUrl,
          knowledgePoints: card.knowledgePoints.map((point) => ({
            statement: point.statement,
            evidence: point.evidenceIds.flatMap((id) => {
              const span = card.evidence.find((item) => item.id === id);
              return span ? [span] : [];
            })
          }))
        };
      });
      return { results };
    })
    .addEdge(START, "understand_query")
    .addEdge("understand_query", "retrieve_candidates")
    .addEdge("retrieve_candidates", "rank_candidates")
    .addEdge("rank_candidates", "build_grounded_results")
    .addEdge("build_grounded_results", END)
    .compile();

  return {
    async search(query: string, limit = defaultLimit) {
      if (!query.trim()) return [];
      const result = await graph.invoke({
        query,
        limit,
        queryVector: [],
        lexical: [],
        semantic: [],
        candidates: [],
        cards: [],
        results: []
      });
      return result.results;
    }
  };
}
