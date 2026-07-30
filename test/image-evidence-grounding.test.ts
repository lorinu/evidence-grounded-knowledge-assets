import { describe, expect, it } from "vitest";
import {
  evidenceBlocksToEvidence,
  imageRegionsToEvidence,
  isEvidenceVerifiable,
  validateReviewedPoints
} from "../src/domain/evidence.js";
import { constructEvidenceBlocks } from "../src/domain/evidence-blocks.js";
import type { ExtractedContent, OcrRegion, SourceImage } from "../src/domain/types.js";

const image: SourceImage = {
  id: "image-1",
  imageOrder: 0,
  imageHash: "b".repeat(64),
  contentType: "image/webp",
  byteLength: 123,
  storagePath: "D:\\fixture\\image.webp",
  acquiredAt: "2026-07-28T00:00:00.000Z"
};

function region(humanVerified = false): OcrRegion {
  return {
    id: "region-1",
    imageId: image.id,
    imageOrder: image.imageOrder,
    imageHash: image.imageHash,
    regionOrder: 0,
    ocrText: "Every knowledge point must cite evidence.",
    boundingBox: {
      x: 100,
      y: 200,
      width: 600,
      height: 80,
      rotation: 0,
      coordinateSpace: "normalized_1000"
    },
    confidence: null,
    confidenceSource: "unavailable",
    humanVerified,
    ocrProvider: "alibaba-cloud-model-studio",
    ocrModel: "qwen-vl-ocr-2025-11-20",
    ocrModelVersion: "qwen-vl-ocr-2025-11-20"
  };
}

function content(ocrRegion: OcrRegion): ExtractedContent {
  return {
    sourceUrl: "https://www.xiaohongshu.com/explore/fixture",
    canonicalUrl: "https://www.xiaohongshu.com/explore/fixture",
    title: "Image-only fixture",
    blocks: [],
    rawText: "",
    contentFingerprint: "fixture",
    extractedAt: "2026-07-28T00:00:00.000Z",
    images: [image],
    ocrRegions: [ocrRegion]
  };
}

describe("image evidence integrity", () => {
  it("preserves unavailable confidence without fabricating a value", () => {
    const sourceRegion = region();
    const evidence = imageRegionsToEvidence([sourceRegion])[0]!;
    expect(evidence.confidence).toBeNull();
    expect(evidence.confidenceSource).toBe("unavailable");
    expect(isEvidenceVerifiable(content(sourceRegion), evidence)).toBe(true);
  });

  it("rejects immutable hash, geometry and confidence provenance mismatches", () => {
    const sourceRegion = region();
    const evidence = imageRegionsToEvidence([sourceRegion])[0]!;
    expect(isEvidenceVerifiable(content(sourceRegion), {
      ...evidence,
      imageHash: "c".repeat(64)
    })).toBe(false);
    expect(isEvidenceVerifiable(content(sourceRegion), {
      ...evidence,
      boundingBox: { ...sourceRegion.boundingBox, width: 1000 }
    })).toBe(false);
    expect(isEvidenceVerifiable(content(sourceRegion), {
      ...evidence,
      confidence: 0.95
    })).toBe(false);
  });

  it("allows card-level confirmation without changing historical region verification", () => {
    const unverified = region(false);
    const unverifiedEvidence = imageRegionsToEvidence([unverified]);
    expect(validateReviewedPoints([{
      statement: "Knowledge points need evidence.",
      evidenceIds: [unverified.id]
    }], content(unverified), unverifiedEvidence)).toHaveLength(1);
    expect(unverified.humanVerified).toBe(false);
  });

  it("keeps Evidence Block image integrity as a hard confirmation boundary", () => {
    const sourceRegion = region(false);
    const blocks = constructEvidenceBlocks([sourceRegion]);
    const source = { ...content(sourceRegion), evidenceBlocks: blocks };
    const evidence = evidenceBlocksToEvidence(blocks, [sourceRegion]);
    expect(validateReviewedPoints([{
      statement: "Knowledge points need integrated evidence.",
      evidenceIds: [blocks[0]!.evidenceId]
    }], source, evidence)).toHaveLength(1);
    expect(() => validateReviewedPoints([{
      statement: "Knowledge points need integrated evidence.",
      evidenceIds: [blocks[0]!.evidenceId]
    }], source, [{ ...evidence[0]!, imageHash: "c".repeat(64) }])).toThrow(/证据/u);
  });
});
