import { describe, expect, it } from "vitest";
import type { EvidenceBlock } from "../src/domain/types.js";
import { deduplicateAndOrderKnowledgeInput } from "../src/domain/mixed-evidence.js";

function block(id: string, text: string, imageOrder = 0, order = 0): EvidenceBlock {
  return {
    evidenceId: id, imageId: `image-${imageOrder}`, imageOrder,
    imageHash: "a".repeat(64), order, text,
    semanticReliability: "unknown",
    reliabilityReason: "not assessed",
    assessmentProvider: "unassessed",
    assessmentModel: "unassessed",
    assessmentPromptVersion: "unassessed",
    assessedAt: "",
    boundingBox: { x: 100, y: 100 + order * 100, width: 800, height: 50, rotation: 0, coordinateSpace: "normalized_1000" },
    regions: [{ regionId: `${id}-region`, regionOrder: order, text, boundingBox: {
      x: 100, y: 100 + order * 100, width: 800, height: 50, rotation: 0, coordinateSpace: "normalized_1000"
    } }]
  };
}

describe("mixed evidence ordering", () => {
  it("deduplicates body and Evidence Block text while preserving provenance", () => {
    const output = deduplicateAndOrderKnowledgeInput(
      [{ locator: "body-1", order: 0, text: "Same knowledge" }],
      [block("eb-1", "Same knowledge")]
    );
    expect(output).toHaveLength(1);
    expect(output[0]?.provenance.map((item) => item.evidenceType)).toEqual(["text", "image"]);
  });

  it("orders blocks by image and block order", () => {
    const output = deduplicateAndOrderKnowledgeInput([], [
      block("later-image", "third", 1, 0),
      block("second", "second", 0, 1),
      block("first", "first", 0, 0)
    ]);
    expect(output.map((item) => item.text)).toEqual(["first", "second", "third"]);
  });
});
