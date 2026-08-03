import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { KnowledgeGenerator } from "../domain/ports.js";
import {
  KNOWLEDGE_CARD_PROMPT_VERSION,
  buildEvidenceAliasMaps,
  buildGroundedCardPrompt,
  generatedKnowledgeCardsSchema
} from "../domain/knowledge-card-generation.js";
import type {
  EvidenceSpan,
  ExtractedContent,
  GeneratedKnowledgeCandidate,
  GeneratedKnowledgeCards
} from "../domain/types.js";
import { validateGeneratedKnowledgeSet } from "../domain/knowledge-structure.js";

const responseSchema = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string() }),
    finish_reason: z.string().nullable().optional()
  })).min(1),
  usage: z.object({
    prompt_tokens: z.number().int().nonnegative().optional(),
    completion_tokens: z.number().int().nonnegative().optional(),
    total_tokens: z.number().int().nonnegative().optional()
  }).passthrough().optional()
}).passthrough();

export type KnowledgeGenerationFailureCode =
  | "knowledge_generation_provider_error"
  | "knowledge_generation_response_invalid"
  | "knowledge_generation_json_invalid"
  | "knowledge_generation_schema_invalid"
  | "knowledge_generation_evidence_invalid"
  | "knowledge_generation_structure_invalid";

export class KnowledgeGenerationError extends Error {
  constructor(
    readonly code: KnowledgeGenerationFailureCode,
    message: string
  ) {
    super(message);
    this.name = "KnowledgeGenerationError";
  }
}

function zodIssueSummary(error: z.ZodError): string {
  return error.issues.slice(0, 6).map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "$";
    return `${path}: ${issue.message}`;
  }).join("; ").slice(0, 900);
}

function normalizeModelHierarchy(generated: GeneratedKnowledgeCards): GeneratedKnowledgeCards {
  const cards = generated.knowledgeCards.map((card) => ({ ...card }));
  const frameworks = cards.filter((card) => card.cardType === "framework");
  const collections = cards.filter((card) => card.cardType === "collection");
  const parentCandidates = (card: GeneratedKnowledgeCandidate) =>
    card.cardType === "step"
      ? frameworks
      : ["question", "qa"].includes(card.cardType ?? "")
        ? collections
        : [];

  for (const card of cards) {
    if (["framework", "collection", "guide"].includes(card.cardType ?? "")) {
      delete card.parentTemporaryId;
      delete card.siblingOrder;
      continue;
    }
    const candidates = parentCandidates(card);
    const current = candidates.find((candidate) => candidate.temporaryId === card.parentTemporaryId);
    const soleParentId = candidates.length === 1 ? candidates[0]!.temporaryId : undefined;
    if (!current && soleParentId) {
      card.parentTemporaryId = soleParentId;
    }
  }

  const childrenByParent = new Map<string, GeneratedKnowledgeCandidate[]>();
  for (const card of cards) {
    if (!card.parentTemporaryId) continue;
    const children = childrenByParent.get(card.parentTemporaryId) ?? [];
    children.push(card);
    childrenByParent.set(card.parentTemporaryId, children);
  }
  for (const children of childrenByParent.values()) {
    const orders = children.map((card) => card.siblingOrder);
    const valid = orders.every((order) => Number.isInteger(order) && order! >= 0)
      && new Set(orders).size === orders.length;
    if (!valid) {
      children.forEach((card, index) => {
        card.siblingOrder = index;
      });
    }
  }
  return { ...generated, knowledgeCards: cards };
}

function completionEndpoint(rawBaseUrl: string): URL {
  const base = new URL(rawBaseUrl);
  if (
    base.protocol !== "https:"
    || base.username
    || base.password
    || base.hostname !== "api.deepseek.com"
  ) {
    throw new Error("DEEPSEEK_API_BASE_URL must use the official HTTPS API host.");
  }
  const pathname = base.pathname.replace(/\/+$/u, "");
  base.pathname = `${pathname === "/" ? "" : pathname}/chat/completions`;
  return base;
}

