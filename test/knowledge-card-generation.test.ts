import { describe, expect, it } from "vitest";
import {
  buildGroundedCardPrompt,
  generatedCardDraftSchema
} from "../src/domain/knowledge-card-generation.js";
import type { EvidenceSpan } from "../src/domain/types.js";
import { sourceFixture } from "./helpers.js";

describe("versioned grounded card generation contract", () => {
  it("provides typed evidence and prohibits non-text visual inference", () => {
    const evidence: EvidenceSpan[] = [{
      id: "region-1",
      evidenceType: "image",
      locator: "image-0001:region-0001",
      quote: "Use human-reviewed bad cases.",
      startOffset: 0,
      endOffset: 29,
      imageId: "image-1",
      imageOrder: 0,
      imageHash: "a".repeat(64),
      boundingBox: {
        x: 10,
        y: 20,
        width: 300,
        height: 40,
        rotation: 0,
        coordinateSpace: "normalized_1000"
      },
      confidence: null,
      confidenceSource: "unavailable",
      humanVerified: false,
      ocrProvider: "alibaba-cloud-model-studio",
      ocrModel: "qwen-vl-ocr-2025-11-20",
      ocrModelVersion: "qwen-vl-ocr-2025-11-20"
    }];
    const prompt = buildGroundedCardPrompt(sourceFixture(), evidence);
    expect(prompt).toContain('"evidenceType":"image"');
    expect(prompt).toContain('"evidenceId":"region-1"');
    expect(prompt).toContain("Never infer objects, charts");
  });

  it("rejects a core point without an evidence identifier", () => {
    const result = generatedCardDraftSchema.safeParse({
      title: "Grounded card",
      oneSentenceSummary: "A summary.",
      knowledgePoints: [{ statement: "Unsupported", evidenceIds: [] }],
      category: "AI",
      tags: [],
      applicableScenarios: []
    });
    expect(result.success).toBe(false);
  });
});
