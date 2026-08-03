import type { NormalizedSourceInput } from "../domain/types.js";
import type {
  TextContentClassifier,
  TextOnlyExtractor,
  TextOnlyRunRepository,
  TypedTextCardGenerator
} from "../domain/text-only-ports.js";
import {
  TEXT_ONLY_UNSUPPORTED_REASON,
  textClassificationResponseSchema,
  textOnlyGeneratedResultSchema,
  validateSourceQuotes,
  type TextOnlyClassification,
  type TextOnlyExtraction,
  type TextOnlyRun
} from "../domain/text-only-card.js";
import { TextOnlyExtractionError } from "../infrastructure/text-only-browser-extractor.js";
import { TextOnlyModelError } from "../infrastructure/text-only-models.js";

function completeExtraction(value: Partial<TextOnlyExtraction> | undefined): value is TextOnlyExtraction {
  return Boolean(
    value
    && typeof value.title === "string"
    && typeof value.body === "string"
    && typeof value.sourceUrl === "string"
    && typeof value.canonicalUrl === "string"
    && typeof value.extractedAt === "string"
    && value.diagnostics
  );
}

function safeFailure(error: unknown): { code: string; reason: string } {
  if (error instanceof TextOnlyExtractionError) {
    return { code: error.code, reason: error.message };
  }
  if (error instanceof TextOnlyModelError) {
    return { code: error.code, reason: error.message };
  }
  return { code: "text_only_workflow_failed", reason: "纯文本知识卡片流程执行失败。" };
}

export class TextOnlyCardWorkflow {
  constructor(
    private readonly repository: TextOnlyRunRepository,
    private readonly extractor: TextOnlyExtractor,
    private readonly classifier: TextContentClassifier,
    private readonly generator: TypedTextCardGenerator
  ) {}

  async execute(runId: string, source: NormalizedSourceInput): Promise<TextOnlyRun> {
    try {
      this.repository.updateStage(runId, "extracting");
      let extraction: TextOnlyExtraction;
      try {
        extraction = await this.extractor.extract(source);
      } catch (error) {
        if (error instanceof TextOnlyExtractionError && error.code === "unsupported") {
          if (completeExtraction(error.partial)) this.repository.saveExtraction(runId, error.partial);
          const classifiedAt = new Date().toISOString();
          this.repository.saveClassification(runId, {
            type: "unsupported",
            confidence: 1,
            reason: TEXT_ONLY_UNSUPPORTED_REASON,
            source: "extraction_gate",
            provider: "system",
            model: "deterministic-text-sufficiency-v1",
            promptVersion: "text-extraction-gate-v1",
            classifiedAt
          });
          return this.repository.markUnsupported(runId, TEXT_ONLY_UNSUPPORTED_REASON);
        }
        throw error;
      }
      this.repository.saveExtraction(runId, extraction);

      this.repository.updateStage(runId, "classifying");
      const classified = textClassificationResponseSchema.safeParse(await this.classifier.classify(extraction));
      if (!classified.success) {
        throw new TextOnlyModelError("schema_invalid", "分类结果未通过严格三字段 Schema 校验。");
      }
      const classification: TextOnlyClassification = {
        ...classified.data,
        source: "llm",
        provider: this.classifier.provider,
        model: this.classifier.model,
        promptVersion: this.classifier.promptVersion,
        classifiedAt: new Date().toISOString()
      };
      this.repository.saveClassification(runId, classification);
      if (classification.type === "unsupported") {
        return this.repository.markUnsupported(runId, classification.reason);
      }

      this.repository.updateStage(runId, "generating");
      const generated = textOnlyGeneratedResultSchema.safeParse(
        await this.generator.generate(classification.type, extraction)
      );
      if (!generated.success) {
        throw new TextOnlyModelError("schema_invalid", "卡片结果未通过冻结模板 Schema 校验。");
      }
      if (
        generated.data.templateType !== classification.type
        || generated.data.templateVersion !== this.generator.templateVersion(classification.type)
      ) {
        throw new TextOnlyModelError("template_mismatch", "生成结果与已持久化分类的模板路由不一致。");
      }
      try {
        validateSourceQuotes(extraction, generated.data);
      } catch {
        throw new TextOnlyModelError("source_validation_failed", "卡片结果未通过来源对应或结构校验。");
      }
      return this.repository.complete(runId, generated.data);
    } catch (error) {
      const failure = safeFailure(error);
      return this.repository.markFailed(runId, failure.code, failure.reason);
    }
  }
}