export class DeepSeekKnowledgeGenerator implements KnowledgeGenerator {
  readonly provider = "deepseek";
  readonly model: string;
  private readonly endpoint: URL;

  constructor(
    private readonly config: AppConfig,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    if (!config.llmApiKey) {
      throw new Error("LLM_PROVIDER=deepseek requires DEEPSEEK_API_KEY.");
    }
    this.model = config.llmModel;
    this.endpoint = completionEndpoint(config.llmBaseUrl);
  }

  async generate(
    content: ExtractedContent,
    evidence: EvidenceSpan[]
  ): Promise<GeneratedKnowledgeCards> {
    const { idByAlias } = buildEvidenceAliasMaps(evidence);
    const response = await this.fetchImpl(this.endpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.config.llmApiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          {
            role: "system",
            content: "You produce evidence-grounded JSON and follow the supplied evidence boundary."
          },
          { role: "user", content: buildGroundedCardPrompt(content, evidence) }
        ],
        response_format: { type: "json_object" },
        thinking: { type: "disabled" },
        temperature: 0
      })
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = typeof payload === "object" && payload && "error" in payload
        ? JSON.stringify(payload.error).slice(0, 300)
        : `HTTP ${response.status}`;
      throw new KnowledgeGenerationError(
        "knowledge_generation_provider_error",
        `DeepSeek generation failed: ${message}`
      );
    }
    const parsedResponseResult = responseSchema.safeParse(payload);
    if (!parsedResponseResult.success) {
      throw new KnowledgeGenerationError(
        "knowledge_generation_response_invalid",
        `DeepSeek response envelope is invalid. ${zodIssueSummary(parsedResponseResult.error)}`
      );
    }
    const parsedResponse = parsedResponseResult.data;
    const raw = parsedResponse.choices[0]?.message.content;
    const finishReason = parsedResponse.choices[0]?.finish_reason ?? "unknown";
    const completionTokens = parsedResponse.usage?.completion_tokens ?? "unknown";
    if (!raw) {
      throw new KnowledgeGenerationError(
        "knowledge_generation_response_invalid",
        `DeepSeek response omitted structured content (finish_reason=${finishReason}, completion_tokens=${completionTokens}).`
      );
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new KnowledgeGenerationError(
        "knowledge_generation_json_invalid",
        `DeepSeek returned invalid JSON (finish_reason=${finishReason}, completion_tokens=${completionTokens}, chars=${raw.length}).`
      );
    }
    const parsedResult = generatedKnowledgeCardsSchema.safeParse(json);
    if (!parsedResult.success) {
      throw new KnowledgeGenerationError(
        "knowledge_generation_schema_invalid",
        `DeepSeek JSON does not match knowledge-cards-v5 (finish_reason=${finishReason}, chars=${raw.length}). ${zodIssueSummary(parsedResult.error)}`
      );
    }
    const parsed = parsedResult.data;
    const resolveEvidenceAlias = (rawAlias: string, context: string): string => {
      const alias = rawAlias.trim().toUpperCase();
      const evidenceId = idByAlias.get(alias);
      if (!evidenceId) {
        throw new KnowledgeGenerationError(
          "knowledge_generation_evidence_invalid",
          `DeepSeek ${context} referenced unknown evidence alias ${alias.slice(0, 80)}.`
        );
      }
      return evidenceId;
    };
    const resolveEvidenceAliases = (aliases: string[], context: string): string[] => [
      ...new Set(aliases.map((alias) => resolveEvidenceAlias(alias, context)))
    ];
    const blockIds = new Set(
      evidence.filter((item) => item.evidenceType === "image" && item.regionIds?.length).map((item) => item.id)
    );
    const assessedAt = new Date().toISOString();
    const assessmentIds = new Set<string>();
    const evidenceAssessments = parsed.evidence_assessments.map((assessment) => {
      const evidenceId = resolveEvidenceAlias(assessment.evidence_id, "evidence assessment");
      if (!blockIds.has(evidenceId)) {
        throw new KnowledgeGenerationError(
          "knowledge_generation_evidence_invalid",
          `DeepSeek assessed non-block evidence alias ${assessment.evidence_id.slice(0, 80)}.`
        );
      }
      if (assessmentIds.has(evidenceId)) {
        throw new KnowledgeGenerationError(
          "knowledge_generation_evidence_invalid",
          `DeepSeek returned a duplicate assessment for evidence alias ${assessment.evidence_id.slice(0, 80)}.`
        );
      }
      assessmentIds.add(evidenceId);
      return {
        evidenceId,
        semanticReliability: assessment.semantic_reliability,
        reliabilityReason: assessment.reliability_reason,
        assessmentProvider: this.provider,
        assessmentModel: this.model,
        assessmentPromptVersion: KNOWLEDGE_CARD_PROMPT_VERSION,
        assessedAt
      };
    });
    if (assessmentIds.size !== blockIds.size || [...blockIds].some((id) => !assessmentIds.has(id))) {
      throw new KnowledgeGenerationError(
        "knowledge_generation_evidence_invalid",
        `DeepSeek omitted Evidence Block assessments (expected=${blockIds.size}, received=${assessmentIds.size}).`
      );
    }
    const seen = new Set<string>();
    const knowledgeCards = parsed.knowledge_cards.map((card) => {
      const evidenceIds = resolveEvidenceAliases(card.evidence_ids, `card ${card.temporary_id}`);
      const key = `${card.viewpoint.normalize("NFKC").trim().toLowerCase()}|${[...evidenceIds].sort().join(",")}`;
      if (seen.has(key)) {
        throw new KnowledgeGenerationError(
          "knowledge_generation_structure_invalid",
          `DeepSeek returned duplicate knowledge cards at ${card.temporary_id}.`
        );
      }
      seen.add(key);
      return {
        temporaryId: card.temporary_id,
        cardType: card.card_type,
        ...(card.parent_temporary_id ? { parentTemporaryId: card.parent_temporary_id } : {}),
        ...(card.sibling_order !== null ? { siblingOrder: card.sibling_order } : {}),
        title: card.title,
        viewpoint: card.viewpoint,
        evidenceIds,
        structuredSections: card.structured_sections.map((section) => ({
          heading: section.heading,
          content: section.content,
          evidenceIds: resolveEvidenceAliases(
            section.evidence_ids,
            `structured section in card ${card.temporary_id}`
          )
        })),
        ...(card.question ? { question: card.question } : {}),
        ...(card.answer ? { answer: card.answer } : {}),
        ...(card.answer_status ? { answerStatus: card.answer_status } : {}),
        questionEvidenceIds: resolveEvidenceAliases(
          card.question_evidence_ids,
          `question in card ${card.temporary_id}`
        ),
        answerEvidenceIds: resolveEvidenceAliases(
          card.answer_evidence_ids,
          `answer in card ${card.temporary_id}`
        ),
        category: card.category,
        tags: card.tags,
        applicableScenarios: card.applicable_scenarios
      };
    });
    const generated: GeneratedKnowledgeCards = {
      sourceStructure: parsed.source_structure,
      classificationEvidenceIds: resolveEvidenceAliases(
        parsed.classification_evidence_ids,
        "source classification"
      ),
      evidenceAssessments,
      knowledgeCards
    };
    const normalized = normalizeModelHierarchy(generated);
    try {
      return validateGeneratedKnowledgeSet(normalized, evidence);
    } catch (error) {
      if (error instanceof KnowledgeGenerationError) throw error;
      const hierarchy = normalized.knowledgeCards.map((card) =>
        `${card.temporaryId}:${card.cardType}->${card.parentTemporaryId ?? "root"}@${card.siblingOrder ?? "-"}`
      ).join(",").slice(0, 1200);
      throw new KnowledgeGenerationError(
        "knowledge_generation_structure_invalid",
        error instanceof Error
          ? `DeepSeek knowledge structure is invalid: ${error.message.slice(0, 700)} Structure=${hierarchy}`
          : "DeepSeek knowledge structure is invalid."
      );
    }
  }
}
