import path from "node:path";
import { z } from "zod";

const integerFromEnv = (fallback: number) =>
  z.preprocess((value) => value === undefined ? fallback : Number(value), z.number().int().positive());

const numberFromEnv = (fallback: number) =>
  z.preprocess((value) => value === undefined ? fallback : Number(value), z.number().min(0));

const booleanFromEnv = (fallback: boolean) => z.preprocess((value) => {
  if (value === undefined) return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.trim().toLowerCase() === "true";
  return value;
}, z.boolean());

const schema = z.object({
  HOST: z.string().default("127.0.0.1"),
  PORT: integerFromEnv(3000),
  DATABASE_PATH: z.string().default("./data/knowledge.db"),
  IMAGE_STORAGE_DIR: z.string().default("./data/source-images"),
  ALLOWED_SOURCE_HOSTS: z.string().default("xiaohongshu.com,www.xiaohongshu.com,xhslink.com"),
  ALLOWED_IMAGE_HOSTS: z.string().default("xhscdn.com,sns-webpic-qc.xhscdn.com"),
  FETCH_TIMEOUT_MS: integerFromEnv(8_000),
  FETCH_MAX_BYTES: integerFromEnv(1_500_000),
  FETCH_MAX_IMAGE_BYTES: integerFromEnv(8_000_000),
  FETCH_MAX_REDIRECTS: integerFromEnv(3),
  MIN_EXTRACTED_CHARS: integerFromEnv(80),
  MIN_TEXT_ONLY_BODY_CHARS: integerFromEnv(200),
  SOURCE_INPUT_MAX_CHARS: integerFromEnv(10_000),
  LLM_PROVIDER: z.enum(["fake", "deepseek"]).default("fake"),
  LLM_MODEL: z.string().default("fake-grounded-v1"),
  DEEPSEEK_API_BASE_URL: z.string().url().default("https://api.deepseek.com"),
  DEEPSEEK_API_KEY: z.string().min(1).optional(),
  OCR_PROVIDER: z.enum(["fake", "qwen"]).default("fake"),
  OCR_MODEL: z.string().default("qwen-vl-ocr-2025-11-20"),
  OCR_API_REGION: z.enum(["cn-beijing", "ap-southeast-1", "us-east-1"]).default("cn-beijing"),
  OCR_API_BASE_URL: z.string().url().default(
    "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation"
  ),
  DASHSCOPE_API_KEY: z.string().min(1).optional(),
  OCR_TIMEOUT_MS: integerFromEnv(120_000),
  OCR_MAX_RETRIES: integerFromEnv(2),
  BROWSER_ACQUISITION_PROXY_URL: z.string().url().optional(),
  TEXT_ONLY_BROWSER_CHANNEL: z.enum(["chromium", "msedge"]).default("chromium"),
  TEXT_ONLY_BROWSER_PROFILE_DIR: z.string().trim().min(1).optional(),
  TEXT_ONLY_BROWSER_HEADLESS: booleanFromEnv(true),
  EMBEDDING_PROVIDER: z.enum(["fake"]).default("fake"),
  EMBEDDING_MODEL: z.string().default("fake-embedding-v1"),
  EMBEDDING_DIMENSIONS: integerFromEnv(64),
  RETRIEVAL_THRESHOLD: numberFromEnv(0.01),
  RETRIEVAL_LIMIT: integerFromEnv(10)
});

export type AppConfig = {
  host: string;
  port: number;
  databasePath: string;
  imageStorageDir: string;
  allowedSourceHosts: ReadonlySet<string>;
  allowedImageHosts: ReadonlySet<string>;
  fetchTimeoutMs: number;
  fetchMaxBytes: number;
  fetchMaxImageBytes: number;
  fetchMaxRedirects: number;
  minExtractedChars: number;
  minTextOnlyBodyChars: number;
  sourceInputMaxChars: number;
  llmProvider: "fake" | "deepseek";
  llmModel: string;
  llmBaseUrl: string;
  llmApiKey?: string;
  ocrProvider: "fake" | "qwen";
  ocrModel: string;
  ocrApiRegion: "cn-beijing" | "ap-southeast-1" | "us-east-1";
  ocrApiBaseUrl: string;
  ocrApiKey?: string;
  ocrTimeoutMs: number;
  ocrMaxRetries: number;
  browserAcquisitionProxyUrl?: string;
  textOnlyBrowserChannel: "chromium" | "msedge";
  textOnlyBrowserProfileDir?: string;
  textOnlyBrowserHeadless: boolean;
  embeddingProvider: "fake";
  embeddingModel: string;
  embeddingDimensions: number;
  retrievalThreshold: number;
  retrievalLimit: number;
};

