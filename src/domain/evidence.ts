import { createHash, randomUUID } from "node:crypto";
import type {
  EvidenceSpan,
  EvidenceBlock,
  ExtractedContent,
  GroundedKnowledgePoint,
  OcrRegion,
  ReviewKnowledgePoint
} from "./types.js";
import { normalizeText } from "../infrastructure/xiaohongshu-extractor.js";

function stableId(prefix: string, value: string): string {
  return `${prefix}_${createHash("sha256").update(value).digest("hex").slice(0, 16)}`;
}

function isValidBoundingBox(box: EvidenceSpan["boundingBox"]): boolean {
  return !!box
    && box.coordinateSpace === "normalized_1000"
    && [box.x, box.y, box.width, box.height, box.rotation].every(Number.isFinite)
    && box.x >= 0
    && box.y >= 0
    && box.width > 0
    && box.height > 0
    && box.x + box.width <= 1000
    && box.y + box.height <= 1000;
}

export function segmentEvidence(content: ExtractedContent): EvidenceSpan[] {
  const evidence: EvidenceSpan[] = [];
  let searchOffset = 0;
  for (const block of content.blocks) {
    const chunks = block.text
      .split(/(?<=[。！？.!?])\s*|\n+/u)
      .map((value) => value.trim())
      .filter((value) => value.length >= 8);
    const effectiveChunks = chunks.length > 0 ? chunks : [block.text];
    for (const chunk of effectiveChunks) {
      const startOffset = content.rawText.indexOf(chunk, searchOffset);
      const safeStart = startOffset >= 0 ? startOffset : content.rawText.indexOf(chunk);
      if (safeStart < 0) continue;
      const id = stableId("ev", `${content.contentFingerprint}:${block.locator}:${safeStart}:${chunk}`);
      evidence.push({
        id,
        evidenceType: "text",
        locator: block.locator,
        quote: chunk,
        startOffset: safeStart,
        endOffset: safeStart + chunk.length
      });
      searchOffset = safeStart + chunk.length;
    }
  }
  return evidence;
}

export function isEvidenceVerifiable(content: ExtractedContent, evidence: EvidenceSpan): boolean {
  if (evidence.evidenceType === "image") {
    if (evidence.regionIds?.length) {
      const block = content.evidenceBlocks?.find((candidate) => candidate.evidenceId === evidence.id);
      const image = content.images?.find((candidate) => candidate.id === block?.imageId);
      if (
        !block
        || !image
        || image.imageOrder !== block.imageOrder
        || image.imageHash !== block.imageHash
        || evidence.imageId !== block.imageId
        || evidence.imageOrder !== block.imageOrder
        || evidence.imageHash !== block.imageHash
        || !isValidBoundingBox(block.boundingBox)
        || !isValidBoundingBox(evidence.boundingBox)
        || JSON.stringify(evidence.boundingBox) !== JSON.stringify(block.boundingBox)
        || normalizeText(block.reviewedText ?? block.text) !== normalizeText(evidence.quote)
      ) return false;
      return evidence.regionIds.every((regionId) => {
        const region = content.ocrRegions?.find((candidate) => candidate.id === regionId);
        return !!region && region.imageId === block.imageId && region.imageHash === block.imageHash;
      });
    }
    const region = content.ocrRegions?.find((candidate) => candidate.id === evidence.id);
    const image = content.images?.find((candidate) => candidate.id === evidence.imageId);
    if (
      !region
      || !image
      || evidence.imageId !== region.imageId
      || evidence.imageOrder !== region.imageOrder
      || evidence.imageHash !== region.imageHash
      || image.imageOrder !== region.imageOrder
      || image.imageHash !== region.imageHash
      || !isValidBoundingBox(evidence.boundingBox)
      || !isValidBoundingBox(region.boundingBox)
      || normalizeText(evidence.quote) !== normalizeText(region.correctedText ?? region.ocrText)
      || JSON.stringify(evidence.boundingBox) !== JSON.stringify(region.boundingBox)
      || evidence.confidence !== region.confidence
      || evidence.confidenceSource !== region.confidenceSource
      || evidence.humanVerified !== region.humanVerified
      || evidence.ocrProvider !== region.ocrProvider
      || evidence.ocrModel !== region.ocrModel
      || evidence.ocrModelVersion !== region.ocrModelVersion
    ) {
      return false;
    }
    return region.confidence === null
      ? region.confidenceSource === "unavailable"
      : Number.isFinite(region.confidence)
        && region.confidence >= 0
        && region.confidence <= 1
        && ["provider", "derived"].includes(region.confidenceSource);
  }
  if (evidence.startOffset < 0 || evidence.endOffset <= evidence.startOffset) return false;
  const sourceSlice = content.rawText.slice(evidence.startOffset, evidence.endOffset);
  return normalizeText(sourceSlice) === normalizeText(evidence.quote) &&
    normalizeText(content.rawText).includes(normalizeText(evidence.quote));
}

