import type { OcrRegion, SourceBlock } from "./types.js";
import { normalizeText } from "../infrastructure/xiaohongshu-extractor.js";

export type SegmentProvenance =
  | { evidenceType: "text"; locator: string; blockOrder: number }
  | {
    evidenceType: "image";
    regionId: string;
    imageId: string;
    imageOrder: number;
    imageHash: string;
    regionOrder: number;
  };

export interface OrderedKnowledgeInputSegment {
  id: string;
  text: string;
  order: number;
  provenance: SegmentProvenance[];
}

function canonicalText(value: string): string {
  return normalizeText(value).toLocaleLowerCase("zh-CN").replace(/\s+/gu, "");
}

function regionReadingOrder(left: OcrRegion, right: OcrRegion): number {
  return left.imageOrder - right.imageOrder
    || left.boundingBox.y - right.boundingBox.y
    || left.boundingBox.x - right.boundingBox.x
    || left.regionOrder - right.regionOrder
    || left.id.localeCompare(right.id);
}

export function deduplicateAndOrderKnowledgeInput(
  blocks: SourceBlock[],
  regions: OcrRegion[]
): OrderedKnowledgeInputSegment[] {
  const inputs: Array<{
    id: string;
    text: string;
    provenance: SegmentProvenance;
  }> = [
    ...[...blocks].sort((left, right) => left.order - right.order || left.locator.localeCompare(right.locator))
      .map((block) => ({
        id: `text:${block.locator}`,
        text: normalizeText(block.text),
        provenance: {
          evidenceType: "text" as const,
          locator: block.locator,
          blockOrder: block.order
        }
      })),
    ...[...regions].sort(regionReadingOrder).map((region) => ({
      id: `image:${region.id}`,
      text: normalizeText(region.correctedText ?? region.ocrText),
      provenance: {
        evidenceType: "image" as const,
        regionId: region.id,
        imageId: region.imageId,
        imageOrder: region.imageOrder,
        imageHash: region.imageHash,
        regionOrder: region.regionOrder
      }
    }))
  ].filter((item) => item.text.length > 0);

  const byCanonicalText = new Map<string, OrderedKnowledgeInputSegment>();
  const ordered: OrderedKnowledgeInputSegment[] = [];
  for (const input of inputs) {
    const canonical = canonicalText(input.text);
    if (!canonical) continue;
    const existing = byCanonicalText.get(canonical);
    if (existing) {
      existing.provenance.push(input.provenance);
      continue;
    }
    const segment: OrderedKnowledgeInputSegment = {
      id: input.id,
      text: input.text,
      order: ordered.length,
      provenance: [input.provenance]
    };
    byCanonicalText.set(canonical, segment);
    ordered.push(segment);
  }
  return ordered;
}
