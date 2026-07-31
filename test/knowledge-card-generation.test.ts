import { describe, expect, it } from "vitest";
import {
  buildGroundedCardPrompt,
  generatedKnowledgeCardsSchema
} from "../src/domain/knowledge-card-generation.js";
import type { EvidenceSpan } from "../src/domain/types.js";
import { sourceFixture } from "./helpers.js";

describe("versioned knowledge aggregation contract", () => {
  const evidence: EvidenceSpan[] = [{
    id: "eb-1", evidenceType: "image", locator: "image-0001:block-0001",
    quote: "结论需要与例子一起保留。", startOffset: 0, endOffset: 13,
    imageId: "image-1", imageOrder: 0, imageHash: "a".repeat(64),
    boundingBox: { x: 10, y: 20, width: 300, height: 80, rotation: 0, coordinateSpace: "normalized_1000" },
    confidence: null, confidenceSource: "unavailable", humanVerified: false,
    ocrProvider: "fake", ocrModel: "fake", ocrModelVersion: "v1",
    regionIds: ["region-1", "region-2"]
  }];

  it("prompts for topic aggregation, complete viewpoints and fixed evidence IDs", () => {
    const prompt = buildGroundedCardPrompt(sourceFixture(), evidence);
    expect(prompt).toContain("knowledge_cards");
    expect(prompt).toContain("Do not generate one card per sentence");
    expect(prompt).toContain("example must stay with the conclusion");
    expect(prompt).toContain("Semantic reliability");
    expect(prompt).toContain("SOURCE_BODY_TEXT");
    expect(prompt).toContain("E0001");
    expect(prompt).not.toContain('"evidenceId":"eb-1"');
  });

  it("rejects cards without evidence IDs", () => {
    expect(generatedKnowledgeCardsSchema.safeParse({
      evidence_assessments: [{
        evidence_id: "eb-1",
        semantic_reliability: "high",
        reliability_reason: "Coherent with context."
      }],
      knowledge_cards: [{
        title: "Card", viewpoint: "Complete viewpoint", evidence_ids: [],
        category: "AI", tags: [], applicable_scenarios: []
      }]
    }).success).toBe(false);
  });

  it("rejects unsupported semantic reliability values", () => {
    expect(generatedKnowledgeCardsSchema.safeParse({
      evidence_assessments: [{
        evidence_id: "eb-1",
        semantic_reliability: "0.92",
        reliability_reason: "Not a calibrated score."
      }],
      knowledge_cards: [{
        title: "Card", viewpoint: "Complete viewpoint", evidence_ids: ["eb-1"],
        category: "AI", tags: [], applicable_scenarios: []
      }]
    }).success).toBe(false);
  });
});
