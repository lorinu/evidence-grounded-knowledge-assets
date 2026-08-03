import { z } from "zod";

export const TEXT_ONLY_UNSUPPORTED_REASON =
  "当前版本只支持能够直接提取正文文本的帖子，不支持图片文字识别";

export const textClassificationTypeSchema = z.enum([
  "interview",
  "knowledge",
  "experience",
  "unsupported"
]);

export type TextClassificationType = z.infer<typeof textClassificationTypeSchema>;
export type TextClassificationSource = "llm" | "extraction_gate";
export type TextOnlyRunStatus = "queued" | "processing" | "completed" | "unsupported" | "failed";
export type TextOnlyRunStage =
  | "queued"
  | "extracting"
  | "classifying"
  | "generating"
  | "completed"
  | "unsupported"
  | "failed";

export const textClassificationResponseSchema = z.object({
  type: textClassificationTypeSchema,
  confidence: z.number().min(0).max(1),
  reason: z.string().trim().min(1).max(500)
}).strict();

export type TextClassificationResponse = z.infer<typeof textClassificationResponseSchema>;

export interface TextOnlyExtractionDiagnostics {
  blockedImageMediaRequests: number;
  rawCandidateCount: number;
  survivingBlockCount: number;
  cleanedBodyChars: number;
}

export interface TextOnlyExtraction {
  title: string;
  body: string;
  sourceUrl: string;
  canonicalUrl: string;
  extractedAt: string;
  diagnostics: TextOnlyExtractionDiagnostics;
}

export interface TextOnlyClassification extends TextClassificationResponse {
  source: TextClassificationSource;
  provider: string;
  model: string;
  promptVersion: string;
  classifiedAt: string;
}

const sourceQuoteSchema = z.string().trim().min(8).max(4_000);
const cardIdSchema = z.string().trim().min(1).max(80);

export const interviewQuestionSetSchema = z.object({
  cardType: z.literal("interview_question_set"),
  id: cardIdSchema,
  company: z.string().trim().min(1).max(120).nullable(),
  role: z.string().trim().min(1).max(160).nullable(),
  title: z.string().trim().min(1).max(160),
  questions: z.array(z.object({
    rawQuestion: z.string().trim().min(1).max(1_000),
    normalizedQuestion: z.string().trim().min(1).max(1_000),
    assessmentFocus: z.string().trim().min(1).max(300),
    assessmentFocusSource: z.literal("ai_derived"),
    sourceQuote: sourceQuoteSchema
  }).strict()).min(1).max(100)
}).strict();

export const knowledgeFrameworkSchema = z.object({
  cardType: z.literal("knowledge_framework"),
  id: cardIdSchema,
  title: z.string().trim().min(1).max(160),
  coreSummary: z.string().trim().min(1).max(1_500),
  sourceQuote: sourceQuoteSchema,
  knowledgeStructure: z.array(z.object({
    childId: cardIdSchema,
    title: z.string().trim().min(1).max(160),
    sourceQuote: sourceQuoteSchema
  }).strict()).min(3).max(50)
}).strict();

export const knowledgePointSchema = z.object({
  cardType: z.literal("knowledge_point"),
  id: cardIdSchema,
  parentId: cardIdSchema,
  title: z.string().trim().min(1).max(160),
  coreContent: z.string().trim().min(1).max(4_000),
  sourceQuote: sourceQuoteSchema
}).strict();

export const singleKnowledgeSchema = z.object({
  cardType: z.literal("single_knowledge"),
  id: cardIdSchema,
  title: z.string().trim().min(1).max(160),
  coreContent: z.string().trim().min(1).max(4_000),
  sourceQuote: sourceQuoteSchema
}).strict();

export const experienceLearningSchema = z.object({
  cardType: z.literal("experience_learning"),
  id: cardIdSchema,
  title: z.string().trim().min(1).max(160),
  authorBackground: z.string().trim().min(1).max(500).nullable(),
  experienceContext: z.string().trim().min(1).max(1_000),
  contentAttribute: z.enum(["personal_experience", "author_viewpoint"]),
  conclusions: z.array(z.object({
    conclusion: z.string().trim().min(1).max(1_500),
    sourceQuote: sourceQuoteSchema
  }).strict()).min(1).max(30),
  applicableScenario: z.string().trim().min(1).max(500)
}).strict();

