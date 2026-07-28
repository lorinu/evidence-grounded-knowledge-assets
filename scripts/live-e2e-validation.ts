import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../src/config.js";
import { openDatabase, SqliteKnowledgeRepository } from "../src/infrastructure/database.js";
import { BrowserXiaohongshuExtractor } from "../src/infrastructure/browser-acquisition.js";
import { DeepSeekKnowledgeGenerator } from "../src/infrastructure/deepseek-knowledge-generator.js";
import { QwenOcrProvider } from "../src/infrastructure/qwen-ocr-provider.js";
import { FakeEmbeddingProvider } from "../src/infrastructure/providers.js";
import { KnowledgeService } from "../src/services/knowledge-service.js";
import { createIngestionWorkflow } from "../src/workflows/ingestion.js";

async function loadDotEnv(): Promise<void> {
  const contents = await readFile(".env", "utf8");
  for (const line of contents.split(/\r?\n/u)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=(.*)\s*$/u);
    if (!match || process.env[match[1]!]) continue;
    process.env[match[1]!] = match[2]!.trim().replace(/^(['"])(.*)\1$/u, "$2");
  }
}

function sanitizedSource(value: string): string {
  const url = new URL(value);
  return `${url.origin}${url.pathname}`;
}

await loadDotEnv();
const sourceInput = process.env.LIVE_XHS_URL;
if (!sourceInput) {
  throw new Error("LIVE_XHS_URL is required and must be supplied only for this process.");
}
if (process.env.LLM_PROVIDER !== "deepseek" || process.env.OCR_PROVIDER !== "qwen") {
  throw new Error("Live validation requires LLM_PROVIDER=deepseek and OCR_PROVIDER=qwen.");
}

const timestamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
const databasePath = path.resolve("data", `live-e2e-validation-${timestamp}.db`);
const config = loadConfig({
  ...process.env,
  DATABASE_PATH: databasePath
});
const repository = new SqliteKnowledgeRepository(openDatabase(config.databasePath));
const extractor = new BrowserXiaohongshuExtractor(config);
const ocrProvider = new QwenOcrProvider(config);
const generator = new DeepSeekKnowledgeGenerator(config);
const embeddingProvider = new FakeEmbeddingProvider(
  config.embeddingModel,
  config.embeddingDimensions
);
const workflow = createIngestionWorkflow({
  extractor,
  ocrProvider,
  generator,
  repository
});
const service = new KnowledgeService(repository, workflow, embeddingProvider, {
  allowedSourceHosts: config.allowedSourceHosts,
  maxChars: config.sourceInputMaxChars
});

try {
  const run = await service.ingest(sourceInput);
  const card = run.cardId ? service.getCard(run.cardId) : undefined;
  const persistedSnapshot = JSON.stringify({
    run,
    source: card?.source,
    metrics: repository.getMetrics()
  });
  const report = {
    verificationType: "real-provider-application-workflow",
    inputContract: "complete-share-text-or-pure-url",
    run: {
      status: run.status,
      stage: run.stage,
      processedImages: run.processedImages,
      totalImages: run.totalImages,
      ...(run.failureCode ? { failureCode: run.failureCode } : {})
    },
    source: card ? {
      canonicalUrl: sanitizedSource(card.source.canonicalUrl),
      imageCount: card.source.images?.length ?? 0,
      imageOrders: card.source.images?.map((image) => image.imageOrder) ?? [],
      imageHashes: card.source.images?.map((image) => image.imageHash) ?? []
    } : undefined,
    ocr: card ? {
      provider: ocrProvider.provider,
      model: ocrProvider.model,
      modelVersion: ocrProvider.modelVersion,
      regionCount: card.source.ocrRegions?.length ?? 0,
      confidenceUnavailableCount: card.source.ocrRegions?.filter(
        (region) => region.confidence === null && region.confidenceSource === "unavailable"
      ).length ?? 0,
      humanVerifiedCount: card.source.ocrRegions?.filter(
        (region) => region.humanVerified
      ).length ?? 0,
      runs: card.source.ocrRuns?.map((ocrRun) => ({
        imageId: ocrRun.imageId,
        outcome: ocrRun.outcome,
        latencyMs: ocrRun.latencyMs,
        inputTokens: ocrRun.inputTokens,
        outputTokens: ocrRun.outputTokens,
        estimatedCostCny: ocrRun.estimatedCostCny
      })) ?? []
    } : undefined,
    draft: card ? {
      status: card.status,
      pointCount: card.knowledgePoints.length,
      allPointsGrounded: card.knowledgePoints.every(
        (point) => point.groundingStatus === "valid" && point.evidenceIds.length > 0
      ),
      evidenceTypeCounts: {
        text: card.evidence.filter((item) => item.evidenceType === "text").length,
        image: card.evidence.filter((item) => item.evidenceType === "image").length
      },
      generation: {
        provider: card.generation.provider,
        model: card.generation.model,
        promptVersion: card.generation.promptVersion,
        schemaVersion: card.generation.schemaVersion,
        latencyMs: card.generation.latencyMs
      }
    } : undefined,
    localDatabase: databasePath,
    privacy: {
      rawInputPersisted: persistedSnapshot.includes(sourceInput),
      accessParameterNamePersisted: /xsec_token|xsec_source|xhsshare/iu.test(persistedSnapshot),
      workflowSourceHasQuery: new URL(run.sourceUrl).search.length > 0,
      cardSourceHasQuery: card
        ? [card.source.sourceUrl, card.source.canonicalUrl]
            .some((value) => new URL(value).search.length > 0)
        : null,
      secretOrPayloadLogging: false
    }
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (run.status !== "awaiting_review" || !card) process.exitCode = 2;
} finally {
  repository.close();
}
