import { describe, expect, it, vi } from "vitest";
import type { NormalizedSourceInput } from "../src/domain/types.js";
import type {
  TextContentClassifier,
  TextOnlyExtractor,
  TextOnlyRunRepository,
  TypedTextCardGenerator
} from "../src/domain/text-only-ports.js";
import type { TextOnlyExtraction, TextOnlyRun } from "../src/domain/text-only-card.js";
import { TextOnlyExtractionError } from "../src/infrastructure/text-only-browser-extractor.js";
import { FakeTypedTextCardGenerator } from "../src/infrastructure/text-only-models.js";
import { TextOnlyCardWorkflow } from "../src/workflows/text-only-card.js";

const source: NormalizedSourceInput = {
  acquisitionUrl: "https://www.xiaohongshu.com/explore/example?xsec_token=ephemeral",
  safeSourceUrl: "https://www.xiaohongshu.com/explore/example"
};

function extraction(): TextOnlyExtraction {
  const body = "评估 RAG 系统需要观察检索质量。生成质量需要检查事实忠实度。系统性能需要观察延迟和成本。业务效果需要观察任务成功率和用户满意度。";
  return {
    title: "RAG 评估方法",
    body,
    sourceUrl: source.safeSourceUrl,
    canonicalUrl: source.safeSourceUrl,
    extractedAt: "2026-08-01T00:00:00.000Z",
    diagnostics: { blockedImageMediaRequests: 8, rawCandidateCount: 4, survivingBlockCount: 4, cleanedBodyChars: body.length }
  };
}

class MemoryTextRunRepository implements TextOnlyRunRepository {
  run: TextOnlyRun = { id: "run-1", sourceUrl: source.safeSourceUrl, status: "queued", stage: "queued", startedAt: "now" };
  events: string[] = [];
  create(run: TextOnlyRun) { this.run = structuredClone(run); }
  get() { return structuredClone(this.run); }
  updateStage(_id: string, stage: TextOnlyRun["stage"]) { this.events.push(stage); this.run.stage = stage; this.run.status = "processing"; return this.get()!; }
  saveExtraction(_id: string, value: TextOnlyExtraction) { this.events.push("extraction_saved"); this.run.extraction = value; return this.get()!; }
  saveClassification(_id: string, value: NonNullable<TextOnlyRun["classification"]>) { this.events.push("classification_saved"); this.run.classification = value; this.run.classifiedAt = value.classifiedAt; return this.get()!; }
  complete(_id: string, result: NonNullable<TextOnlyRun["result"]>) { this.events.push("completed"); this.run.result = result; this.run.templateType = result.templateType; this.run.templateVersion = result.templateVersion; this.run.status = "completed"; this.run.stage = "completed"; return this.get()!; }
  markUnsupported(_id: string, reason: string) { this.events.push("unsupported"); this.run.status = "unsupported"; this.run.stage = "unsupported"; this.run.failureReason = reason; return this.get()!; }
  markFailed(_id: string, code: string, reason: string) { this.events.push("failed"); this.run.status = "failed"; this.run.stage = "failed"; this.run.failureCode = code; this.run.failureReason = reason; return this.get()!; }
}

function supportedClassifier(type: "interview" | "knowledge" | "experience" | "unsupported" = "knowledge"): TextContentClassifier {
  return {
    provider: "fake",
    model: "fake",
    promptVersion: "classifier-v1",
    classify: vi.fn().mockResolvedValue({ type, confidence: 0.9, reason: type === "unsupported" ? "主目的不明确。" : "规则匹配。" })
  };
}

