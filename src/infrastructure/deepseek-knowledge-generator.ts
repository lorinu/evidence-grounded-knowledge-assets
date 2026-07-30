import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { KnowledgeGenerator } from "../domain/ports.js";
import {
  KNOWLEDGE_CARD_PROMPT_VERSION,
  buildGroundedCardPrompt,
  generatedKnowledgeCardsSchema
} from "../domain/knowledge-card-generation.js";
import type {
  EvidenceSpan,
  ExtractedContent,
  GeneratedKnowledgeCards
} from "../domain/types.js";

const responseSchema = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string() })
  })).min(1)
}).passthrough();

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
      throw new Error(`DeepSeek generation failed: ${message}`);
    }
    const parsedResponse = responseSchema.parse(payload);
    const raw = parsedResponse.choices[0]?.message.content;
    if (!raw) throw new Error("DeepSeek response omitted structured content.");
    const parsed = generatedKnowledgeCardsSchema.parse(JSON.parse(raw));
    const supplied = new Set(evidence.map((item) => item.id));
    const blockIds = new Set(
      evidence.filter((item) => item.evidenceType === "image" && item.regionIds?.length).map((item) => item.id)
    );
    const assessedAt = new Date().toISOString();
    const assessmentIds = new Set<string>();
    const evidenceAssessments = parsed.evidence_assessments.map((assessment) => {
      if (!blockIds.has(assessment.evidence_id)) {
        throw new Error("DeepSeek response assessed an unknown evidence_id.");
      }
      if (assessmentIds.has(assessment.evidence_id)) {
        throw new Error("DeepSeek response contained duplicate evidence assessments.");
      }
      assessmentIds.add(assessment.evidence_id);
      return {
        evidenceId: assessment.evidence_id,
        semanticReliability: assessment.semantic_reliability,
        reliabilityReason: assessment.reliability_reason,
        assessmentProvider: this.provider,
        assessmentModel: this.model,
        assessmentPromptVersion: KNOWLEDGE_CARD_PROMPT_VERSION,
        assessedAt
      };
    });
    if (assessmentIds.size !== blockIds.size || [...blockIds].some((id) => !assessmentIds.has(id))) {
      throw new Error("DeepSeek response omitted an Evidence Block assessment.");
    }
    const seen = new Set<string>();
    const knowledgeCards = parsed.knowledge_cards.map((card) => {
      const evidenceIds = [...new Set(card.evidence_ids)];
      if (evidenceIds.some((id) => !supplied.has(id))) {
        throw new Error("DeepSeek response cited an unknown evidence_id.");
      }
      const key = `${card.viewpoint.normalize("NFKC").trim().toLowerCase()}|${[...evidenceIds].sort().join(",")}`;
      if (seen.has(key)) throw new Error("DeepSeek response contained duplicate knowledge cards.");
      seen.add(key);
      return {
        title: card.title,
        viewpoint: card.viewpoint,
        evidenceIds,
        category: card.category,
        tags: card.tags,
        applicableScenarios: card.applicable_scenarios
      };
    });
    return { evidenceAssessments, knowledgeCards };
  }
}
