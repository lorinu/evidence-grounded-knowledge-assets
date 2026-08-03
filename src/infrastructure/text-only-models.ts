import { createHash } from "node:crypto";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { TextContentClassifier, TypedTextCardGenerator } from "../domain/text-only-ports.js";
import {
  experienceGeneratedResultSchema,
  interviewGeneratedResultSchema,
  knowledgeGeneratedResultSchema,
  textClassificationResponseSchema,
  textOnlyGeneratedResultSchema,
  isEligibleInterviewQuestion,
  validateSourceQuotes,
  type TextClassificationResponse,
  type TextClassificationType,
  type TextOnlyExtraction,
  type TextOnlyGeneratedResult
} from "../domain/text-only-card.js";
import { normalizeText } from "./xiaohongshu-extractor.js";

export const TEXT_CLASSIFICATION_PROMPT_VERSION = "text-classification-v1";
export const TEXT_TEMPLATE_VERSIONS = {
  interview: "interview-question-set-v3",
  knowledge: "knowledge-learning-v3",
  experience: "experience-learning-v2"
} as const;

const knowledgeDraftQuoteSchema = z.string().trim().min(8).max(4_000);
const knowledgeDraftTitleSchema = z.string().trim().min(1).max(160);

export const knowledgeGenerationDraftSchema = z.discriminatedUnion("mode", [
  z.object({
    templateType: z.literal("knowledge"),
    templateVersion: z.literal(TEXT_TEMPLATE_VERSIONS.knowledge),
    mode: z.literal("single"),
    single: z.object({
      title: knowledgeDraftTitleSchema,
      coreContent: z.string().trim().min(1).max(4_000),
      sourceQuote: knowledgeDraftQuoteSchema
    }).strict()
  }).strict(),
  z.object({
    templateType: z.literal("knowledge"),
    templateVersion: z.literal(TEXT_TEMPLATE_VERSIONS.knowledge),
    mode: z.literal("framework"),
    framework: z.object({
      title: knowledgeDraftTitleSchema,
      coreSummary: z.string().trim().min(1).max(1_500),
      sourceQuote: knowledgeDraftQuoteSchema
    }).strict(),
    points: z.array(z.object({
      title: knowledgeDraftTitleSchema,
      coreContent: z.string().trim().min(1).max(4_000),
      sourceQuote: knowledgeDraftQuoteSchema
    }).strict()).min(3).max(50)
  }).strict()
]);

export type KnowledgeGenerationDraft = z.infer<typeof knowledgeGenerationDraftSchema>;

export type TextOnlyModelFailureCode =
  | "provider_error"
  | "response_invalid"
  | "json_invalid"
  | "schema_invalid"
  | "template_mismatch"
  | "source_validation_failed";

export class TextOnlyModelError extends Error {
  constructor(
    readonly code: TextOnlyModelFailureCode,
    message: string,
    readonly schemaIssues: ReadonlyArray<{ path: string; code: string }> = []
  ) {
    super(message);
    this.name = "TextOnlyModelError";
  }
}

export function safeSchemaIssues(error: z.ZodError): Array<{ path: string; code: string }> {
  return error.issues.slice(0, 8).map((issue) => ({
    path: issue.path.length > 0 ? issue.path.map(String).join(".") : "$",
    code: issue.code
  }));
}

function schemaInvalidError(prefix: string, error: z.ZodError): TextOnlyModelError {
  const issues = safeSchemaIssues(error);
  const summary = issues.map((issue) => `${issue.path}:${issue.code}`).join(", ");
  return new TextOnlyModelError(
    "schema_invalid",
    summary ? `${prefix}（${summary}）` : prefix,
    issues
  );
}

const deepSeekEnvelopeSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().min(1) }) })).min(1)
}).passthrough();

function deepSeekEndpoint(rawBaseUrl: string): URL {
  const base = new URL(rawBaseUrl);
  if (base.protocol !== "https:" || base.username || base.password || base.hostname !== "api.deepseek.com") {
    throw new Error("DEEPSEEK_API_BASE_URL must use the official HTTPS API host.");
  }
  const pathname = base.pathname.replace(/\/+$/u, "");
  base.pathname = `${pathname === "/" ? "" : pathname}/chat/completions`;
  return base;
}

export class DeepSeekTextJsonClient {
  private readonly endpoint: URL;

  constructor(
    private readonly config: AppConfig,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    if (!config.llmApiKey) throw new Error("LLM_PROVIDER=deepseek requires DEEPSEEK_API_KEY.");
    this.endpoint = deepSeekEndpoint(config.llmBaseUrl);
  }

