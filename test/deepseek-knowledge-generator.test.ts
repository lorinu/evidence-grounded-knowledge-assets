import { describe, expect, it } from "vitest";
import { segmentEvidence } from "../src/domain/evidence.js";
import { evidenceAlias } from "../src/domain/knowledge-card-generation.js";
import { DeepSeekKnowledgeGenerator } from "../src/infrastructure/deepseek-knowledge-generator.js";
import { sourceFixture, testConfig } from "./helpers.js";
import type { EvidenceSpan } from "../src/domain/types.js";

function response(content: unknown) {
  return new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 }
  }), { status: 200 });
}

function guidePayload(
  evidenceId: string,
  overrides: Record<string, unknown> = {},
  assessments: unknown[] = []
) {
  return {
    source_structure: "guide",
    classification_evidence_ids: [evidenceId],
    evidence_assessments: assessments,
    knowledge_cards: [{
      temporary_id: "card-1",
      card_type: "guide",
      parent_temporary_id: null,
      sibling_order: null,
      title: "Evidence-grounded evaluation",
      viewpoint: "Evaluation combines metrics and reviewed bad cases.",
      evidence_ids: [evidenceId],
      structured_sections: [],
      question: null,
      answer: null,
      answer_status: null,
      question_evidence_ids: [],
      answer_evidence_ids: [],
      category: "AI evaluation",
      tags: ["evaluation"],
      applicable_scenarios: [],
      ...overrides
    }]
  };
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
      return response(guidePayload(evidenceAlias(0)));
    });
    const result = await generator.generate(source, evidence);
    expect(result.knowledgeCards[0]?.evidenceIds).toEqual([evidence[0]!.id]);
    expect(requestBody).toContain("knowledge_cards");
    expect(requestBody).toContain(evidenceAlias(0));
    expect(requestBody).not.toContain(evidence[0]!.id);
    expect(requestBody).not.toContain("deepseek-test-secret");
    expect(authorization).toBe("Bearer deepseek-test-secret");
  });

  it("rejects unknown evidence IDs", async () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response(guidePayload(evidenceAlias(0), {
      title: "Unknown", viewpoint: "Unknown evidence.", evidence_ids: ["missing"]
    })));
    await expect(generator.generate(source, evidence)).rejects.toMatchObject({
      code: "knowledge_generation_evidence_invalid"
    });
  });

  it("rejects duplicate normalized viewpoints and evidence", async () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const payload = guidePayload(evidenceAlias(0), {
      title: "Duplicate", viewpoint: "Same viewpoint"
    });
    payload.knowledge_cards.push({
      ...payload.knowledge_cards[0]!,
      temporary_id: "card-2"
    });
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response(payload));
    await expect(generator.generate(source, evidence)).rejects.toThrow("duplicate");
  });

  it("keeps semantic reliability separate from unavailable OCR confidence", async () => {
    const source = sourceFixture();
    const evidence = [imageBlockEvidence()];
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response(guidePayload(evidenceAlias(0), {
      title: "Complete card",
      viewpoint: "The conclusion and example belong together.",
      category: "AI",
      tags: []
    }, [{
        evidence_id: evidenceAlias(0),
        semantic_reliability: "low",
        reliability_reason: "The paragraph is coherent but cannot be cross-checked against body text."
      }])));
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
    const missing = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response(guidePayload(evidenceAlias(0), {
      title: "Card", viewpoint: "Complete viewpoint", category: "AI", tags: []
    })));
    await expect(missing.generate(source, evidence)).rejects.toThrow("omitted");

    const unknown = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response(guidePayload(evidenceAlias(0), {
      title: "Card", viewpoint: "Complete viewpoint", category: "AI", tags: []
    }, [{
        evidence_id: "missing",
        semantic_reliability: "unknown",
        reliability_reason: "Unknown block."
      }])));
    await expect(unknown.generate(source, evidence)).rejects.toMatchObject({
      code: "knowledge_generation_evidence_invalid"
    });
  });

  it("normalizes omitted nullable and optional collection fields without weakening evidence aliases", async () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const payload = guidePayload(evidenceAlias(0));
    const card = payload.knowledge_cards[0] as Record<string, unknown>;
    delete card.parent_temporary_id;
    delete card.sibling_order;
    delete card.structured_sections;
    delete card.question;
    delete card.answer;
    delete card.answer_status;
    delete card.question_evidence_ids;
    delete card.answer_evidence_ids;
    delete card.tags;
    delete card.applicable_scenarios;
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response(payload));
    const result = await generator.generate(source, evidence);
    expect(result.knowledgeCards[0]).toMatchObject({
      evidenceIds: [evidence[0]!.id],
      structuredSections: [],
      questionEvidenceIds: [],
      answerEvidenceIds: [],
      tags: [],
      applicableScenarios: []
    });
  });

  it("repairs a model-only parent reference when exactly one valid parent exists", async () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const payload = guidePayload(evidenceAlias(0), {
      temporary_id: "framework-root",
      card_type: "framework",
      title: "Evaluation framework",
      viewpoint: "Evaluation follows an ordered framework."
    });
    payload.source_structure = "framework";
    const child = {
      ...payload.knowledge_cards[0]!,
      temporary_id: "step-1",
      card_type: "step",
      parent_temporary_id: "model-mistyped-parent",
      sibling_order: null,
      title: "Define the target",
      viewpoint: "Define the evaluation target first."
    } as unknown as typeof payload.knowledge_cards[number];
    payload.knowledge_cards.push(child);
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response(payload));
    const result = await generator.generate(source, evidence);
    expect(result.knowledgeCards[1]).toMatchObject({
      parentTemporaryId: "framework-root",
      siblingOrder: 0
    });
  });

  it("classifies malformed JSON and schema errors separately", async () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const invalidJson = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => new Response(JSON.stringify({
      choices: [{ message: { content: "{\"knowledge_cards\":" }, finish_reason: "length" }]
    }), { status: 200 }));
    await expect(invalidJson.generate(source, evidence)).rejects.toMatchObject({
      code: "knowledge_generation_json_invalid"
    });

    const invalidSchema = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek", llmApiKey: "secret"
    }), async () => response({ knowledge_cards: [] }));
    await expect(invalidSchema.generate(source, evidence)).rejects.toMatchObject({
      code: "knowledge_generation_schema_invalid"
    });
  });
});
