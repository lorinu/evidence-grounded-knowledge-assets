import { createHash } from "node:crypto";
import type { EvidenceBlock, OcrBoundingBox, OcrRegion } from "./types.js";
import { normalizeText } from "../infrastructure/xiaohongshu-extractor.js";

export interface EvidenceBlockRules {
  maxNormalizedGap: number;
  maxHeightRatioDelta: number;
  maxIndentInTextHeights: number;
}

export const defaultEvidenceBlockRules: EvidenceBlockRules = {
  maxNormalizedGap: 0.9,
  maxHeightRatioDelta: 0.4,
  maxIndentInTextHeights: 1.5
};

function readingOrder(left: OcrRegion, right: OcrRegion): number {
  return left.imageOrder - right.imageOrder
    || left.boundingBox.y - right.boundingBox.y
    || left.boundingBox.x - right.boundingBox.x
    || left.regionOrder - right.regionOrder
    || left.id.localeCompare(right.id);
}

function isBoundary(previous: OcrRegion, next: OcrRegion, rules: EvidenceBlockRules): boolean {
  const leftText = normalizeText(previous.correctedText ?? previous.ocrText);
  const rightText = normalizeText(next.correctedText ?? next.ocrText);
  const height = Math.max(previous.boundingBox.height, next.boundingBox.height, 1);
  const gap = next.boundingBox.y - (previous.boundingBox.y + previous.boundingBox.height);
  const heightDelta = Math.abs(previous.boundingBox.height - next.boundingBox.height) / height;
  const indent = Math.abs(previous.boundingBox.x - next.boundingBox.x) / height;
  const terminal = /[。！？!?；;：:]$/u.test(leftText);
  const newStructure = /^(?:[-•·]|[（(]?\d+[）).、]|[一二三四五六七八九十]+[、.])/u.test(rightText);
  return gap / height > rules.maxNormalizedGap
    || heightDelta > rules.maxHeightRatioDelta
    || indent > rules.maxIndentInTextHeights
    || terminal
    || newStructure;
}

function combinedBox(regions: OcrRegion[]): OcrBoundingBox {
  const x = Math.min(...regions.map((item) => item.boundingBox.x));
  const y = Math.min(...regions.map((item) => item.boundingBox.y));
  const right = Math.max(...regions.map((item) => item.boundingBox.x + item.boundingBox.width));
  const bottom = Math.max(...regions.map((item) => item.boundingBox.y + item.boundingBox.height));
  return { x, y, width: right - x, height: bottom - y, rotation: 0, coordinateSpace: "normalized_1000" };
}

function joinText(parts: string[]): string {
  return parts.reduce((result, part) => {
    if (!result) return part;
    return /[\p{Script=Han}]$/u.test(result) || /^[\p{Script=Han}]/u.test(part)
      ? `${result}${part}`
      : `${result} ${part}`;
  }, "");
}

export function constructEvidenceBlocks(
  input: OcrRegion[],
  rules: EvidenceBlockRules = defaultEvidenceBlockRules
): EvidenceBlock[] {
  const regions = [...input].sort(readingOrder);
  for (const region of regions) {
    const box = region.boundingBox;
    if (![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) {
      throw new Error(`Invalid OCR geometry for region ${region.id}`);
    }
  }
  const groups: OcrRegion[][] = [];
  for (const region of regions) {
    const current = groups.at(-1);
    if (!current || current[0]!.imageId !== region.imageId || isBoundary(current.at(-1)!, region, rules)) {
      groups.push([region]);
    } else {
      current.push(region);
    }
  }
  return groups.map((group, order) => {
    const text = joinText(group.map((item) => normalizeText(item.correctedText ?? item.ocrText)));
    const key = `${group[0]!.imageHash}:${group.map((item) => item.id).join(",")}:${text}`;
    return {
      evidenceId: `eb_${createHash("sha256").update(key).digest("hex").slice(0, 16)}`,
      imageId: group[0]!.imageId,
      imageOrder: group[0]!.imageOrder,
      imageHash: group[0]!.imageHash,
      order,
      text,
      semanticReliability: "unknown",
      reliabilityReason: "Semantic reliability has not been assessed.",
      assessmentProvider: "unassessed",
      assessmentModel: "unassessed",
      assessmentPromptVersion: "unassessed",
      assessedAt: "",
      boundingBox: combinedBox(group),
      regions: group.map((item) => ({
        regionId: item.id,
        regionOrder: item.regionOrder,
        text: item.correctedText ?? item.ocrText,
        boundingBox: item.boundingBox
      }))
    };
  });
}
