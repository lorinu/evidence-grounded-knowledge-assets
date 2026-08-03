import { describe, expect, it } from "vitest";
import {
  textOnlyGeneratedResultSchema,
  validateSourceQuotes,
  type TextOnlyExtraction
} from "../src/domain/text-only-card.js";

const extraction: TextOnlyExtraction = {
  title: "面试记录",
  body: "1. 如何评估 RAG 系统的质量？\n2. 如何排查召回问题？\n作者有四年互联网从业经历，建议先明确业务目标。",
  sourceUrl: "https://www.xiaohongshu.com/explore/example",
  canonicalUrl: "https://www.xiaohongshu.com/explore/example",
  extractedAt: "2026-08-01T00:00:00.000Z",
  diagnostics: {
    blockedImageMediaRequests: 2,
    rawCandidateCount: 2,
    survivingBlockCount: 2,
    cleanedBodyChars: 64
  }
};

describe("text-only card contracts", () => {
  it("accepts an answer-free interview set with source correspondence", () => {
    const result = textOnlyGeneratedResultSchema.parse({
      templateType: "interview",
      templateVersion: "interview-v1",
      cards: [{
        cardType: "interview_question_set",
        id: "interview-1",
        company: null,
        role: null,
        title: "面试问题集",
        questions: [{
          rawQuestion: "如何评估 RAG 系统的质量？",
          normalizedQuestion: "如何评估 RAG 系统质量？",
          assessmentFocus: "评估框架",
          assessmentFocusSource: "ai_derived",
          sourceQuote: "如何评估 RAG 系统的质量？"
        }]
      }]
    });
    expect(validateSourceQuotes(extraction, result)).toBe(result);
  });

  it("rejects interview answers and fabricated quote correspondence", () => {
    expect(() => textOnlyGeneratedResultSchema.parse({
      templateType: "interview",
      templateVersion: "interview-v1",
      cards: [{
        cardType: "interview_question_set",
        id: "interview-1",
        company: null,
        role: null,
        title: "面试问题集",
        answer: "编造答案",
        questions: []
      }]
    })).toThrow();
    const result = textOnlyGeneratedResultSchema.parse({
      templateType: "knowledge",
      templateVersion: "knowledge-v1",
      cards: [{
        cardType: "single_knowledge",
        id: "knowledge-1",
        title: "虚构事实",
        coreContent: "来源没有这个事实。",
        sourceQuote: "这是来源中根本不存在的一段引文"
      }]
    });
    expect(() => validateSourceQuotes(extraction, result)).toThrow("text_card_source_quote_invalid");
  });

  it("rejects invalid knowledge granularity and universalized personal claims", () => {
    const invalidKnowledge = textOnlyGeneratedResultSchema.parse({
      templateType: "knowledge",
      templateVersion: "knowledge-v1",
      cards: ["a", "b"].map((id) => ({
        cardType: "single_knowledge",
        id,
        title: id,
        coreContent: id,
        sourceQuote: "如何评估 RAG 系统的质量？"
      }))
    });
    expect(() => validateSourceQuotes(extraction, invalidKnowledge)).toThrow("text_card_knowledge_structure_invalid");

    const invalidExperience = textOnlyGeneratedResultSchema.parse({
      templateType: "experience",
      templateVersion: "experience-v1",
      cards: [{
        cardType: "experience_learning",
        id: "experience-1",
        title: "个人经验",
        authorBackground: "作者有四年互联网从业经历",
        experienceContext: "作者回顾职业经历。",
        contentAttribute: "personal_experience",
        conclusions: [{
          conclusion: "所有人一定会因此成功",
          sourceQuote: "建议先明确业务目标"
        }],
        applicableScenario: "适用于所有人"
      }]
    });
    expect(() => validateSourceQuotes(extraction, invalidExperience))
      .toThrow("text_card_personal_claim_universalized");
  });

  it("rejects workflow questions, headings, duplicates and answer-bearing assessment focus", () => {
    const interviewExtraction: TextOnlyExtraction = {
      ...extraction,
      body: [
        "请先做一下自我介绍？",
        "项目深挖：下面继续问具体问题。",
        "如何设计并发 Agent 的上下文？"
      ].join("\n")
    };
    const interviewResult = (
      rawQuestion: string,
      normalizedQuestion: string,
      sourceQuote: string,
      assessmentFocus = "系统设计与技术判断能力"
    ) => textOnlyGeneratedResultSchema.parse({
      templateType: "interview",
      templateVersion: "interview-question-set-v3",
      cards: [{
        cardType: "interview_question_set",
        id: "interview-curation",
        company: null,
        role: null,
        title: "岗位面试问题集",
        questions: [{
          rawQuestion,
          normalizedQuestion,
          assessmentFocus,
          assessmentFocusSource: "ai_derived",
          sourceQuote
        }]
      }]
    });

    expect(() => validateSourceQuotes(interviewExtraction, interviewResult(
      "请先做一下自我介绍？",
      "请先做一下自我介绍？",
      "请先做一下自我介绍？"
    ))).toThrow("text_card_interview_question_invalid");

    expect(() => validateSourceQuotes(interviewExtraction, interviewResult(
      "项目深挖",
      "请介绍最有挑战的项目？",
      "项目深挖：下面继续问具体问题。"
    ))).toThrow("text_card_interview_question_invalid");

    expect(() => validateSourceQuotes(interviewExtraction, interviewResult(
      "如何设计并发 Agent 的上下文？",
      "如何设计并发 Agent 的上下文？",
      "如何设计并发 Agent 的上下文？",
      "标准答案是先划分短期和长期记忆"
    ))).toThrow("text_card_interview_question_invalid");

    const duplicate = interviewResult(
      "如何设计并发 Agent 的上下文？",
      "如何设计并发 Agent 的上下文？",
      "如何设计并发 Agent 的上下文？"
    );
    const duplicateCard = duplicate.cards[0]!;
    if (duplicateCard.cardType !== "interview_question_set") throw new Error("expected interview card");
    duplicateCard.questions.push({ ...duplicateCard.questions[0]! });
    expect(() => validateSourceQuotes(interviewExtraction, duplicate))
      .toThrow("text_card_interview_question_duplicate");
  });
});
