import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { EmbeddingProvider, KnowledgeGenerator } from "../src/domain/ports.js";
import type { ExtractedContent } from "../src/domain/types.js";
import { KnowledgeGenerationError } from "../src/infrastructure/deepseek-knowledge-generator.js";
import { createHarness, StaticExtractor } from "./helpers.js";

async function createDraft() {
  const harness = createHarness();
  const run = await harness.service.ingest("https://www.xiaohongshu.com/explore/test-note");
  expect(run.status).toBe("awaiting_review");
  const card = harness.service.getCard(run.cardId!)!;
  return { ...harness, run, card };
}

describe("ingestion, lifecycle and retrieval", () => {
  it("preserves a classified knowledge-generation failure for the API and audit record", async () => {
    const generator: KnowledgeGenerator = {
      provider: "deepseek",
      model: "fixture",
      async generate() {
        throw new KnowledgeGenerationError(
          "knowledge_generation_evidence_invalid",
          "DeepSeek card card-1 referenced unknown evidence alias E9999."
        );
      }
    };
    const harness = createHarness({ generator });
    try {
      const run = await harness.service.ingest("https://www.xiaohongshu.com/explore/test-note");
      expect(run).toMatchObject({
        status: "failed",
        stage: "failed",
        failureCode: "knowledge_generation_evidence_invalid",
        failureMessage: "DeepSeek card card-1 referenced unknown evidence alias E9999."
      });
      expect(harness.repository.getRun(run.id)).toMatchObject({
        failureCode: "knowledge_generation_evidence_invalid"
      });
    } finally {
      harness.repository.close();
    }
  });

  it("persists one independent draft per generated viewpoint with shared evidence", async () => {
    const generator: KnowledgeGenerator = {
      provider: "fake", model: "multi-card-v1",
      async generate(_content, evidence) {
        return { evidenceAssessments: [], knowledgeCards: ["First complete viewpoint", "Second complete viewpoint"].map((viewpoint, index) => ({
          title: `Card ${index + 1}`, viewpoint,
          evidenceIds: [evidence[index]!.id],
          category: "Test", tags: [], applicableScenarios: []
        })) };
      }
    };
    const harness = createHarness({ generator });
    const run = await harness.service.ingest("https://www.xiaohongshu.com/explore/test-note");
    expect(run.cardIds).toHaveLength(2);
    expect(run.cardId).toBe(run.cardIds?.[0]);
    const drafts = harness.service.listCards("draft");
    expect(drafts.map((card) => card.title)).toEqual(["Card 1", "Card 2"]);
    expect(new Set(drafts.map((card) => card.sourceId)).size).toBe(1);
    expect(drafts.every((card) => card.knowledgePoints.length === 1)).toBe(true);
    harness.service.delete(drafts[0]!.id);
    expect(harness.service.getCard(drafts[1]!.id)?.source.blocks).toEqual(drafts[1]!.source.blocks);
    harness.repository.close();
  });

  it("persists an auditable draft whose points all have evidence", async () => {
    const { repository, card } = await createDraft();
    expect(card.status).toBe("draft");
    expect(card.knowledgePoints.length).toBeGreaterThan(0);
    expect(card.knowledgePoints.every((point) => point.evidenceIds.length > 0)).toBe(true);
    expect(card.generation.model).toBe("fake-grounded-v1");
    repository.close();
  });

  it("persists an image-only OCR draft with per-image run provenance", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "knowledge-ocr-"));
    const storagePath = path.join(directory, "fixture.webp");
    const bytes = Buffer.from("deterministic-image-fixture");
    await writeFile(storagePath, bytes);
    const imageHash = createHash("sha256").update(bytes).digest("hex");
    const source: ExtractedContent = {
      sourceUrl: "https://www.xiaohongshu.com/explore/image-fixture",
      canonicalUrl: "https://www.xiaohongshu.com/explore/image-fixture",
      title: "Image-only fixture",
      blocks: [],
      rawText: "",
      contentFingerprint: "image-fixture",
      extractedAt: "2026-07-28T00:00:00.000Z",
      images: [{
        id: "image-1",
        imageOrder: 0,
        imageHash,
        contentType: "image/webp",
        byteLength: bytes.byteLength,
        storagePath,
        acquiredAt: "2026-07-28T00:00:00.000Z"
      }]
    };
    const generator: KnowledgeGenerator = {
      provider: "fake",
      model: "low-reliability-v1",
      async generate(_content, evidence) {
        const block = evidence.find((item) => item.regionIds?.length)!;
        return {
          evidenceAssessments: [{
            evidenceId: block.id,
            semanticReliability: "low",
            reliabilityReason: "Image paragraph cannot be cross-checked against body text.",
            assessmentProvider: "fake",
            assessmentModel: this.model,
            assessmentPromptVersion: "integrated-evidence-review-v2",
            assessedAt: "2026-07-30T00:00:00.000Z"
          }],
          knowledgeCards: [{
            title: "Integrated image knowledge",
            viewpoint: "The image provides one integrated knowledge point.",
            evidenceIds: [block.id],
            category: "Test",
            tags: [],
            applicableScenarios: []
          }]
        };
      }
    };
    const harness = createHarness({ extractor: new StaticExtractor(source), generator });
    try {
      const run = await harness.service.ingest(source.sourceUrl);
      expect(run.status).toBe("awaiting_review");
      const card = harness.service.getCard(run.cardId!)!;
      expect(card.evidence).toEqual(expect.arrayContaining([
        expect.objectContaining({
          evidenceType: "image",
          imageId: "image-1",
          imageHash,
          confidence: null,
          confidenceSource: "unavailable",
          humanVerified: false,
          regionIds: expect.any(Array)
        })
      ]));
      expect(card.source.evidenceBlocks?.[0]?.regions).toEqual([
        expect.objectContaining({ text: "fixture OCR image 1" })
      ]);
      expect(card.knowledgePoints[0]?.evidenceIds[0]).toMatch(/^eb_/u);
      expect(card.source.ocrRuns?.[0]).toMatchObject({
        imageId: "image-1",
        provider: "fake",
        outcome: "success"
      });
      const confirmed = await harness.service.confirm(card.id, {
        title: card.title,
        knowledgePoints: card.knowledgePoints
      });
      expect(confirmed.status).toBe("confirmed");
      expect(confirmed.source.ocrRegions?.[0]?.humanVerified).toBe(false);
      expect(confirmed.evidence.find((item) => item.id.startsWith("eb_"))).toMatchObject({
        semanticReliability: "low",
        reliabilityReason: "Image paragraph cannot be cross-checked against body text."
      });
    } finally {
      harness.repository.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("keeps drafts out of retrieval, then indexes a confirmed revision", async () => {
    const { repository, service, retrieval, card } = await createDraft();
    expect(await retrieval.search("offline metrics human bad cases")).toEqual([]);
    const confirmed = await service.confirm(card.id, {
      title: card.title,
      knowledgePoints: card.knowledgePoints.map((point) => ({
        statement: point.statement,
        evidenceIds: point.evidenceIds
      }))
    });
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.revision).toBe(2);
    expect(confirmed.indexStatus).toBe("indexed");
    const results = await retrieval.search("offline metrics human bad cases");
    expect(results[0]?.cardId).toBe(card.id);
    expect(results[0]?.knowledgePoints[0]?.evidence.length).toBeGreaterThan(0);
    expect(results[0]?.sourceUrl).toContain("xiaohongshu.com");
    repository.close();
  });

  it("stores user edits as a new revision and preserves original generation metadata", async () => {
    const { repository, service, card } = await createDraft();
    const confirmed = await service.confirm(card.id, {
      title: "Human-confirmed evaluation notes",
      knowledgePoints: card.knowledgePoints.map((point) => ({
        statement: point.statement,
        evidenceIds: point.evidenceIds
      })),
      userNotes: ["Use this in an evaluation project."]
    });
    expect(confirmed.title).toBe("Human-confirmed evaluation notes");
    expect(confirmed.userNotes).toEqual(["Use this in an evaluation project."]);
    expect(confirmed.generation.promptVersion).toBe("task-oriented-cards-v2");
    expect(repository.getMetrics().find((metric) => metric.name === "draft_edited")?.value).toBe(1);
    expect(repository.getMetrics().find((metric) => metric.name === "collection_completion_ms")?.value)
      .toBeGreaterThanOrEqual(0);
    expect(repository.getCardRevisions(card.id).map((revision) => revision.createdBy))
      .toEqual(["user", "ai"]);
    repository.close();
  });

  it("soft deletion removes a confirmed card from retrieval", async () => {
    const { repository, service, retrieval, card } = await createDraft();
    await service.confirm(card.id, {
      title: card.title,
      knowledgePoints: card.knowledgePoints.map((point) => ({
        statement: point.statement,
        evidenceIds: point.evidenceIds
      }))
    });
    service.delete(card.id);
    expect(await retrieval.search("offline metrics")).toEqual([]);
    expect(service.getCard(card.id)).toBeUndefined();
    repository.close();
  });

  it("retains a confirmed asset when embedding generation fails", async () => {
    const failing: EmbeddingProvider = {
      provider: "fake",
      model: "failing-v1",
      dimensions: 2,
      async embed() {
        throw new Error("intentional embedding failure");
      }
    };
    const harness = createHarness({ embeddingProvider: failing });
    const run = await harness.service.ingest("https://www.xiaohongshu.com/explore/test-note");
    const card = harness.service.getCard(run.cardId!)!;
    const confirmed = await harness.service.confirm(card.id, {
      title: card.title,
      knowledgePoints: card.knowledgePoints.map((point) => ({
        statement: point.statement,
        evidenceIds: point.evidenceIds
      }))
    });
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.indexStatus).toBe("failed");
    expect(harness.repository.listIndexableCards().map((item) => item.id)).toContain(card.id);
    harness.repository.close();
  });
});
