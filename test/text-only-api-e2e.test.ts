import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/api/app.js";
import type { TextContentClassifier, TextOnlyExtractor, TypedTextCardGenerator } from "../src/domain/text-only-ports.js";
import type { TextOnlyExtraction } from "../src/domain/text-only-card.js";
import { TextOnlyExtractionError } from "../src/infrastructure/text-only-browser-extractor.js";
import { SqliteTextOnlyRunRepository } from "../src/infrastructure/text-only-run-repository.js";
import {
  FakeTextClassifier,
  FakeTypedTextCardGenerator,
  TextOnlyModelError
} from "../src/infrastructure/text-only-models.js";
import { TextOnlyCardService } from "../src/services/text-only-card-service.js";
import { TextOnlyCardWorkflow } from "../src/workflows/text-only-card.js";
import { createHarness } from "./helpers.js";

const shareInput = "复制这条笔记 https://www.xiaohongshu.com/explore/abc123?xsec_token=top-secret&source=webshare";

function extracted(): TextOnlyExtraction {
  const body = "评估 RAG 系统需要观察检索质量。生成质量需要检查事实忠实度。系统性能需要观察延迟和成本。业务效果需要观察任务成功率和用户满意度。";
  return {
    title: "RAG 评估方法",
    body,
    sourceUrl: "https://www.xiaohongshu.com/explore/abc123",
    canonicalUrl: "https://www.xiaohongshu.com/explore/abc123",
    extractedAt: "2026-08-01T00:00:00.000Z",
    diagnostics: { blockedImageMediaRequests: 12, rawCandidateCount: 4, survivingBlockCount: 4, cleanedBodyChars: body.length }
  };
}

async function apiHarness(options: {
  extractor?: TextOnlyExtractor;
  classifier?: TextContentClassifier;
  generator?: TypedTextCardGenerator;
} = {}) {
  const legacy = createHarness();
  const textRepository = new SqliteTextOnlyRunRepository(legacy.database);
  const classifier = options.classifier ?? new FakeTextClassifier();
  const generator = options.generator ?? new FakeTypedTextCardGenerator();
  const workflow = new TextOnlyCardWorkflow(
    textRepository,
    options.extractor ?? { extract: vi.fn().mockResolvedValue(extracted()) },
    classifier,
    generator
  );
  const textOnlyService = new TextOnlyCardService(legacy.config, textRepository, workflow);
  const app = await createApp({
    config: legacy.config,
    repository: legacy.repository,
    extractor: legacy.extractor,
    ocrProvider: legacy.ocrProvider,
    generator: legacy.generator,
    embeddingProvider: legacy.embeddingProvider,
    retrievalService: legacy.retrieval,
    textOnlyService
  });
  return { ...legacy, textRepository, textOnlyService, app, classifier, generator };
}

