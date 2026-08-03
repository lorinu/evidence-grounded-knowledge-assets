import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { TextOnlyExtraction } from "../src/domain/text-only-card.js";
import {
  DeepSeekTextClassifier,
  DeepSeekTextJsonClient,
  DeepSeekTypedTextCardGenerator,
  FakeTextClassifier,
  FakeTypedTextCardGenerator,
  TEXT_TEMPLATE_VERSIONS,
  TextOnlyModelError,
  buildTextGenerationPrompt,
  materializeKnowledgeDraft
} from "../src/infrastructure/text-only-models.js";
import { testConfig } from "./helpers.js";

type Golden = {
  samples: Array<{
    id: string;
    safeSourceUrl: string;
    title: string;
    expectedType: "interview" | "knowledge" | "experience";
    body: string;
  }>;
};

function extraction(overrides: Partial<TextOnlyExtraction> = {}): TextOnlyExtraction {
  const body = "如何评估 RAG 系统的质量？需要观察检索质量、生成质量和业务效果。这是一段足够长的来源正文，用于严格验证分类和卡片生成的 JSON 契约。";
  return {
    title: "RAG 评估",
    body,
    sourceUrl: "https://www.xiaohongshu.com/explore/example",
    canonicalUrl: "https://www.xiaohongshu.com/explore/example",
    extractedAt: "2026-08-01T00:00:00.000Z",
    diagnostics: {
      blockedImageMediaRequests: 0,
      rawCandidateCount: 1,
      survivingBlockCount: 1,
      cleanedBodyChars: body.length
    },
    ...overrides
  };
}

function deepSeekConfig() {
  return testConfig({
    llmProvider: "deepseek",
    llmModel: "deepseek-chat",
    llmApiKey: "test-secret",
    llmBaseUrl: "https://api.deepseek.com"
  });
}

