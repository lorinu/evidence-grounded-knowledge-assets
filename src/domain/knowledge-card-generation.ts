import { z } from "zod";
import type { EvidenceSpan, ExtractedContent } from "./types.js";

export const KNOWLEDGE_CARD_PROMPT_VERSION = "grounded-mixed-evidence-card-v2";
export const KNOWLEDGE_CARD_SCHEMA_VERSION = "knowledge-card-v2";

export const generatedCardDraftSchema = z.object({
  title: z.string().trim().min(1).max(120),
  oneSentenceSummary: z.string().trim().min(1).max(300),
  knowledgePoints: z.array(z.object({
    statement: z.string().trim().min(1).max(500),
    evidenceIds: z.array(z.string().trim().min(1)).min(1)
  }).strict()).min(1).max(12),
  category: z.string().trim().min(1).max(80),
  tags: z.array(z.string().trim().min(1).max(40)).max(12),
  applicableScenarios: z.array(z.string().trim().min(1).max(300)).max(8)
}).strict();

export function buildGroundedCardPrompt(
  content: ExtractedContent,
  evidence: EvidenceSpan[]
): string {
  const evidenceCatalog = evidence.map((item) => ({
    evidenceId: item.id,
    evidenceType: item.evidenceType,
    locator: item.locator,
    quote: item.quote,
    ...(item.evidenceType === "image" ? {
      imageId: item.imageId,
      imageOrder: item.imageOrder,
      imageHash: item.imageHash,
      boundingBox: item.boundingBox
    } : {})
  }));
  return [
    "Create one personal knowledge-card draft using only the supplied textual evidence.",
    "Every knowledge point must cite at least one exact evidenceId from EVIDENCE_CATALOG.",
    "Body text and image OCR text are both textual evidence. Never infer objects, charts,",
    "layout meaning, emotion, identity, or any other non-text visual information.",
    "Do not invent facts. Put useful extrapolations only in applicableScenarios.",
    "Return JSON only. The top-level object must contain title, oneSentenceSummary,",
    "knowledgePoints, category, tags, and applicableScenarios. Do not wrap it in",
    "knowledgeCard, result, data, or any other envelope.",
    "Use exactly this JSON shape and these field names:",
    '{"title":"string","oneSentenceSummary":"string","knowledgePoints":[',
    '{"statement":"string","evidenceIds":["exact evidenceId"]}],',
    '"category":"string","tags":["string"],"applicableScenarios":["string"]}',
    `SOURCE_TITLE: ${content.title}`,
    `SOURCE_URL: ${content.canonicalUrl}`,
    `EVIDENCE_CATALOG: ${JSON.stringify(evidenceCatalog)}`
  ].join("\n");
}
