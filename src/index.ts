import { loadConfig, publicConfig } from "./config.js";
import { createApp } from "./api/app.js";
import { openDatabase, SqliteKnowledgeRepository } from "./infrastructure/database.js";
import {
  FakeEmbeddingProvider,
  FakeKnowledgeGenerator,
  FakeOcrProvider
} from "./infrastructure/providers.js";
import { DeepSeekKnowledgeGenerator } from "./infrastructure/deepseek-knowledge-generator.js";
import { XiaohongshuTextExtractor } from "./infrastructure/xiaohongshu-extractor.js";
import { BrowserXiaohongshuExtractor } from "./infrastructure/browser-acquisition.js";
import { QwenOcrProvider } from "./infrastructure/qwen-ocr-provider.js";
import { createRetrievalService } from "./workflows/retrieval.js";
import { SqliteTextOnlyRunRepository } from "./infrastructure/text-only-run-repository.js";
import { BrowserTextOnlyExtractor } from "./infrastructure/text-only-browser-extractor.js";
import {
  DeepSeekTextClassifier,
  DeepSeekTextJsonClient,
  DeepSeekTypedTextCardGenerator,
  FakeTextClassifier,
  FakeTypedTextCardGenerator
} from "./infrastructure/text-only-models.js";
import { TextOnlyCardWorkflow } from "./workflows/text-only-card.js";
import { TextOnlyCardService } from "./services/text-only-card-service.js";

const config = loadConfig();
const database = openDatabase(config.databasePath);
const repository = new SqliteKnowledgeRepository(database);
const generator = config.llmProvider === "deepseek"
  ? new DeepSeekKnowledgeGenerator(config)
  : new FakeKnowledgeGenerator(config.llmModel);
const embeddingProvider = new FakeEmbeddingProvider(
  config.embeddingModel,
  config.embeddingDimensions
);
const ocrProvider = config.ocrProvider === "qwen"
  ? new QwenOcrProvider(config)
  : new FakeOcrProvider();
const extractor = config.ocrProvider === "qwen"
  ? new BrowserXiaohongshuExtractor(config)
  : new XiaohongshuTextExtractor(config);
const retrievalService = createRetrievalService({
  repository,
  embeddingProvider,
  threshold: config.retrievalThreshold,
  defaultLimit: config.retrievalLimit
});
const textOnlyRepository = new SqliteTextOnlyRunRepository(database);
const textOnlyExtractor = new BrowserTextOnlyExtractor(config);
const textOnlyClient = config.llmProvider === "deepseek" ? new DeepSeekTextJsonClient(config) : undefined;
const textOnlyClassifier = textOnlyClient
  ? new DeepSeekTextClassifier(textOnlyClient, config)
  : new FakeTextClassifier();
const textOnlyGenerator = textOnlyClient
  ? new DeepSeekTypedTextCardGenerator(textOnlyClient, config)
  : new FakeTypedTextCardGenerator();
const textOnlyWorkflow = new TextOnlyCardWorkflow(
  textOnlyRepository,
  textOnlyExtractor,
  textOnlyClassifier,
  textOnlyGenerator
);
const textOnlyService = new TextOnlyCardService(config, textOnlyRepository, textOnlyWorkflow);
const app = await createApp({
  config,
  repository,
  extractor,
  ocrProvider,
  generator,
  embeddingProvider,
  retrievalService,
  textOnlyService
});

const shutdown = async () => {
  await app.close();
  repository.close();
};
process.on("SIGINT", () => void shutdown().then(() => process.exit(0)));
process.on("SIGTERM", () => void shutdown().then(() => process.exit(0)));

try {
  await app.listen({ host: config.host, port: config.port });
  app.log.info({ config: publicConfig(config) }, "Evidence-grounded knowledge assets server started");
} catch (error) {
  app.log.error(error);
  await shutdown();
  process.exit(1);
}