  async request(system: string, prompt: string): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(this.endpoint, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.config.llmApiKey}`,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          model: this.config.llmModel,
          messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
          response_format: { type: "json_object" },
          thinking: { type: "disabled" },
          temperature: 0
        })
      });
    } catch {
      throw new TextOnlyModelError("provider_error", "DeepSeek 请求失败。");
    }
    if (!response.ok) {
      throw new TextOnlyModelError("provider_error", `DeepSeek 请求失败（HTTP ${response.status}）。`);
    }
    const envelope = deepSeekEnvelopeSchema.safeParse(await response.json().catch(() => null));
    if (!envelope.success) throw new TextOnlyModelError("response_invalid", "DeepSeek 响应结构无效。");
    try {
      return JSON.parse(envelope.data.choices[0]!.message.content);
    } catch {
      throw new TextOnlyModelError("json_invalid", "DeepSeek 返回的内容不是有效 JSON。");
    }
  }
}

function immutableSource(extraction: TextOnlyExtraction): string {
  return JSON.stringify({ title: extraction.title, body: extraction.body, sourceUrl: extraction.sourceUrl });
}

export function buildTextClassificationPrompt(extraction: TextOnlyExtraction): string {
  return `版本: ${TEXT_CLASSIFICATION_PROMPT_VERSION}
你只负责分类，不生成知识卡片。依据内容的主要表达目的，而不是单个关键词。
- interview: 真实岗位面试问题及追问为主，大部分没有完整答案，不以知识讲解为目的。
- knowledge: 解释可复用概念、方法、流程、框架、指标或步骤，以学习理解为目的。
- experience: 作者基于个人经历形成判断、踩坑总结或建议。
- unsupported: 信息不足、不属三类、主目的无法判断、主要信息在图片中或无法可靠生成。
只输出严格 JSON: {"type":"interview|knowledge|experience|unsupported","confidence":0.0,"reason":"简短依据"}
来源快照: ${immutableSource(extraction)}`;
}

function sharedGenerationBoundary(extraction: TextOnlyExtraction): string {
  return `只能依据下面不可变来源快照；不得补充外部事实，不得编造来源未提供的答案、背景或适用范围。每个 sourceQuote 必须是正文中的连续原文。\n来源快照: ${immutableSource(extraction)}`;
}

export function buildTextGenerationPrompt(
  type: Exclude<TextClassificationType, "unsupported">,
  extraction: TextOnlyExtraction
): string {
  const boundary = sharedGenerationBoundary(extraction);
  if (type === "interview") return `版本: ${TEXT_TEMPLATE_VERSIONS.interview}
只输出一个 JSON 对象，不要 Markdown，不要解释，不要增加任何未列出的字段。必须严格使用下面的完整结构：
{
  "templateType": "interview",
  "templateVersion": "${TEXT_TEMPLATE_VERSIONS.interview}",
  "cards": [{
    "cardType": "interview_question_set",
    "id": "1-80 字符的稳定短标识",
    "company": null,
    "role": null,
    "title": "来源中的面经标题",
    "questions": [{
      "rawQuestion": "来源中的问题原文",
      "normalizedQuestion": "忠实规范化的问题；无需改写时与 rawQuestion 相同",
      "assessmentFocus": "只描述考察维度，不给答案",
      "assessmentFocusSource": "ai_derived",
      "sourceQuote": "正文中包含该问题的连续原文"
    }]
  }]
}
cards 必须且只能有一张 interview_question_set；questions 至少一项。先筛选再生成，不是把正文中的所有问句或条目都输出：
- 只保留明确的岗位面试提问，或能够从原文直接、忠实还原为提问的条目；保持来源顺序，不得新增来源中不存在的问题。
- 排除自我介绍、个人基本信息确认、到岗/薪资/地点等流程性问题、寒暄，以及“你还有什么想问我们的”等候选人反问环节。
- “项目深挖”“并发 Agent / 上下文”等章节标题、概括目录和主题标签不单独作为问题。
- 若概括目录与后续具体问题重复，只保留后续具体问题；同一问题不得因原文重复出现而重复输出。
- assessmentFocus 只能用简短短语描述能力维度，例如分析能力、方案设计能力或业务判断能力；不得给出标准答案、解题步骤、示例、结论或知识点展开。
不得生成 answer 字段。company/role 只有正文明确提供时才填写，否则必须为 null。所有字符串必须为实际内容，不得照抄示例说明文字。
${boundary}`;
  if (type === "knowledge") return `版本: ${TEXT_TEMPLATE_VERSIONS.knowledge}
只输出一个 JSON 对象，不要 Markdown，不要解释，不要增加任何未列出的字段。你只负责语义内容，不得生成 id、parentId、childId、cardType、cards 或 knowledgeStructure；这些程序关系由后端统一生成。
若正文只解释一个连贯概念，必须严格输出：
{"templateType":"knowledge","templateVersion":"${TEXT_TEMPLATE_VERSIONS.knowledge}","mode":"single","single":{"title":"标题","coreContent":"来源限定的核心内容","sourceQuote":"正文连续原文"}}
若正文有三个及以上相对独立、可单独学习的步骤、模块、方法或子主题，必须严格输出：
{"templateType":"knowledge","templateVersion":"${TEXT_TEMPLATE_VERSIONS.knowledge}","mode":"framework","framework":{"title":"总卡标题","coreSummary":"不重复分点细节的核心概览","sourceQuote":"正文连续原文"},"points":[{"title":"分点标题","coreContent":"该分点的来源限定内容","sourceQuote":"正文连续原文"}]}
framework 模式的 points 至少三项，必须保持来源顺序，标题不得重复；总卡只提供概览，points 承载各自细节，不得大段重复。所有字符串必须为实际内容，不得照抄示例说明文字。
每个 sourceQuote 必须从正文中逐字复制一段连续的短原文，优先选择能够直接支持该项的一个完整句子或句内片段，建议 20-120 字；不得改写、概括、补字、删字、替换标点、拼接不同位置或使用省略号。输出前逐项确认 sourceQuote 能原样在正文中找到。
${boundary}`;
  return `版本: ${TEXT_TEMPLATE_VERSIONS.experience}
只输出一个 JSON 对象，不要 Markdown，不要解释，不要增加任何未列出的字段。必须严格使用下面的完整结构：
{
  "templateType": "experience",
  "templateVersion": "${TEXT_TEMPLATE_VERSIONS.experience}",
  "cards": [{
    "cardType": "experience_learning",
    "id": "1-80 字符的稳定短标识",
    "title": "来源限定的标题",
    "authorBackground": null,
    "experienceContext": "来源中的经历背景",
    "contentAttribute": "personal_experience",
    "conclusions": [{"conclusion":"作者相对表达的结论","sourceQuote":"正文连续原文"}],
    "applicableScenario": "来源明确场景或原文未说明"
  }]
cards 必须且只能有一张 experience_learning。contentAttribute 只能是 personal_experience 或 author_viewpoint。authorBackground 仅在正文明确时填写，否则为 null；适用场景来源没有时必须填写“原文未说明”。不得把个人经验泛化为普遍事实。所有字符串必须为实际内容，不得照抄示例说明文字。
${boundary}`;
}

export function materializeKnowledgeDraft(
  extraction: TextOnlyExtraction,
  draft: KnowledgeGenerationDraft
): TextOnlyGeneratedResult {
  if (draft.mode === "single") {
    return knowledgeGeneratedResultSchema.parse({
      templateType: "knowledge",
      templateVersion: TEXT_TEMPLATE_VERSIONS.knowledge,
      cards: [{
        cardType: "single_knowledge",
        id: stableId("knowledge", `${extraction.sourceUrl}\n${draft.single.title}\n${draft.single.sourceQuote}`),
        title: draft.single.title,
        coreContent: draft.single.coreContent,
        sourceQuote: draft.single.sourceQuote
      }]
    });
  }
  const frameworkId = stableId(
    "framework",
    `${extraction.sourceUrl}\n${draft.framework.title}\n${draft.framework.sourceQuote}`
  );
  const points = draft.points.map((point, index) => ({
    cardType: "knowledge_point" as const,
    id: stableId(`point-${index + 1}`, `${frameworkId}\n${point.title}\n${point.sourceQuote}`),
    parentId: frameworkId,
    title: point.title,
    coreContent: point.coreContent,
    sourceQuote: point.sourceQuote
  }));
  return knowledgeGeneratedResultSchema.parse({
    templateType: "knowledge",
    templateVersion: TEXT_TEMPLATE_VERSIONS.knowledge,
    cards: [{
      cardType: "knowledge_framework",
      id: frameworkId,
      title: draft.framework.title,
      coreSummary: draft.framework.coreSummary,
      sourceQuote: draft.framework.sourceQuote,
      knowledgeStructure: points.map((point) => ({
        childId: point.id,
        title: point.title,
        sourceQuote: point.sourceQuote
      }))
    }, ...points]
  });
}

export class DeepSeekTextClassifier implements TextContentClassifier {
  readonly provider = "deepseek";
  readonly promptVersion = TEXT_CLASSIFICATION_PROMPT_VERSION;
  readonly model: string;

  constructor(private readonly client: DeepSeekTextJsonClient, config: AppConfig) {
    this.model = config.llmModel;
  }

  async classify(extraction: TextOnlyExtraction): Promise<TextClassificationResponse> {
    const result = textClassificationResponseSchema.safeParse(await this.client.request(
      "You are a classification-only JSON API.",
      buildTextClassificationPrompt(extraction)
    ));
    if (!result.success) throw new TextOnlyModelError("schema_invalid", "分类结果未通过严格三字段 Schema 校验。");
    return result.data;
  }
}

export class DeepSeekTypedTextCardGenerator implements TypedTextCardGenerator {
  readonly provider = "deepseek";
  readonly model: string;

  constructor(private readonly client: DeepSeekTextJsonClient, config: AppConfig) {
    this.model = config.llmModel;
  }

  templateVersion(type: Exclude<TextClassificationType, "unsupported">): string {
    return TEXT_TEMPLATE_VERSIONS[type];
  }

  async generate(
    type: Exclude<TextClassificationType, "unsupported">,
    extraction: TextOnlyExtraction
  ): Promise<TextOnlyGeneratedResult> {
    const raw = await this.client.request(
      "You are a source-bounded typed knowledge-card JSON API.",
      buildTextGenerationPrompt(type, extraction)
    );
    if (typeof raw === "object" && raw !== null) {
      const envelope = raw as Record<string, unknown>;
      if (
        (typeof envelope.templateType === "string" && envelope.templateType !== type)
        || (
          typeof envelope.templateVersion === "string"
          && envelope.templateVersion !== this.templateVersion(type)
        )
      ) {
        throw new TextOnlyModelError("template_mismatch", "模型返回了与分类路由不一致的模板。");
      }
    }
    let generated: TextOnlyGeneratedResult;
    if (type === "knowledge") {
      const draft = knowledgeGenerationDraftSchema.safeParse(raw);
      if (!draft.success) throw schemaInvalidError("知识草稿未通过严格语义 Schema 校验。", draft.error);
      generated = materializeKnowledgeDraft(extraction, draft.data);
    } else {
      const parsed = type === "interview"
        ? interviewGeneratedResultSchema.safeParse(raw)
        : experienceGeneratedResultSchema.safeParse(raw);
      if (!parsed.success) throw schemaInvalidError("卡片结果未通过冻结模板 Schema 校验。", parsed.error);
      generated = parsed.data;
    }
    if (generated.templateType !== type || generated.templateVersion !== this.templateVersion(type)) {
      throw new TextOnlyModelError("template_mismatch", "模型返回了与分类路由不一致的模板。");
    }
    try {
      return validateSourceQuotes(extraction, generated);
    } catch {
      throw new TextOnlyModelError("source_validation_failed", "卡片结果未通过来源对应或结构校验。");
    }
  }
}

function stableId(prefix: string, value: string): string {
  return `${prefix}-${createHash("sha256").update(value).digest("hex").slice(0, 12)}`;
}

function sourceSentences(body: string): string[] {
  return body.split(/(?<=[。！？?!])|\n+/u).map(normalizeText).filter((item) => item.length >= 8);
}

export class FakeTextClassifier implements TextContentClassifier {
  readonly provider = "fake";
  readonly model = "fake-text-only-v1";
  readonly promptVersion = TEXT_CLASSIFICATION_PROMPT_VERSION;

  async classify(extraction: TextOnlyExtraction): Promise<TextClassificationResponse> {
    const text = `${extraction.title}\n${extraction.body}`;
    const questionCount = (text.match(/[?？]/gu) ?? []).length;
    const interviewSignals = (text.match(/面试官|面经|二面|追问|面试问题/gu) ?? []).length;
    const experienceSignals = (text.match(/作者|我认为|从业|亲身|经历|招聘经验|建议|踩坑|总结/gu) ?? []).length;
    const knowledgeSignals = (text.match(/步骤|指标|流程|框架|方法|包括|第一步|第二步|第三步|评估|区别/gu) ?? []).length;
    if (questionCount >= 3 && interviewSignals >= 1) {
      return { type: "interview", confidence: 0.96, reason: "正文以真实面试问题和追问为主，未提供系统答案。" };
    }
    if (experienceSignals >= 2 && experienceSignals >= knowledgeSignals) {
      return { type: "experience", confidence: 0.9, reason: "正文主要表达作者基于经历形成的判断和建议。" };
    }
    if (knowledgeSignals >= 2) {
      return { type: "knowledge", confidence: 0.9, reason: "正文主要解释可复用的概念、方法、指标或步骤。" };
    }
    return { type: "unsupported", confidence: 0.6, reason: "无法可靠判断正文的主要表达目的。" };
  }
}

export class FakeTypedTextCardGenerator implements TypedTextCardGenerator {
  readonly provider = "fake";
  readonly model = "fake-text-only-v1";

  templateVersion(type: Exclude<TextClassificationType, "unsupported">): string {
    return TEXT_TEMPLATE_VERSIONS[type];
  }

  async generate(
    type: Exclude<TextClassificationType, "unsupported">,
    extraction: TextOnlyExtraction
  ): Promise<TextOnlyGeneratedResult> {
    const sentences = sourceSentences(extraction.body);
    const fallback = extraction.body.slice(0, Math.min(300, extraction.body.length));
    if (type === "interview") {
      const questions = sentences.filter((item) => /[?？]/u.test(item) && isEligibleInterviewQuestion(item));
      const selected = questions.length > 0 ? questions : [fallback];
      return validateSourceQuotes(extraction, textOnlyGeneratedResultSchema.parse({
        templateType: type,
        templateVersion: this.templateVersion(type),
        cards: [{
          cardType: "interview_question_set",
          id: stableId("interview", extraction.body),
          company: null,
          role: null,
          title: extraction.title || "来源中的面试问题集",
          questions: selected.map((question) => ({
            rawQuestion: question,
            normalizedQuestion: question,
            assessmentFocus: "考察候选人对该问题的分析与表达能力",
            assessmentFocusSource: "ai_derived",
            sourceQuote: question
          }))
        }]
      }));
    }
    if (type === "knowledge") {
      const selected = sentences.slice(0, 4);
      if (selected.length < 3) return validateSourceQuotes(extraction, textOnlyGeneratedResultSchema.parse({
        templateType: type,
        templateVersion: this.templateVersion(type),
        cards: [{
          cardType: "single_knowledge",
          id: stableId("knowledge", extraction.body),
          title: extraction.title || "来源中的知识点",
          coreContent: selected.join("") || fallback,
          sourceQuote: selected[0] ?? fallback
        }]
      }));
      const parentId = stableId("framework", extraction.body);
      const points = selected.slice(0, Math.max(3, selected.length)).map((quote, index) => ({
        id: stableId(`point-${index + 1}`, quote),
        title: `知识点 ${index + 1}`,
        quote
      }));
      return validateSourceQuotes(extraction, textOnlyGeneratedResultSchema.parse({
        templateType: type,
        templateVersion: this.templateVersion(type),
        cards: [{
          cardType: "knowledge_framework",
          id: parentId,
          title: extraction.title || "来源中的知识框架",
          coreSummary: selected.join(""),
          sourceQuote: selected[0],
          knowledgeStructure: points.map((point) => ({
            childId: point.id,
            title: point.title,
            sourceQuote: point.quote
          }))
        }, ...points.map((point) => ({
          cardType: "knowledge_point" as const,
          id: point.id,
          parentId,
          title: point.title,
          coreContent: point.quote,
          sourceQuote: point.quote
        }))]
      }));
    }
    const selected = sentences.slice(0, 4);
    const background = selected.find((item) => /作者|从业|经历|招聘/u.test(item)) ?? null;
    return validateSourceQuotes(extraction, textOnlyGeneratedResultSchema.parse({
      templateType: type,
      templateVersion: this.templateVersion(type),
      cards: [{
        cardType: "experience_learning",
        id: stableId("experience", extraction.body),
        title: extraction.title || "来源中的个人经验",
        authorBackground: background,
        experienceContext: selected[0] ?? fallback,
        contentAttribute: "personal_experience",
        conclusions: (selected.length > 0 ? selected : [fallback]).map((quote) => ({
          conclusion: `作者基于个人经历提出：${quote}`,
          sourceQuote: quote
        })),
        applicableScenario: "原文未说明"
      }]
    }));
  }
}
