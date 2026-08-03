import { z } from "zod";
import type { EvidenceSpan, ExtractedContent } from "./types.js";

export const KNOWLEDGE_CARD_PROMPT_VERSION = "task-oriented-cards-v2";
export const KNOWLEDGE_CARD_SCHEMA_VERSION = "knowledge-cards-v5";

export const generatedKnowledgeCardsSchema = z.object({
  source_structure: z.enum(["framework", "guide", "question_collection", "qa_collection"]),
  classification_evidence_ids: z.array(z.string().trim().min(1)).min(1),
  evidence_assessments: z.array(z.object({
    evidence_id: z.string().trim().min(1),
    semantic_reliability: z.enum(["high", "medium", "low", "unknown"]),
    reliability_reason: z.string().trim().min(1).max(500)
  }).strict()).max(200),
  knowledge_cards: z.array(z.object({
    temporary_id: z.string().trim().min(1).max(80),
    card_type: z.enum(["framework", "step", "guide", "collection", "question", "qa"]),
    parent_temporary_id: z.string().trim().min(1).max(80).nullable().optional().default(null),
    sibling_order: z.number().int().nonnegative().nullable().optional().default(null),
    title: z.string().trim().min(1).max(120),
    viewpoint: z.string().trim().min(1).max(800),
    evidence_ids: z.array(z.string().trim().min(1)).min(1),
    structured_sections: z.array(z.object({
      heading: z.string().trim().min(1).max(120),
      content: z.string().trim().min(1).max(1200),
      evidence_ids: z.array(z.string().trim().min(1)).min(1)
    }).strict()).max(24).optional().default([]),
    question: z.string().trim().min(1).max(500).nullable().optional().default(null),
    answer: z.string().trim().min(1).max(3000).nullable().optional().default(null),
    answer_status: z.enum(["not_provided", "source_provided"]).nullable().optional().default(null),
    question_evidence_ids: z.array(z.string().trim().min(1)).optional().default([]),
    answer_evidence_ids: z.array(z.string().trim().min(1)).optional().default([]),
    category: z.string().trim().min(1).max(80),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
    applicable_scenarios: z.array(z.string().trim().min(1).max(300)).max(8).optional().default([])
  }).strict()).min(1).max(100)
}).strict();

export function evidenceAlias(index: number): string {
  return `E${String(index + 1).padStart(4, "0")}`;
}

export function buildEvidenceAliasMaps(evidence: EvidenceSpan[]): {
  aliasById: Map<string, string>;
  idByAlias: Map<string, string>;
} {
  const aliasById = new Map<string, string>();
  const idByAlias = new Map<string, string>();
  evidence.forEach((item, index) => {
    if (aliasById.has(item.id)) {
      throw new Error(`Duplicate internal evidence ID: ${item.id}`);
    }
    const alias = evidenceAlias(index);
    aliasById.set(item.id, alias);
    idByAlias.set(alias, item.id);
  });
  return { aliasById, idByAlias };
}

export function buildGroundedCardPrompt(
  content: ExtractedContent,
  evidence: EvidenceSpan[]
): string {
  const { aliasById } = buildEvidenceAliasMaps(evidence);
  const evidenceCatalog = evidence.map((item) => ({
    evidenceId: aliasById.get(item.id)!,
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
    "Classify the source structure and create task-oriented, evidence-grounded knowledge cards.",
    "Semantic reliability means paragraph coherence, completeness, and consistency with the post body and neighboring blocks.",
    "It is not OCR character accuracy and must never be presented as provider confidence.",
    "For every image-derived Evidence Block return high, medium, low, or unknown plus a concise reason.",
    "Choose source_structure: framework, guide, question_collection, or qa_collection.",
    "Use card types framework, step, guide, collection, question, and qa.",
    "For source_structure framework, emit exactly one framework root and give every step child that root temporary_id.",
    "For source_structure question_collection, emit exactly one collection root and give every question child that root temporary_id.",
    "For source_structure qa_collection, emit exactly one collection root and give every qa child that root temporary_id.",
    "For source_structure guide, emit standalone guide cards only; parent_temporary_id and sibling_order must be null.",
    "Children use unique zero-based sibling_order in source order. Roots always use sibling_order null.",
    "Do not generate one card per sentence, paragraph, image, or evidence block.",
    "A sentence that cannot independently express a viewpoint must stay as context.",
    "An example must stay with the conclusion it explains and must not become its own card.",
    "Evidence IDs are short aliases such as E0001. Copy only exact aliases from EVIDENCE_CATALOG.",
    "Every card must cite at least one exact evidence_id alias from EVIDENCE_CATALOG.",
    "Never invent, expand, abbreviate, or rewrite an evidence ID alias.",
    "Question cards require answer_status not_provided and must not contain an answer.",
    "Q&A cards require answer_status source_provided plus separate non-empty question_evidence_ids and answer_evidence_ids.",
    "Hierarchy is at most one parent level. Children require unique zero-based sibling_order.",
    "Body text and image OCR text are both textual evidence. Never infer objects, charts,",
    "layout meaning, emotion, identity, or any other non-text visual information.",
    "Do not invent facts. Put useful extrapolations only in applicableScenarios.",
    "Return JSON only with source_structure, classification_evidence_ids, evidence_assessments, and knowledge_cards.",
    "Use exactly this JSON shape and these field names:",
    '{"source_structure":"framework|guide|question_collection|qa_collection",',
    '"classification_evidence_ids":["exact evidenceId"],',
    '"evidence_assessments":[{"evidence_id":"exact image Evidence Block id",',
    '"semantic_reliability":"high|medium|low|unknown","reliability_reason":"string"}],',
    '"knowledge_cards":[{"temporary_id":"card-1","card_type":"guide","parent_temporary_id":null,',
    '"sibling_order":null,"title":"string","viewpoint":"complete viewpoint",',
    '"evidence_ids":["exact evidenceId"],"category":"string","tags":["string"],',
    '"structured_sections":[],"question":null,"answer":null,"answer_status":null,',
    '"question_evidence_ids":[],"answer_evidence_ids":[],',
    '"applicable_scenarios":["explicitly non-grounded suggestion"]}]}',
    `SOURCE_TITLE: ${content.title}`,
    `SOURCE_URL: ${content.canonicalUrl}`,
    `SOURCE_BODY_TEXT: ${content.bodyText ?? content.rawText}`,
    `EVIDENCE_CATALOG: ${JSON.stringify(evidenceCatalog)}`
  ].join("\n");
}
