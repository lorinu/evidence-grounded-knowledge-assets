import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { KnowledgeGenerator } from "../domain/ports.js";
import {
  buildGroundedCardPrompt,
  generatedCardDraftSchema
} from "../domain/knowledge-card-generation.js";
import type {
  EvidenceSpan,
  ExtractedContent,
  GeneratedCardDraft
} from "../domain/types.js";

const responseSchema = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string() })
  })).min(1)
}).passthrough();

function normalizeObservedResponseAliases(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const root = value as Record<string, unknown>;
  const candidate = root.knowledgeCard && typeof root.knowledgeCard === "object"
    && !Array.isArray(root.knowledgeCard)
    ? root.knowledgeCard as Record<string, unknown>
    : root;
  if (!Array.isArray(candidate.knowledgePoints)) return candidate;
  return {
    ...candidate,
    knowledgePoints: candidate.knowledgePoints.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return item;
      const point = item as Record<string, unknown>;
      if (typeof point.statement === "string" || typeof point.point !== "string") return item;
      const { point: statement, ...rest } = point;
      return { ...rest, statement };
    })
  };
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
  ): Promise<GeneratedCardDraft> {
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
    return generatedCardDraftSchema.parse(
      normalizeObservedResponseAliases(JSON.parse(raw))
    );
  }
}