describe("independent text-only workflow", () => {
  it("persists classification before invoking exactly one routed generator", async () => {
    const repository = new MemoryTextRunRepository();
    const classifier = supportedClassifier();
    const delegate = new FakeTypedTextCardGenerator();
    const generator: TypedTextCardGenerator = {
      provider: delegate.provider,
      model: delegate.model,
      templateVersion: (type) => delegate.templateVersion(type),
      generate: vi.fn(async (type, value) => {
        expect(repository.events.at(-1)).toBe("generating");
        expect(repository.events).toContain("classification_saved");
        return delegate.generate(type, value);
      })
    };
    const extractor: TextOnlyExtractor = { extract: vi.fn().mockResolvedValue(extraction()) };
    const result = await new TextOnlyCardWorkflow(repository, extractor, classifier, generator).execute("run-1", source);
    expect(result.status).toBe("completed");
    expect(result.classification?.type).toBe("knowledge");
    expect(generator.generate).toHaveBeenCalledTimes(1);
    expect(repository.events.indexOf("classification_saved")).toBeLessThan(repository.events.indexOf("generating"));
  });

  it("stops at extraction unsupported with no classifier, generator or OCR call", async () => {
    const repository = new MemoryTextRunRepository();
    const classifier = supportedClassifier();
    const generator = new FakeTypedTextCardGenerator();
    const generate = vi.spyOn(generator, "generate");
    const ocrSpy = vi.fn(() => { throw new Error("OCR must never be called"); });
    const partial = extraction();
    partial.body = "正文不足";
    const extractor: TextOnlyExtractor = {
      extract: vi.fn().mockRejectedValue(new TextOnlyExtractionError("unsupported", "不支持图片文字识别", partial))
    };
    const result = await new TextOnlyCardWorkflow(repository, extractor, classifier, generator).execute("run-1", source);
    expect(result).toMatchObject({
      status: "unsupported",
      classification: { type: "unsupported", source: "extraction_gate" }
    });
    expect(classifier.classify).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    expect(ocrSpy).not.toHaveBeenCalled();
  });

  it("stops on a real-page access challenge with no classifier, generator or OCR call", async () => {
    const repository = new MemoryTextRunRepository();
    const classifier = supportedClassifier();
    const generator = new FakeTypedTextCardGenerator();
    const generate = vi.spyOn(generator, "generate");
    const ocrSpy = vi.fn(() => { throw new Error("OCR must never be called"); });
    const extractor: TextOnlyExtractor = {
      extract: vi.fn().mockRejectedValue(new TextOnlyExtractionError(
        "page_inaccessible",
        "小红书返回了 IP 风险控制（300012），本次采集已停止且不会自动重试。"
      ))
    };
    const result = await new TextOnlyCardWorkflow(repository, extractor, classifier, generator)
      .execute("run-1", source);
    expect(result).toMatchObject({
      status: "failed",
      failureCode: "page_inaccessible",
      failureReason: expect.stringContaining("300012")
    });
    expect(classifier.classify).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    expect(ocrSpy).not.toHaveBeenCalled();
  });

  it("stops classifier unsupported before generation", async () => {
    const repository = new MemoryTextRunRepository();
    const classifier = supportedClassifier("unsupported");
    const generator = new FakeTypedTextCardGenerator();
    const generate = vi.spyOn(generator, "generate");
    const result = await new TextOnlyCardWorkflow(
      repository,
      { extract: vi.fn().mockResolvedValue(extraction()) },
      classifier,
      generator
    ).execute("run-1", source);
    expect(result.status).toBe("unsupported");
    expect(result.classification).toMatchObject({ type: "unsupported", source: "llm" });
    expect(generate).not.toHaveBeenCalled();
  });

  it("preserves committed classification when generation fails", async () => {
    const repository = new MemoryTextRunRepository();
    const generator: TypedTextCardGenerator = {
      provider: "fake",
      model: "fake",
      templateVersion: () => "knowledge-learning-v1",
      generate: vi.fn().mockRejectedValue(new Error("unsafe internal details"))
    };
    const result = await new TextOnlyCardWorkflow(
      repository,
      { extract: vi.fn().mockResolvedValue(extraction()) },
      supportedClassifier(),
      generator
    ).execute("run-1", source);
    expect(result).toMatchObject({
      status: "failed",
      failureCode: "text_only_workflow_failed",
      classification: { type: "knowledge" }
    });
    expect(result.failureReason).not.toContain("unsafe internal details");
  });
});