export const textOnlyCardSchema = z.discriminatedUnion("cardType", [
  interviewQuestionSetSchema,
  knowledgeFrameworkSchema,
  knowledgePointSchema,
  singleKnowledgeSchema,
  experienceLearningSchema
]);

export type TextOnlyCard = z.infer<typeof textOnlyCardSchema>;

const templateVersionSchema = z.string().trim().min(1).max(100);

export const interviewGeneratedResultSchema = z.object({
  templateType: z.literal("interview"),
  templateVersion: templateVersionSchema,
  cards: z.array(interviewQuestionSetSchema).length(1)
}).strict();

export const knowledgeGeneratedResultSchema = z.object({
  templateType: z.literal("knowledge"),
  templateVersion: templateVersionSchema,
  cards: z.array(z.discriminatedUnion("cardType", [
    knowledgeFrameworkSchema,
    knowledgePointSchema,
    singleKnowledgeSchema
  ])).min(1).max(100)
}).strict();

export const experienceGeneratedResultSchema = z.object({
  templateType: z.literal("experience"),
  templateVersion: templateVersionSchema,
  cards: z.array(experienceLearningSchema).length(1)
}).strict();

export const textOnlyGeneratedResultSchema = z.object({
  templateType: z.enum(["interview", "knowledge", "experience"]),
  templateVersion: templateVersionSchema,
  cards: z.array(textOnlyCardSchema).min(1).max(100)
}).strict();

export type TextOnlyGeneratedResult = z.infer<typeof textOnlyGeneratedResultSchema>;

export interface TextOnlyRun {
  id: string;
  sourceUrl: string;
  status: TextOnlyRunStatus;
  stage: TextOnlyRunStage;
  extraction?: TextOnlyExtraction;
  classification?: TextOnlyClassification;
  templateType?: Exclude<TextClassificationType, "unsupported">;
  templateVersion?: string;
  result?: TextOnlyGeneratedResult;
  failureCode?: string;
  failureReason?: string;
  startedAt: string;
  classifiedAt?: string;
  completedAt?: string;
}

export function normalizedQuote(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, " ").trim();
}

function normalizedInterviewQuestion(value: string): string {
  return normalizedQuote(value)
    .replace(/^[\d.、)）\s-]+/u, "")
    .replace(/^[问Qq][：:]\s*/u, "")
    .replace(/[?？。.!！\s]+$/gu, "")
    .trim();
}

const excludedInterviewQuestionPatterns = [
  /^(?:请)?(?:先)?(?:简单)?(?:做|进行)?(?:一下)?自我介绍(?:一下)?$/u,
  /^(?:请)?介绍(?:一下)?(?:你|您)?自己$/u,
  /^(?:个人|基本)(?:信息|情况|背景)(?:介绍|确认)?$/u,
  /^(?:你|您)?(?:还)?有(?:没有|什么|哪些)?(?:问题|想问(?:我们|我|面试官|公司)的?)$/u,
  /^(?:还有|有)(?:什么|哪些)?(?:问题|想问(?:我们|我|面试官|公司)的?)$/u,
  /^(?:期望薪资|薪资期望|到岗时间|入职时间|工作地点|是否接受加班|是否接受出差|反问环节)$/u
];

const interviewHeadingPatterns = [
  /^(?:项目深挖|项目追问|项目介绍|技术栈|业务理解|反问环节)$/u,
  /^并发\s*agent\s*[/／·、-]\s*上下文$/iu
];

export function isEligibleInterviewQuestion(value: string): boolean {
  const question = normalizedInterviewQuestion(value);
  if (question.length < 4) return false;
  return !excludedInterviewQuestionPatterns.some((pattern) => pattern.test(question))
    && !interviewHeadingPatterns.some((pattern) => pattern.test(question));
}

