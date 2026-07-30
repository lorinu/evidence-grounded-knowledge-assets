import { describe, expect, it } from "vitest";
import { segmentEvidence } from "../src/domain/evidence.js";
import { DeepSeekKnowledgeGenerator } from "../src/infrastructure/deepseek-knowledge-generator.js";
import { sourceFixture, testConfig } from "./helpers.js";
import type { EvidenceSpan } from "../src/domain/types.js";

function response(content: unknown) {
  return new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(content) } }]
  }), { status: 200 });
}

function imageBlockEvidence(): EvidenceSpan {
  return {
    id: "eb-image-1",
    evidenceType: "image",
    locator: "image-0001:block-0001",
    quote: "结论与例子应作为一个完整段落。",
    originalQuote: "结论与例子应作为一个完整段落。",
    startOffset: 0,
    endOffset: 16,
    imageId: "image-1",
    imageOrder: 0,
    imageHash: "a".repeat(64),
    boundingBox: {
      x: 100, y: 100, width: 800, height: 120,
      rotation: 0, coordinateSpace: "normalized_1000"
    },
    confidence: null,
    confidenceSource: "unavailable",
    humanVerified: false,
    ocrProvider: "fake",
    ocrModel: "fake-ocr",
    ocrModelVersion: "v1",
    regionIds: ["region-1", "region-2"]
  };
}

describe("DeepSeek knowledge aggregation provider", () => {
  it("sends evidence and accepts the fixed multi-card JSON contract", async () => {
    let requestBody = "";
    let authorization = "";
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmModel: "deepseek-v4-flash", llmApiKey: "deepseek-test-secret"
    }), async (_url, init) => {
      requestBody = String(init?.body);
      authorization = new Headers(init?.headers).get("authorization") ?? "";
      return response({ evidence_assessments: [], knowledge_cards: [{
        title: "Evidence-grounded evaluation",
        viewpoint: "Evaluation combines metrics and reviewed bad cases.",
        evidence_ids: [evidence[0]!.id],
        category: "AI evaluation", tags: ["evaluation"], applicable_scenarios: []
      }] });
    });
    const result = await generator.generate(source, evidence);
    expect(result.knowledgeCards[0]?.evidenceIds).toEqual([evidence[0]!.id]);
    expect(requestBody).toContain("knowledge_cards");
    expect(requestBody).not.toContain("deepseek-test-secret");
    expect(authorization).toBe("Bearer deepseek-test-secret");
  });

  it("rejects unknown evidence IDs", async () => {
    const source = sourceFixture();
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response({ evidence_assessments: [], knowledge_cards: [{
      title: "Unknown", viewpoint: "Unknown evidence.", evidence_ids: ["missing"],
      category: "AI", tags: [], applicable_scenarios: []
    }] }));
    await expect(generator.generate(source, segmentEvidence(source))).rejects.toThrow("unknown evidence_id");
  });

  it("rejects duplicate normalized viewpoints and evidence", async () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const card = {
      title: "Duplicate", viewpoint: "Same viewpoint", evidence_ids: [evidence[0]!.id],
      category: "AI", tags: [], applicable_scenarios: []
    };
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response({ evidence_assessments: [], knowledge_cards: [card, card] }));
    await expect(generator.generate(source, evidence)).rejects.toThrow("duplicate");
  });

  it("keeps semantic reliability separate from unavailable OCR confidence", async () => {
    const source = sourceFixture();
    const evidence = [imageBlockEvidence()];
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response({
      evidence_assessments: [{
        evidence_id: evidence[0]!.id,
        semantic_reliability: "low",
        reliability_reason: "The paragraph is coherent but cannot be cross-checked against body text."
      }],
      knowledge_cards: [{
        title: "Complete card",
        viewpoint: "The conclusion and example belong together.",
        evidence_ids: [evidence[0]!.id],
        category: "AI",
        tags: [],
        applicable_scenarios: []
      }]
    }));
    const result = await generator.generate(source, evidence);
    expect(result.evidenceAssessments[0]).toMatchObject({
      evidenceId: "eb-image-1",
      semanticReliability: "low",
      assessmentProvider: "deepseek"
    });
    expect(evidence[0]!.confidence).toBeNull();
    expect(evidence[0]!.confidenceSource).toBe("unavailable");
  });

  it("rejects missing or unknown Evidence Block assessments", async () => {
    const source = sourceFixture();
    const evidence = [imageBlockEvidence()];
    const card = {
      title: "Card", viewpoint: "Complete viewpoint", evidence_ids: [evidence[0]!.id],
      category: "AI", tags: [], applicable_scenarios: []
    };
    const missing = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response({ evidence_assessments: [], knowledge_cards: [card] }));
    await expect(missing.generate(source, evidence)).rejects.toThrow("omitted");

    const unknown = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response({
      evidence_assessments: [{
        evidence_id: "missing",
        semantic_reliability: "unknown",
        reliability_reason: "Unknown block."
      }],
      knowledge_cards: [card]
    }));
    await expect(unknown.generate(source, evidence)).rejects.toThrow("unknown evidence_id");
  });
});
