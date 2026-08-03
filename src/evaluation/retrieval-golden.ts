import fs from "node:fs";
import { createHash } from "node:crypto";
import type { ContentExtractor } from "../domain/ports.js";
import type { ExtractedContent, RetrievalIntent } from "../domain/types.js";
import { openDatabase, SqliteKnowledgeRepository } from "../infrastructure/database.js";
import { FakeEmbeddingProvider, FakeKnowledgeGenerator, FakeOcrProvider } from "../infrastructure/providers.js";
import { KnowledgeService } from "../services/knowledge-service.js";
import { createIngestionWorkflow } from "../workflows/ingestion.js";
import { createRetrievalService } from "../workflows/retrieval.js";

interface DecompositionManifest {
  fixtures: Array<{ id: string; title: string; blocks: string[] }>;
}

interface RetrievalManifest {
  version: string;
  queries: Array<{
    query: string;
    intent: RetrievalIntent;
    expectedTitle: string;
    expectedType: string;
    expectedAnswerStatus: string | null;
    expectedParentTitle: string | null;
  }>;
}

interface RetrievalOutcome {
  query: string;
  found: boolean;
  typeCorrect: boolean;
  parentCorrect: boolean;
  answerStatusCorrect: boolean;
  traceable: boolean;
  sourceDiversity: number;
  returnedTitles: string[];
}

export async function evaluateTaskRetrieval() {
  const decomposition = JSON.parse(
    fs.readFileSync("evaluation/decomposition-golden.v1.json", "utf8")
  ) as DecompositionManifest;
  const manifest = JSON.parse(
    fs.readFileSync("evaluation/retrieval-golden.v1.json", "utf8")
  ) as RetrievalManifest;
  const sources = new Map<string, ExtractedContent>(decomposition.fixtures.map((fixture) => {
    const url = `https://www.xiaohongshu.com/explore/${fixture.id}`;
    return [url, {
      sourceUrl: url,
      canonicalUrl: url,
      title: fixture.title,
      blocks: fixture.blocks.map((text, index) => ({
        locator: `block-${String(index + 1).padStart(4, "0")}`,
        order: index,
        text
      })),
      rawText: fixture.blocks.join("\n\n"),
      contentFingerprint: createHash("sha256").update(fixture.blocks.join("\n")).digest("hex"),
      extractedAt: "2026-07-30T00:00:00.000Z"
    }];
  }));
  const extractor: ContentExtractor = {
    async extract(url) {
      const source = sources.get(url);
      if (!source) throw new Error("Unknown evaluation source.");
      return structuredClone(source);
    }
  };
  const repository = new SqliteKnowledgeRepository(openDatabase(":memory:"));
  const embeddingProvider = new FakeEmbeddingProvider("fake-embedding-v1", 64);
  const workflow = createIngestionWorkflow({
    extractor,
    ocrProvider: new FakeOcrProvider(),
    generator: new FakeKnowledgeGenerator(),
    repository
  });
  const service = new KnowledgeService(repository, workflow, embeddingProvider);
  const retrieval = createRetrievalService({
    repository,
    embeddingProvider,
    threshold: 0.005,
    defaultLimit: 5
  });
  try {
    for (const source of sources.values()) {
      const run = await service.ingest(source.sourceUrl);
      const task = service.getReviewTask(run.reviewTaskId!)!;
      await service.confirmEligibleCards(task.id, task.version);
    }
    const outcomes: RetrievalOutcome[] = [];
    for (const query of manifest.queries) {
      const results = await retrieval.search(query.query, 5, query.intent);
      const target = results.find((result) => result.title === query.expectedTitle);
      outcomes.push({
        query: query.query,
        found: Boolean(target),
        typeCorrect: target?.cardType === query.expectedType,
        parentCorrect: (target?.parentTitle ?? null) === query.expectedParentTitle,
        answerStatusCorrect: (target?.answerStatus ?? null) === query.expectedAnswerStatus,
        traceable: Boolean(target?.sourceUrl)
          && Boolean(target?.knowledgePoints.length)
          && target!.knowledgePoints.every((point) => point.evidence.length > 0),
        sourceDiversity: new Set(results.map((result) => result.sourceUrl)).size
        , returnedTitles: results.map((result) => result.title)
      });
    }
    const ratio = (key: "found" | "typeCorrect" | "parentCorrect" | "answerStatusCorrect" | "traceable") =>
      outcomes.filter((item) => item[key]).length / outcomes.length;
    return {
      manifestVersion: manifest.version,
      configuration: {
        promptVersion: "task-oriented-cards-v1",
        schemaVersion: "knowledge-cards-v5",
        embeddingModel: embeddingProvider.model,
        retrievalThreshold: 0.005,
        limit: 5
      },
      outcomes,
      metrics: {
        targetRecallAt5: ratio("found"),
        typeAppropriateness: ratio("typeCorrect"),
        parentContextCorrectness: ratio("parentCorrect"),
        answerStatusCorrectness: ratio("answerStatusCorrect"),
        evidenceTraceability: ratio("traceable"),
        averageSourceDiversity: outcomes.reduce((sum, item) => sum + item.sourceDiversity, 0)
          / outcomes.length
      }
    };
  } finally {
    repository.close();
  }
}