function assessmentFocusContainsAnswer(value: string): boolean {
  const focus = normalizedQuote(value);
  return /(?:参考答案|正确答案|标准答案|答案(?:是|为|：|:)|具体步骤|具体做法(?:是|为|：|:)|首先.+其次|例如|比如)/u.test(focus);
}

export function validateSourceQuotes(
  extraction: TextOnlyExtraction,
  result: TextOnlyGeneratedResult
): TextOnlyGeneratedResult {
  const source = normalizedQuote(extraction.body);
  const quotes = result.cards.flatMap((card): string[] => {
    switch (card.cardType) {
      case "interview_question_set":
        return card.questions.map((question) => question.sourceQuote);
      case "knowledge_framework":
        return [card.sourceQuote, ...card.knowledgeStructure.map((item) => item.sourceQuote)];
      case "knowledge_point":
      case "single_knowledge":
        return [card.sourceQuote];
      case "experience_learning":
        return card.conclusions.map((conclusion) => conclusion.sourceQuote);
    }
  });
  if (quotes.some((quote) => !source.includes(normalizedQuote(quote)))) {
    throw new Error("text_card_source_quote_invalid");
  }
  for (const card of result.cards) {
    if (card.cardType === "interview_question_set") {
      if (card.questions.some((question) => {
        const raw = normalizedQuote(question.rawQuestion).replace(/^[\d.、)）\s-]+/u, "");
        return raw.length < 4 || !normalizedQuote(question.sourceQuote).includes(raw);
      })) throw new Error("text_card_question_correspondence_invalid");
      if (card.questions.some((question) => (
        !isEligibleInterviewQuestion(question.rawQuestion)
        || !isEligibleInterviewQuestion(question.normalizedQuestion)
        || assessmentFocusContainsAnswer(question.assessmentFocus)
      ))) throw new Error("text_card_interview_question_invalid");
      const questionKeys = card.questions.map((question) => normalizedInterviewQuestion(question.normalizedQuestion).toLocaleLowerCase());
      if (new Set(questionKeys).size !== questionKeys.length) {
        throw new Error("text_card_interview_question_duplicate");
      }
    }
    if (card.cardType === "experience_learning") {
      if (card.authorBackground && !source.includes(normalizedQuote(card.authorBackground))) {
        throw new Error("text_card_author_background_invalid");
      }
      const universalClaim = /(?:所有人|任何人|人人都|一定会|必然会|绝对要| universally | always )/iu;
      if (universalClaim.test(card.applicableScenario) || card.conclusions.some((item) => (
        universalClaim.test(item.conclusion) && !universalClaim.test(item.sourceQuote)
      ))) throw new Error("text_card_personal_claim_universalized");
    }
  }
  const frameworks = result.cards.filter((card) => card.cardType === "knowledge_framework");
  const points = result.cards.filter((card) => card.cardType === "knowledge_point");
  if (result.templateType === "interview" && (
    result.cards.length !== 1 || result.cards[0]?.cardType !== "interview_question_set"
  )) throw new Error("text_card_interview_structure_invalid");
  if (result.templateType === "experience" && (
    result.cards.length !== 1 || result.cards[0]?.cardType !== "experience_learning"
  )) throw new Error("text_card_experience_structure_invalid");
  if (result.templateType === "knowledge") {
    const single = result.cards.filter((card) => card.cardType === "single_knowledge");
    const validSingle = single.length === 1 && result.cards.length === 1;
    const validFramework = frameworks.length === 1
      && points.length >= 3
      && result.cards.length === points.length + 1
      && points.every((point) => point.parentId === frameworks[0]?.id)
      && new Set(frameworks[0]?.knowledgeStructure.map((item) => item.childId)).size === points.length
      && new Set(points.map((point) => normalizedQuote(point.title))).size === points.length
      && points.every((point) => normalizedQuote(point.coreContent) !== normalizedQuote(frameworks[0]?.coreSummary ?? ""))
      && points.every((point) => frameworks[0]?.knowledgeStructure.some((item) => (
        item.childId === point.id && normalizedQuote(item.title) === normalizedQuote(point.title)
      )));
    if (!validSingle && !validFramework) throw new Error("text_card_knowledge_structure_invalid");
  }
  return result;
}
