import { z } from "zod";
import type { EvidenceSpan, ExtractedContent } from "./types.js";

export const KNOWLEDGE_CARD_PROMPT_VERSION = "integrated-evidence-review-v2";
export const KNOWLEDGE_CARD_SCHEMA_VERSION = "knowledge-cards-v4";

export const generatedKnowledgeCardsSchema = z.object({
  evidence_assessments: z.array(z.object({
    evidence_id: z.string().trim().min(1),
    semantic_reliability: z.enum(["high", "medium", "low", "unknown"]),
    reliability_reason: z.string().trim().min(1).max(500)
  }).strict()).max(200),
  knowledge_cards: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    viewpoint: z.string().trim().min(1).max(800),
    evidence_ids: z.array(z.string().trim().min(1)).min(1),
    category: z.string().trim().min(1).max(80),
    tags: z.array(z.string().trim().min(1).max(40)).max(12),
    applicable_scenarios: z.array(z.string().trim().min(1).max(300)).max(8)
  }).strict()).min(1).max(24)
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
    "Assess every image-derived Evidence Block and create a content-determined set of personal knowledge cards.",
    "Semantic reliability means paragraph coherence, completeness, and consistency with the post body and neighboring blocks.",
    "It is not OCR character accuracy and must never be presented as provider confidence.",
    "For every image-derived Evidence Block return high, medium, low, or unknown plus a concise reason.",
    "Identify topics and combine evidence blocks supporting the same complete viewpoint.",
    "Do not generate one card per sentence or per evidence block.",
    "A sentence that cannot independently express a viewpoint must stay as context.",
    "An example must stay with the conclusion it explains and must not become its own card.",
    "Every card must cite at least one exact evidence_id from EVIDENCE_CATALOG.",
    "Body text and image OCR text are both textual evidence. Never infer objects, charts,",
    "layout meaning, emotion, identity, or any other non-text visual information.",
    "Do not invent facts. Put useful extrapolations only in applicableScenarios.",
    "Return JSON only with the top-level fields evidence_assessments and knowledge_cards.",
    "Use exactly this JSON shape and these field names:",
    '{"evidence_assessments":[{"evidence_id":"exact image Evidence Block id",',
    '"semantic_reliability":"high|medium|low|unknown","reliability_reason":"string"}],',
    '"knowledge_cards":[{"title":"string","viewpoint":"complete viewpoint",',
    '"evidence_ids":["exact evidenceId"],"category":"string","tags":["string"],',
    '"applicable_scenarios":["explicitly non-grounded suggestion"]}]}',
    `SOURCE_TITLE: ${content.title}`,
    `SOURCE_URL: ${content.canonicalUrl}`,
    `SOURCE_BODY_TEXT: ${content.bodyText ?? content.rawText}`,
    `EVIDENCE_CATALOG: ${JSON.stringify(evidenceCatalog)}`
  ].join("\n");
}
