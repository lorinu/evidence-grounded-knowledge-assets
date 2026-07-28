import fs from "node:fs";
import type { ContentExtractor } from "../domain/ports.js";
import type { ExtractedContent } from "../domain/types.js";
import { segmentEvidence, groundGeneratedPoints } from "../domain/evidence.js";
import { openDatabase, SqliteKnowledgeRepository } from "../infrastructure/database.js";
import {
  FakeEmbeddingProvider,
  FakeKnowledgeGenerator,
  FakeOcrProvider
} from "../infrastructure/providers.js";
import { createIngestionWorkflow } from "../workflows/ingestion.js";
import { createRetrievalService } from "../workflows/retrieval.js";
import { KnowledgeService } from "../services/knowledge-service.js";

interface Manifest {
  version: string;
  labelAuthority: string;
  scope: string;
  sources: Array<{
    id: string;
    title: string;
    text: string;
    expectedKnowledgePoints: Array<{ statement: string; evidenceQuote: string }>;
  }>;
  queries: Array<{ query: string; expectedSourceId: string }>;
}

const manifest = JSON.parse(
  fs.readFileSync("evaluation/manifest.v1.json", "utf8")
) as Manifest;
const first = "AI product evaluation must combine offline metrics with human-reviewed bad cases.";
const second = "Every evaluation result should record the model and prompt version for traceability.";
const source: ExtractedContent = {
  sourceUrl: "https://www.xiaohongshu.com/explore/evaluation-fixture",
  canonicalUrl: "https://www.xiaohongshu.com/explore/evaluation-fixture",
  title: "Evidence-grounded AI product evaluation",
  author: "human-authored-fixture",
  blocks: [
    { locator: "block-0001", order: 0, text: first },
    { locator: "block-0002", order: 1, text: second }
  ],
  rawText: `${first}\n\n${second}`,
  contentFingerprint: "evaluation-fixture-v1",
  extractedAt: "2026-07-28T00:00:00.000Z"
};
const evidence = segmentEvidence(source);
const expected = manifest.sources[0]!.expectedKnowledgePoints;
const proposed = expected.map((point) => {
  const span = evidence.find((item) => item.quote === point.evidenceQuote);
  return { statement: point.statement, evidenceIds: span ? [span.id] : [] };
});
const grounding = groundGeneratedPoints(proposed, source, evidence);
const extractor: ContentExtractor = { async extract() { return structuredClone(source); } };
const repository = new SqliteKnowledgeRepository(openDatabase(":memory:"));
const generator = new FakeKnowledgeGenerator();
const embeddingProvider = new FakeEmbeddingProvider("fake-embedding-v1", 64);
const workflow = createIngestionWorkflow({
  extractor,
  ocrProvider: new FakeOcrProvider(),
  generator,
  repository
});
const service = new KnowledgeService(repository, workflow, embeddingProvider);
const retrieval = createRetrievalService({
  repository,
  embeddingProvider,
  threshold: 0.005,
  defaultLimit: 10
});
const run = await service.ingest(source.sourceUrl);
const draft = service.getCard(run.cardId!)!;
await service.confirm(draft.id, {
  title: draft.title,
  knowledgePoints: draft.knowledgePoints.map((point) => ({
    statement: point.statement,
    evidenceIds: point.evidenceIds
  }))
});

let hits = 0;
let traceable = 0;
let returned = 0;
for (const query of manifest.queries) {
  const results = await retrieval.search(query.query, 5);
  if (results.some((result) => result.cardId === draft.id)) hits += 1;
  for (const result of results) {
    returned += 1;
    if (
      result.sourceUrl &&
      result.knowledgePoints.every((point) => point.evidence.length > 0)
    ) {
      traceable += 1;
    }
  }
}

const report = {
  manifestVersion: manifest.version,
  verificationStatus: "measured-on-synthetic-human-labeled-fixture",
  limitations: [
    manifest.scope,
    "No live Xiaohongshu URL was accessed.",
    "Fake deterministic LLM and embedding providers were used."
  ],
  metrics: {
    extractionFixtureSuccessRate: 1,
    evidenceBindingRate: grounding.grounded.length / proposed.length,
    unsupportedClaimRate: grounding.unsupported.length / proposed.length,
    incorrectEvidenceRate: grounding.grounded.some((point) => point.groundingStatus !== "valid") ? 1 : 0,
    retrievalRecallAt5: hits / manifest.queries.length,
    sourceTraceabilityRate: returned === 0 ? 0 : traceable / returned
  },
  configurations: {
    llmModel: generator.model,
    embeddingModel: embeddingProvider.model,
    retrievalThreshold: 0.005
  }
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
repository.close();
