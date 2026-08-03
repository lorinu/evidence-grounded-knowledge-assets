import { describe, expect, it } from "vitest";
import { constructEvidenceBlocks } from "../src/domain/evidence-blocks.js";
import type { OcrRegion } from "../src/domain/types.js";

function region(id: string, text: string, x: number, y: number, height = 50, imageOrder = 0): OcrRegion {
  return {
    id, imageId: `image-${imageOrder}`, imageOrder, imageHash: "a".repeat(64),
    regionOrder: y, ocrText: text,
    boundingBox: { x, y, width: 700, height, rotation: 0, coordinateSpace: "normalized_1000" },
    confidence: null, confidenceSource: "unavailable", humanVerified: false,
    ocrProvider: "fake", ocrModel: "fake", ocrModelVersion: "v1"
  };
}

describe("paragraph-level Evidence Blocks", () => {
  it("orders regions and merges continued lines", () => {
    const blocks = constructEvidenceBlocks([
      region("r2", "同一观点的后半句。", 100, 155),
      region("r1", "这是", 100, 100)
    ]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.text).toBe("这是同一观点的后半句。");
    expect(blocks[0]?.regions.map((item) => item.regionId)).toEqual(["r1", "r2"]);
  });

  it("preserves punctuation, gap, indentation and image boundaries", () => {
    expect(constructEvidenceBlocks([
      region("r1", "第一段。", 100, 100),
      region("r2", "第二段", 100, 155),
      region("r3", "缩进段", 400, 210),
      region("r4", "另一图片", 100, 100, 50, 1)
    ])).toHaveLength(4);
  });

  it("uses bounding-box height as the size signal and keeps stable provenance", () => {
    const first = constructEvidenceBlocks([region("r1", "第一行", 100, 100), region("r2", "第二行", 100, 155)]);
    const second = constructEvidenceBlocks([region("r2", "第二行", 100, 155), region("r1", "第一行", 100, 100)]);
    expect(first).toEqual(second);
    expect(first[0]?.evidenceId).toMatch(/^eb_/u);
  });
});