export function textOnlyBrowserChannelOption(
  channel: AppConfig["textOnlyBrowserChannel"]
): { channel?: "msedge" } {
  return channel === "msedge" ? { channel: "msedge" } : {};
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.parse(env);
  return {
    host: parsed.HOST,
    port: parsed.PORT,
    databasePath: path.resolve(parsed.DATABASE_PATH),
    imageStorageDir: path.resolve(parsed.IMAGE_STORAGE_DIR),
    allowedSourceHosts: new Set(
      parsed.ALLOWED_SOURCE_HOSTS.split(",").map((host) => host.trim().toLowerCase()).filter(Boolean)
    ),
    allowedImageHosts: new Set(
      parsed.ALLOWED_IMAGE_HOSTS.split(",").map((host) => host.trim().toLowerCase()).filter(Boolean)
    ),
    fetchTimeoutMs: parsed.FETCH_TIMEOUT_MS,
    fetchMaxBytes: parsed.FETCH_MAX_BYTES,
    fetchMaxImageBytes: parsed.FETCH_MAX_IMAGE_BYTES,
    fetchMaxRedirects: parsed.FETCH_MAX_REDIRECTS,
    minExtractedChars: parsed.MIN_EXTRACTED_CHARS,
    minTextOnlyBodyChars: parsed.MIN_TEXT_ONLY_BODY_CHARS,
    sourceInputMaxChars: parsed.SOURCE_INPUT_MAX_CHARS,
    llmProvider: parsed.LLM_PROVIDER,
    llmModel: parsed.LLM_MODEL,
    llmBaseUrl: parsed.DEEPSEEK_API_BASE_URL,
    ...(parsed.DEEPSEEK_API_KEY ? { llmApiKey: parsed.DEEPSEEK_API_KEY } : {}),
    ocrProvider: parsed.OCR_PROVIDER,
    ocrModel: parsed.OCR_MODEL,
    ocrApiRegion: parsed.OCR_API_REGION,
    ocrApiBaseUrl: parsed.OCR_API_BASE_URL,
    ...(parsed.DASHSCOPE_API_KEY ? { ocrApiKey: parsed.DASHSCOPE_API_KEY } : {}),
    ocrTimeoutMs: parsed.OCR_TIMEOUT_MS,
    ocrMaxRetries: parsed.OCR_MAX_RETRIES,
    ...(parsed.BROWSER_ACQUISITION_PROXY_URL
      ? { browserAcquisitionProxyUrl: parsed.BROWSER_ACQUISITION_PROXY_URL }
      : {}),
    textOnlyBrowserChannel: parsed.TEXT_ONLY_BROWSER_CHANNEL,
    ...(parsed.TEXT_ONLY_BROWSER_PROFILE_DIR
      ? { textOnlyBrowserProfileDir: path.resolve(parsed.TEXT_ONLY_BROWSER_PROFILE_DIR) }
      : {}),
    textOnlyBrowserHeadless: parsed.TEXT_ONLY_BROWSER_HEADLESS,
    embeddingProvider: parsed.EMBEDDING_PROVIDER,
    embeddingModel: parsed.EMBEDDING_MODEL,
    embeddingDimensions: parsed.EMBEDDING_DIMENSIONS,
    retrievalThreshold: parsed.RETRIEVAL_THRESHOLD,
    retrievalLimit: parsed.RETRIEVAL_LIMIT
  };
}

export function publicConfig(config: AppConfig) {
  return {
    host: config.host,
    port: config.port,
    databasePath: config.databasePath,
    allowedSourceHosts: [...config.allowedSourceHosts],
    allowedImageHosts: [...config.allowedImageHosts],
    llmProvider: config.llmProvider,
    llmModel: config.llmModel,
    llmBaseUrl: config.llmBaseUrl,
    ocrProvider: config.ocrProvider,
    ocrModel: config.ocrModel,
    ocrApiRegion: config.ocrApiRegion,
    ocrApiBaseUrl: config.ocrApiBaseUrl,
    embeddingProvider: config.embeddingProvider,
    embeddingModel: config.embeddingModel
  };
}