export function evidenceBlocksToEvidence(
  blocks: EvidenceBlock[],
  regions: OcrRegion[]
): EvidenceSpan[] {
  const regionMap = new Map(regions.map((region) => [region.id, region]));
  return blocks.map((block) => {
    const contributing = block.regions.map((item) => regionMap.get(item.regionId)).filter(Boolean) as OcrRegion[];
    const effectiveText = block.reviewedText ?? block.text;
    return {
      id: block.evidenceId,
      evidenceType: "image",
      locator: `image-${String(block.imageOrder + 1).padStart(4, "0")}:block-${String(block.order + 1).padStart(4, "0")}`,
      quote: effectiveText,
      originalQuote: block.text,
      ...(block.reviewedText ? { reviewedText: block.reviewedText } : {}),
      ...(block.reviewedBy ? { reviewedBy: block.reviewedBy } : {}),
      ...(block.reviewedAt ? { reviewedAt: block.reviewedAt } : {}),
      startOffset: 0,
      endOffset: effectiveText.length,
      imageId: block.imageId,
      imageOrder: block.imageOrder,
      imageHash: block.imageHash,
      boundingBox: block.boundingBox,
      confidence: null,
      confidenceSource: "unavailable",
      humanVerified: contributing.length > 0 && contributing.every((item) => item.humanVerified),
      ocrProvider: contributing[0]?.ocrProvider ?? "unknown",
      ocrModel: contributing[0]?.ocrModel ?? "unknown",
      ocrModelVersion: contributing[0]?.ocrModelVersion ?? "unknown",
      regionIds: block.regions.map((item) => item.regionId),
      semanticReliability: block.semanticReliability,
      reliabilityReason: block.reliabilityReason,
      assessmentProvider: block.assessmentProvider,
      assessmentModel: block.assessmentModel,
      assessmentPromptVersion: block.assessmentPromptVersion,
      assessedAt: block.assessedAt
    };
  });
}

export function imageRegionsToEvidence(regions: OcrRegion[]): EvidenceSpan[] {
  return regions.map((region) => ({
    id: region.id,
    evidenceType: "image",
    locator: `image-${String(region.imageOrder + 1).padStart(4, "0")}:region-${String(region.regionOrder + 1).padStart(4, "0")}`,
    quote: region.correctedText ?? region.ocrText,
    startOffset: 0,
    endOffset: (region.correctedText ?? region.ocrText).length,
    imageId: region.imageId,
    imageOrder: region.imageOrder,
    imageHash: region.imageHash,
    boundingBox: region.boundingBox,
    confidence: region.confidence,
    confidenceSource: region.confidenceSource,
    humanVerified: region.humanVerified,
    ocrProvider: region.ocrProvider,
    ocrModel: region.ocrModel,
    ocrModelVersion: region.ocrModelVersion
  }));
}

export function groundGeneratedPoints(
  points: Array<{ statement: string; evidenceIds: string[] }>,
  content: ExtractedContent,
  evidence: EvidenceSpan[]
): { grounded: GroundedKnowledgePoint[]; unsupported: string[] } {
  const evidenceMap = new Map(evidence.map((span) => [span.id, span]));
  const grounded: GroundedKnowledgePoint[] = [];
  const unsupported: string[] = [];
  for (const point of points) {
    const validIds = [...new Set(point.evidenceIds)].filter((id) => {
      const span = evidenceMap.get(id);
      return span ? isEvidenceVerifiable(content, span) : false;
    });
    if (!point.statement.trim() || validIds.length === 0) {
      if (point.statement.trim()) unsupported.push(point.statement.trim());
      continue;
    }
    grounded.push({
      id: randomUUID(),
      statement: point.statement.trim(),
      evidenceIds: validIds,
      groundingStatus: "valid"
    });
  }
  return { grounded, unsupported };
}

export function validateReviewedPoints(
  points: ReviewKnowledgePoint[],
  content: ExtractedContent,
  evidence: EvidenceSpan[]
): GroundedKnowledgePoint[] {
  const { grounded, unsupported } = groundGeneratedPoints(points, content, evidence);
  if (unsupported.length > 0 || grounded.length !== points.length || grounded.length === 0) {
    throw new Error("每个确认后的核心知识点都必须绑定至少一个可验证的原文证据。");
  }
  return grounded;
}
