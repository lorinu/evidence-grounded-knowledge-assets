import { loadConfig } from "../config.js";
import { normalizeSourceInput } from "../infrastructure/share-input.js";
import {
  BrowserTextOnlyExtractor,
  TextOnlyExtractionError
} from "../infrastructure/text-only-browser-extractor.js";
import {
  DeepSeekTextClassifier,
  DeepSeekTextJsonClient,
  DeepSeekTypedTextCardGenerator,
  FakeTextClassifier,
  FakeTypedTextCardGenerator
} from "../infrastructure/text-only-models.js";

const rawInputs = process.env.TEXT_ONLY_SOURCE_INPUTS_JSON;
if (!rawInputs) {
  throw new Error("Set TEXT_ONLY_SOURCE_INPUTS_JSON to a JSON array of ephemeral share inputs.");
}
const inputs = JSON.parse(rawInputs) as unknown;
if (!Array.isArray(inputs) || inputs.some((item) => typeof item !== "string")) {
  throw new Error("TEXT_ONLY_SOURCE_INPUTS_JSON must be a JSON string array.");
}

const config = loadConfig();
const acquisitionOnly = process.env.TEXT_ONLY_LIVE_ACQUISITION_ONLY !== "false";
const extractor = new BrowserTextOnlyExtractor(config);
const client = config.llmProvider === "deepseek" ? new DeepSeekTextJsonClient(config) : undefined;
const classifier = client ? new DeepSeekTextClassifier(client, config) : new FakeTextClassifier();
const generator = client ? new DeepSeekTypedTextCardGenerator(client, config) : new FakeTypedTextCardGenerator();
const outcomes: Array<Record<string, unknown>> = [];
let classifierCalls = 0;
let generatorCalls = 0;

function safeFailureCategory(error: unknown): string {
  if (!(error instanceof TextOnlyExtractionError)) return "processing_failed";
  if (/300012|IP 风险/u.test(error.message)) return "risk_challenge";
  if (/300031|暂时无法浏览|暂时不可浏览|不存在/u.test(error.message)) return "content_unavailable";
  if (/安全验证|验证码/u.test(error.message)) return "verification_required";
  if (/登录/u.test(error.message)) return "login_required";
  if (/没有停留在对应的帖子详情页|对应的帖子详情页/u.test(error.message)) return "item_identity_mismatch";
  return error.code;
}

for (const rawInput of inputs) {
  let safeSourceUrl = "unresolved";
  try {
    const source = normalizeSourceInput(rawInput, config.allowedSourceHosts, config.sourceInputMaxChars);
    safeSourceUrl = source.safeSourceUrl;
    const extraction = await extractor.extract(source);
    if (acquisitionOnly) {
      outcomes.push({
        safeSourceUrl,
        status: "acquired",
        blockedImageMediaRequests: extraction.diagnostics.blockedImageMediaRequests,
        cleanedBodyChars: extraction.diagnostics.cleanedBodyChars
      });
      continue;
    }
    classifierCalls += 1;
    const classification = await classifier.classify(extraction);
    if (classification.type === "unsupported") {
      outcomes.push({ safeSourceUrl, status: "unsupported", classificationType: "unsupported", reason: classification.reason });
      continue;
    }
    generatorCalls += 1;
    const result = await generator.generate(classification.type, extraction);
    outcomes.push({
      safeSourceUrl,
      status: "completed",
      blockedImageMediaRequests: extraction.diagnostics.blockedImageMediaRequests,
      cleanedBodyChars: extraction.diagnostics.cleanedBodyChars,
      classificationType: classification.type,
      confidence: classification.confidence,
      templateType: result.templateType,
      generatedCardCount: result.cards.length
    });
  } catch (error) {
    outcomes.push({
      safeSourceUrl,
      status: error instanceof TextOnlyExtractionError && error.code === "unsupported" ? "unsupported" : "access_or_processing_failed",
      failureCode: error instanceof TextOnlyExtractionError ? error.code : "processing_failed",
      failureCategory: safeFailureCategory(error)
    });
  }
}

const counts = outcomes.reduce<Record<string, number>>((summary, item) => {
  const status = String(item.status);
  summary[status] = (summary[status] ?? 0) + 1;
  return summary;
}, {});
process.stdout.write(`${JSON.stringify({
  auditedAt: new Date().toISOString(),
  browserMode: config.textOnlyBrowserProfileDir ? "dedicated_local_session" : "anonymous_ephemeral",
  acquisitionOnly,
  classifierCalls,
  generatorCalls,
  ocrCalls: 0,
  counts,
  outcomes
}, null, 2)}\n`);