describe("text-only card API", () => {
  it("returns successful classification and generated cards without persisting access tokens or OCR artifacts", async () => {
    const harness = await apiHarness();
    try {
      const response = await harness.app.inject({
        method: "POST",
        url: "/api/text-card-runs",
        payload: { url: shareInput, wait: true }
      });
      expect(response.statusCode).toBe(201);
      const run = response.json();
      expect(run).toMatchObject({
        status: "completed",
        sourceUrl: "https://www.xiaohongshu.com/explore/abc123",
        classification: { type: "knowledge", source: "llm" },
        templateType: "knowledge"
      });
      expect(response.body).not.toContain("top-secret");
      expect(response.body).not.toContain("xsec_token");
      for (const table of ["source_images", "ocr_runs", "ocr_regions", "evidence_blocks", "review_tasks", "embeddings"]) {
        const count = Number((harness.database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
        expect(count, table).toBe(0);
      }
    } finally {
      await harness.app.close();
      harness.repository.close();
    }
  });

  it("returns extraction-gate unsupported without classifier or generator", async () => {
    const classifier = new FakeTextClassifier();
    const generator = new FakeTypedTextCardGenerator();
    const classify = vi.spyOn(classifier, "classify");
    const generate = vi.spyOn(generator, "generate");
    const harness = await apiHarness({
      extractor: { extract: vi.fn().mockRejectedValue(new TextOnlyExtractionError("unsupported", "当前版本只支持能够直接提取正文文本的帖子，不支持图片文字识别", { ...extracted(), body: "不足" })) },
      classifier,
      generator
    });
    try {
      const response = await harness.app.inject({ method: "POST", url: "/api/text-card-runs", payload: { url: shareInput, wait: true } });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        status: "unsupported",
        classification: { type: "unsupported", source: "extraction_gate" }
      });
      expect(classify).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    } finally {
      await harness.app.close();
      harness.repository.close();
    }
  });

  it("returns classifier unsupported without generation", async () => {
    const generator = new FakeTypedTextCardGenerator();
    const generate = vi.spyOn(generator, "generate");
    const classifier: TextContentClassifier = {
      provider: "fake",
      model: "fake",
      promptVersion: "classification-v1",
      classify: vi.fn().mockResolvedValue({ type: "unsupported", confidence: 0.7, reason: "多种类型混合，无法判断主要目的。" })
    };
    const harness = await apiHarness({ classifier, generator });
    try {
      const response = await harness.app.inject({ method: "POST", url: "/api/text-card-runs", payload: { url: shareInput, wait: true } });
      expect(response.json()).toMatchObject({ status: "unsupported", classification: { source: "llm" } });
      expect(generate).not.toHaveBeenCalled();
    } finally {
      await harness.app.close();
      harness.repository.close();
    }
  });

  it("preserves classification across provider failure and invalid output", async () => {
    for (const generator of [
      {
        provider: "fake",
        model: "fake",
        templateVersion: () => "knowledge-learning-v1",
        generate: vi.fn().mockRejectedValue(new Error("provider credential top-secret"))
      },
      {
        provider: "fake",
        model: "fake",
        templateVersion: () => "knowledge-learning-v1",
        generate: vi.fn().mockResolvedValue({ templateType: "knowledge", cards: [] })
      }
    ] satisfies TypedTextCardGenerator[]) {
      const harness = await apiHarness({ generator });
      try {
        const response = await harness.app.inject({ method: "POST", url: "/api/text-card-runs", payload: { url: shareInput, wait: true } });
        expect(response.statusCode).toBe(422);
        expect(response.json()).toMatchObject({ status: "failed", classification: { type: "knowledge" } });
        expect(response.body).not.toContain("top-secret");
      } finally {
        await harness.app.close();
        harness.repository.close();
      }
    }
  });

  it("persists only safe schema issue paths and codes after classification", async () => {
    const generator: TypedTextCardGenerator = {
      provider: "fake",
      model: "fake",
      templateVersion: () => "knowledge-learning-v2",
      generate: vi.fn().mockRejectedValue(new TextOnlyModelError(
        "schema_invalid",
        "卡片结果未通过冻结模板 Schema 校验。（cards.0.id:invalid_type）",
        [{ path: "cards.0.id", code: "invalid_type" }]
      ))
    };
    const harness = await apiHarness({ generator });
    try {
      const response = await harness.app.inject({
        method: "POST",
        url: "/api/text-card-runs",
        payload: { url: shareInput, wait: true }
      });
      expect(response.statusCode).toBe(422);
      expect(response.json()).toMatchObject({
        status: "failed",
        classification: { type: "knowledge" },
        failureCode: "schema_invalid",
        failureReason: expect.stringContaining("cards.0.id:invalid_type")
      });
      expect(response.body).not.toContain("top-secret");
      expect(response.body).not.toContain("raw provider");
    } finally {
      await harness.app.close();
      harness.repository.close();
    }
  });

  it("supports queued creation and polling", async () => {
    let resolveExtraction!: (value: TextOnlyExtraction) => void;
    const pending = new Promise<TextOnlyExtraction>((resolve) => { resolveExtraction = resolve; });
    const harness = await apiHarness({ extractor: { extract: vi.fn().mockReturnValue(pending) } });
    try {
      const start = await harness.app.inject({ method: "POST", url: "/api/text-card-runs", payload: { url: shareInput, wait: false } });
      expect(start.statusCode).toBe(202);
      const id = start.json().id as string;
      const processing = await harness.app.inject({ method: "GET", url: `/api/text-card-runs/${id}` });
      expect(["queued", "processing"]).toContain(processing.json().status);
      resolveExtraction(extracted());
      let completed: Record<string, unknown> | undefined;
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        const poll = await harness.app.inject({ method: "GET", url: `/api/text-card-runs/${id}` });
        completed = poll.json();
        if (completed?.status === "completed") break;
      }
      expect(completed).toMatchObject({ status: "completed", classification: { type: "knowledge" } });
    } finally {
      await harness.app.close();
      harness.repository.close();
    }
  });
});
