import type { AppConfig } from "../src/config.js";
import type {
  ContentExtractor,
  EmbeddingProvider,
  KnowledgeGenerator,
  OcrProvider
} from "../src/domain/ports.js";
import type { ExtractedContent } from "../src/domain/types.js";
import { openDatabase, SqliteKnowledgeRepository } from "../src/infrastructure/database.js";
import {
  FakeEmbeddingProvider,
  FakeKnowledgeGenerator,
  FakeOcrProvider
} from "../src/infrastructure/providers.js";
import { createIngestionWorkflow } from "../src/workflows/ingestion.js";
import { createRetrievalService } from "../src/workflows/retrieval.js";
import { KnowledgeService } from "../src/services/knowledge-service.js";

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    host: "127.0.0.1",
    port: 3000,
    databasePath: ":memory:",
    imageStorageDir: "data/test-source-images",
    allowedSourceHosts: new Set(["xiaohongshu.com", "xhslink.com"]),
    allowedImageHosts: new Set(["xhscdn.com"]),
    fetchTimeoutMs: 1_000,
    fetchMaxBytes: 10_000,
    fetchMaxImageBytes: 100_000,
    fetchMaxRedirects: 2,
    minExtractedChars: 40,
    minTextOnlyBodyChars: 200,
    sourceInputMaxChars: 10_000,
    llmProvider: "fake",
    llmModel: "fake-grounded-v1",
    llmBaseUrl: "https://api.deepseek.com",
    ocrProvider: "fake",
    ocrModel: "qwen-vl-ocr-2025-11-20",
    ocrApiRegion: "cn-beijing",
    ocrApiBaseUrl: "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation",
    ocrTimeoutMs: 1_000,
    ocrMaxRetries: 1,
    textOnlyBrowserChannel: "chromium",
    textOnlyBrowserHeadless: true,
    embeddingProvider: "fake",
    embeddingModel: "fake-embedding-v1",
    embeddingDimensions: 64,
    retrievalThreshold: 0.005,
    retrievalLimit: 10,
    ...overrides
  };
}

export function sourceFixture(): ExtractedContent {
  const first = "AI product evaluation must combine offline metrics with human-reviewed bad cases.";
  const second = "Every evaluation result should record the model and prompt version for traceability.";
  const rawText = `${first}\n\n${second}`;
  return {
    sourceUrl: "https://www.xiaohongshu.com/explore/test-note",
    canonicalUrl: "https://www.xiaohongshu.com/explore/test-note",
    title: "Evidence-grounded AI product evaluation",
    author: "fixture-author",
    blocks: [
      { locator: "block-0001", order: 0, text: first },
      { locator: "block-0002", order: 1, text: second }
    ],
    rawText,
    contentFingerprint: "fixture-fingerprint",
    extractedAt: "2026-07-28T00:00:00.000Z"
  };
}

export class StaticExtractor implements ContentExtractor {
  constructor(private readonly content = sourceFixture()) {}
  async extract(): Promise<ExtractedContent> {
    return structuredClone(this.content);
  }
}

export function createHarness(options: {
  embeddingProvider?: EmbeddingProvider;
  extractor?: ContentExtractor;
  ocrProvider?: OcrProvider;
  generator?: KnowledgeGenerator;
} = {}) {
  const config = testConfig();
  const database = openDatabase(":memory:");
  const repository = new SqliteKnowledgeRepository(database);
  const generator = options.generator ?? new FakeKnowledgeGenerator(config.llmModel);
  const embeddingProvider = options.embeddingProvider ??
    new FakeEmbeddingProvider(config.embeddingModel, config.embeddingDimensions);
  const extractor = options.extractor ?? new StaticExtractor();
  const ocrProvider = options.ocrProvider ?? new FakeOcrProvider();
  const workflow = createIngestionWorkflow({ extractor, ocrProvider, generator, repository });
  const service = new KnowledgeService(repository, workflow, embeddingProvider, {
    allowedSourceHosts: config.allowedSourceHosts,
    maxChars: config.sourceInputMaxChars
  });
  const retrieval = createRetrievalService({
    repository,
    embeddingProvider,
    threshold: config.retrievalThreshold,
    defaultLimit: config.retrievalLimit
  });
  return {
    config,
    database,
    repository,
    generator,
    ocrProvider,
    embeddingProvider,
    extractor,
    workflow,
    service,
    retrieval
  };
}
