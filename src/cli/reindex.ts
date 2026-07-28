import { loadConfig } from "../config.js";
import { openDatabase, SqliteKnowledgeRepository } from "../infrastructure/database.js";
import {
  FakeEmbeddingProvider,
  FakeKnowledgeGenerator,
  FakeOcrProvider
} from "../infrastructure/providers.js";
import { XiaohongshuTextExtractor } from "../infrastructure/xiaohongshu-extractor.js";
import { createIngestionWorkflow } from "../workflows/ingestion.js";
import { createRetrievalService } from "../workflows/retrieval.js";
import { KnowledgeService } from "../services/knowledge-service.js";

const config = loadConfig();
const repository = new SqliteKnowledgeRepository(openDatabase(config.databasePath));
const embeddingProvider = new FakeEmbeddingProvider(config.embeddingModel, config.embeddingDimensions);
const workflow = createIngestionWorkflow({
  extractor: new XiaohongshuTextExtractor(config),
  ocrProvider: new FakeOcrProvider(),
  generator: new FakeKnowledgeGenerator(config.llmModel),
  repository
});
createRetrievalService({
  repository,
  embeddingProvider,
  threshold: config.retrievalThreshold,
  defaultLimit: config.retrievalLimit
});
const service = new KnowledgeService(repository, workflow, embeddingProvider, {
  allowedSourceHosts: config.allowedSourceHosts,
  maxChars: config.sourceInputMaxChars
});
const result = await service.reindex();
process.stdout.write(`${JSON.stringify({
  ...result,
  embeddingModel: embeddingProvider.model
}, null, 2)}\n`);
repository.close();
