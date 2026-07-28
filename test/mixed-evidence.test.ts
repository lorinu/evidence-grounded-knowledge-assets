import { describe, expect, it } from "vitest";
import type { OcrRegion } from "../src/domain/types.js";
import { deduplicateAndOrderKnowledgeInput } from "../src/domain/mixed-evidence.js";

function region(overrides: Partial<OcrRegion> & Pick<OcrRegion, "id" | "ocrText">): OcrRegion {
  return {
    imageId: "image-1",
    imageOrder: 0,
    imageHash: "a".repeat(64),
    regionOrder: 0,
    boundingBox: {
      x: 100,
      y: 100,
      width: 800,
      height: 50,
      rotation: 0,
      coordinateSpace: "normalized_1000"
    },
    confidence: null,
    confidenceSource: "unavailable",
    humanVerified: false,
    ocrProvider: "fake",
    ocrModel: "fake-ocr",
    ocrModelVersion: "fake-ocr-v1",
    ...overrides
  };
}

describe("mixed evidence ordering", () => {
  it("deduplicates normalized body/OCR text and preserves every locator", () => {
    const output = deduplicateAndOrderKnowledgeInput(
      [{ locator: "block-0001", order: 0, text: "AI 产品判断能力" }],
      [
        region({ id: "ocr-2", ocrText: "AI产品判断能力", imageId: "image-2", imageOrder: 1 }),
        region({ id: "ocr-1", ocrText: "AI 产品判断能力", imageOrder: 0 })
      ]
    );
    expect(output).toHaveLength(1);
    expect(output[0]?.provenance).toHaveLength(3);
    expect(output[0]?.provenance.map((item) => item.evidenceType)).toEqual([
      "text",
      "image",
      "image"
    ]);
  });

  it("orders image regions by image order and geometric reading order", () => {
    const output = deduplicateAndOrderKnowledgeInput([], [
      region({ id: "later-image", ocrText: "第三段内容", imageOrder: 1 }),
      region({
        id: "lower-region",
        ocrText: "第二段内容",
        boundingBox: {
          x: 100,
          y: 300,
          width: 800,
          height: 50,
          rotation: 0,
          coordinateSpace: "normalized_1000"
        }
      }),
      region({ id: "upper-region", ocrText: "第一段内容" })
    ]);
    expect(output.map((item) => item.text)).toEqual(["第一段内容", "第二段内容", "第三段内容"]);
  });
});