function response(content: unknown, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function validInterviewResult(input = extraction()) {
  const quote = input.body.slice(0, 30);
  return {
    templateType: "interview",
    templateVersion: TEXT_TEMPLATE_VERSIONS.interview,
    cards: [{
      cardType: "interview_question_set",
      id: "interview-1",
      company: null,
      role: null,
      title: input.title,
      questions: [{
        rawQuestion: quote,
        normalizedQuestion: quote,
        assessmentFocus: "考察候选人的分析与表达能力",
        assessmentFocusSource: "ai_derived",
        sourceQuote: quote
      }]
    }]
  };
}

function validKnowledgeFrameworkDraft() {
  return {
    templateType: "knowledge" as const,
    templateVersion: TEXT_TEMPLATE_VERSIONS.knowledge,
    mode: "framework" as const,
    framework: {
      title: "RAG 系统质量评估框架",
      coreSummary: "从检索、生成和业务效果三个层面建立评估框架。",
      sourceQuote: "如何评估 RAG 系统的质量？"
    },
    points: [{
      title: "检索质量",
      coreContent: "评估检索模块找到相关信息的能力。",
      sourceQuote: "需要观察检索质量"
    }, {
      title: "生成质量",
      coreContent: "评估生成内容和业务目标的对应效果。",
      sourceQuote: "生成质量和业务效果"
    }, {
      title: "来源契约",
      coreContent: "使用充分的来源正文约束卡片生成。",
      sourceQuote: "这是一段足够长的来源正文"
    }]
  };
}

describe("text-only model adapters", () => {
  it("classifies all nine sanitized golden fixtures 3/3/3 and routes each template", async () => {
    const golden = JSON.parse(fs.readFileSync("evaluation/text-only-classification-golden.v1.json", "utf8")) as Golden;
    const classifier = new FakeTextClassifier();
    const generator = new FakeTypedTextCardGenerator();
    const counts = { interview: 0, knowledge: 0, experience: 0 };
    for (const sample of golden.samples) {
      const input = extraction({
        title: sample.title,
        body: sample.body,
        sourceUrl: sample.safeSourceUrl,
        canonicalUrl: sample.safeSourceUrl
      });
      const classified = await classifier.classify(input);
      expect(classified.type, sample.id).toBe(sample.expectedType);
      if (classified.type === "unsupported") throw new Error(`unexpected unsupported: ${sample.id}`);
      counts[classified.type] += 1;
      const generated = await generator.generate(classified.type, input);
      expect(generated.templateType, sample.id).toBe(sample.expectedType);
      expect(generated.templateVersion, sample.id).toBe(TEXT_TEMPLATE_VERSIONS[sample.expectedType]);
    }
    expect(counts).toEqual({ interview: 3, knowledge: 3, experience: 3 });
  });

  it("accepts only strict three-field classification JSON", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response({
      type: "knowledge",
      confidence: 0.91,
      reason: "主要解释可复用方法。"
    }));
    const config = deepSeekConfig();
    const classifier = new DeepSeekTextClassifier(new DeepSeekTextJsonClient(config, fetchImpl), config);
    await expect(classifier.classify(extraction())).resolves.toEqual({
      type: "knowledge",
      confidence: 0.91,
      reason: "主要解释可复用方法。"
    });
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body))).toMatchObject({
      temperature: 0,
      thinking: { type: "disabled" },
      response_format: { type: "json_object" }
    });

    fetchImpl.mockResolvedValueOnce(response({
      type: "knowledge",
      confidence: 0.91,
      reason: "依据",
      card: "分类阶段不允许生成"
    }));
    await expect(classifier.classify(extraction())).rejects.toMatchObject({ code: "schema_invalid" });

    fetchImpl.mockResolvedValueOnce(response({ type: "other", confidence: 0.5, reason: "unknown type" }));
    await expect(classifier.classify(extraction())).rejects.toMatchObject({ code: "schema_invalid" });
  });

  it("rejects invalid envelopes, invalid JSON, unsafe hosts and safe provider failures", async () => {
    const config = deepSeekConfig();
    expect(() => new DeepSeekTextJsonClient({ ...config, llmBaseUrl: "https://evil.example" }))
      .toThrow(/official HTTPS API host/);
    const invalidEnvelope = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: 200 }));
    await expect(new DeepSeekTextJsonClient(config, invalidEnvelope).request("s", "p"))
      .rejects.toMatchObject({ code: "response_invalid" });
    const invalidJson = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "not-json" } }]
    }), { status: 200 }));
    await expect(new DeepSeekTextJsonClient(config, invalidJson).request("s", "p"))
      .rejects.toMatchObject({ code: "json_invalid" });
    const provider = vi.fn<typeof fetch>().mockResolvedValue(new Response("secret-token-from-provider", { status: 500 }));
    await expect(new DeepSeekTextJsonClient(config, provider).request("s", "p"))
      .rejects.toEqual(new TextOnlyModelError("provider_error", "DeepSeek 请求失败（HTTP 500）。"));
  });

  it("rejects a generator response routed to the wrong frozen template", async () => {
    const config = deepSeekConfig();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response({
      templateType: "experience",
      templateVersion: TEXT_TEMPLATE_VERSIONS.experience,
      cards: [{
        cardType: "experience_learning",
        id: "experience-1",
        title: "错误路由",
        authorBackground: null,
        experienceContext: "来源上下文",
        contentAttribute: "author_viewpoint",
        conclusions: [{ conclusion: "作者观点", sourceQuote: "如何评估 RAG 系统的质量？" }],
        applicableScenario: "原文未说明"
      }]
    }));
    const generator = new DeepSeekTypedTextCardGenerator(new DeepSeekTextJsonClient(config, fetchImpl), config);
    await expect(generator.generate("knowledge", extraction())).rejects.toMatchObject({ code: "template_mismatch" });
  });

  it("gives the interview model one complete routed JSON contract", () => {
    const prompt = buildTextGenerationPrompt("interview", extraction());
    expect(prompt).toContain(`"templateType": "interview"`);
    expect(prompt).toContain(`"templateVersion": "${TEXT_TEMPLATE_VERSIONS.interview}"`);
    expect(prompt).toContain(`"cardType": "interview_question_set"`);
    expect(prompt).toContain(`"assessmentFocusSource": "ai_derived"`);
    expect(prompt).toContain("不要增加任何未列出的字段");
    expect(prompt).toContain("不是把正文中的所有问句或条目都输出");
    expect(prompt).toContain("若概括目录与后续具体问题重复，只保留后续具体问题");
    expect(prompt).toContain("“项目深挖”“并发 Agent / 上下文”等章节标题");
    expect(prompt).toContain("不得给出标准答案、解题步骤、示例、结论或知识点展开");
  });

  it("gives the knowledge model a semantic-only draft contract", () => {
    const prompt = buildTextGenerationPrompt("knowledge", extraction());
    expect(prompt).toContain(`"templateVersion":"${TEXT_TEMPLATE_VERSIONS.knowledge}"`);
    expect(prompt).toContain(`"mode":"single"`);
    expect(prompt).toContain(`"mode":"framework"`);
    expect(prompt).toContain("你只负责语义内容");
    expect(prompt).toContain("不得生成 id、parentId、childId、cardType、cards 或 knowledgeStructure");
    expect(prompt).toContain("不得改写、概括、补字、删字、替换标点、拼接不同位置或使用省略号");
  });

  it("materializes deterministic backend-owned knowledge relationships", async () => {
    const config = deepSeekConfig();
    const input = extraction();
    const draft = validKnowledgeFrameworkDraft();
    const first = materializeKnowledgeDraft(input, draft);
    const second = materializeKnowledgeDraft(input, draft);
    expect(second).toEqual(first);

    const framework = first.cards[0]!;
    expect(framework.cardType).toBe("knowledge_framework");
    if (framework.cardType !== "knowledge_framework") throw new Error("expected framework");
    const points = first.cards.slice(1);
    expect(points).toHaveLength(3);
    points.forEach((card, index) => {
      expect(card.cardType).toBe("knowledge_point");
      if (card.cardType !== "knowledge_point") throw new Error("expected point");
      expect(card.parentId).toBe(framework.id);
      expect(framework.knowledgeStructure[index]).toEqual({
        childId: card.id,
        title: card.title,
        sourceQuote: card.sourceQuote
      });
    });

    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response(draft));
    const generator = new DeepSeekTypedTextCardGenerator(new DeepSeekTextJsonClient(config, fetchImpl), config);
    await expect(generator.generate("knowledge", input)).resolves.toEqual(first);
  });

  it("rejects provider-owned knowledge IDs and unresolved draft quotes", async () => {
    const config = deepSeekConfig();
    const input = extraction();
    const withProviderId = validKnowledgeFrameworkDraft();
    Object.assign(withProviderId.points[0]!, { id: "provider-must-not-own-this" });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response(withProviderId));
    const generator = new DeepSeekTypedTextCardGenerator(new DeepSeekTextJsonClient(config, fetchImpl), config);
    await expect(generator.generate("knowledge", input)).rejects.toMatchObject({ code: "schema_invalid" });

    const invalidQuote = validKnowledgeFrameworkDraft();
    invalidQuote.points[0]!.sourceQuote = "这段引用没有出现在保存的正文中";
    fetchImpl.mockResolvedValueOnce(response(invalidQuote));
    await expect(generator.generate("knowledge", input)).rejects.toMatchObject({
      code: "source_validation_failed"
    });
  });

  it("keeps a single knowledge draft as one frozen single card", async () => {
    const config = deepSeekConfig();
    const input = extraction();
    const draft = {
      templateType: "knowledge",
      templateVersion: TEXT_TEMPLATE_VERSIONS.knowledge,
      mode: "single",
      single: {
        title: "RAG 质量评估",
        coreContent: "评估需要同时覆盖检索、生成和业务效果。",
        sourceQuote: "如何评估 RAG 系统的质量？"
      }
    };
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response(draft));
    const generator = new DeepSeekTypedTextCardGenerator(new DeepSeekTextJsonClient(config, fetchImpl), config);
    await expect(generator.generate("knowledge", input)).resolves.toMatchObject({
      templateType: "knowledge",
      templateVersion: TEXT_TEMPLATE_VERSIONS.knowledge,
      cards: [{ cardType: "single_knowledge", title: "RAG 质量评估" }]
    });
  });

  it("accepts a valid routed interview contract", async () => {
    const config = deepSeekConfig();
    const input = extraction();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response(validInterviewResult(input)));
    const generator = new DeepSeekTypedTextCardGenerator(new DeepSeekTextJsonClient(config, fetchImpl), config);
    await expect(generator.generate("interview", input)).resolves.toMatchObject({
      templateType: "interview",
      templateVersion: TEXT_TEMPLATE_VERSIONS.interview,
      cards: [{ cardType: "interview_question_set" }]
    });
  });

  it("reports only bounded safe paths and issue codes for missing or extra fields", async () => {
    const config = deepSeekConfig();
    const input = extraction();
    const missingId = validInterviewResult(input);
    delete (missingId.cards[0] as Partial<(typeof missingId.cards)[number]>).id;
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response(missingId));
    const generator = new DeepSeekTypedTextCardGenerator(new DeepSeekTextJsonClient(config, fetchImpl), config);
    await expect(generator.generate("interview", input)).rejects.toMatchObject({
      code: "schema_invalid",
      schemaIssues: [{ path: "cards.0.id", code: "invalid_type" }]
    });

    const extraField = validInterviewResult(input);
    Object.assign(extraField.cards[0]!.questions[0]!, { forbiddenSecret: "sensitive-leak" });
    fetchImpl.mockResolvedValueOnce(response(extraField));
    try {
      await generator.generate("interview", input);
      throw new Error("expected strict schema failure");
    } catch (error) {
      expect(error).toMatchObject({ code: "schema_invalid" });
      expect((error as Error).message).toContain("unrecognized_keys");
      expect((error as Error).message).not.toContain("sensitive-leak");
    }
  });
});
