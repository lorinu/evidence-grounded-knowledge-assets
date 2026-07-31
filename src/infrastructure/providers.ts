import { createHash } from "node:crypto";
import { randomUUID } from "node:crypto";
import type { EmbeddingProvider, KnowledgeGenerator, OcrProvider } from "../domain/ports.js";
import type {
  ExtractedContent,
  EvidenceSpan,
  GeneratedKnowledgeCards,
  OcrImageInput,
  OcrResult
} from "../domain/types.js";
import { KNOWLEDGE_CARD_PROMPT_VERSION } from "../domain/knowledge-card-generation.js";

function sentences(text: string): string[] {
  return text
    .split(/(?<=[。！？.!?])\s*|\n+/u)
    .map((value) => value.trim())
    .filter((value) => value.length >= 8);
}

export class FakeKnowledgeGenerator implements KnowledgeGenerator {
  readonly provider = "fake";

  constructor(readonly model = "fake-grounded-v1") {}

  async generate(content: ExtractedContent, evidence: EvidenceSpan[]): Promise<GeneratedKnowledgeCards> {
    const candidates = sentences(content.rawText);
    const viewpoint = candidates.join(" ") || content.rawText.slice(0, 800);
    const assessedAt = new Date().toISOString();
    const evidenceAssessments = evidence
      .filter((item) => item.evidenceType === "image" && item.regionIds?.length)
      .map((item) => ({
        evidenceId: item.id,
        semanticReliability: "high" as const,
        reliabilityReason: "The integrated paragraph is coherent with the supplied context.",
        assessmentProvider: this.provider,
        assessmentModel: this.model,
        assessmentPromptVersion: KNOWLEDGE_CARD_PROMPT_VERSION,
        assessedAt
      }));
    const marker = content.rawText.match(/^\[(FRAMEWORK|QUESTIONS|QA|GUIDE)\]/u)?.[1];
    if (marker === "FRAMEWORK") {
      const steps = content.blocks.filter((block) => /^STEP:/u.test(block.text));
      return {
        sourceStructure: "framework",
        classificationEvidenceIds: evidence.slice(0, 1).map((item) => item.id),
        evidenceAssessments,
        knowledgeCards: [{
          temporaryId: "framework",
          cardType: "framework",
          title: content.title,
          viewpoint: "A source-grounded ordered framework.",
          evidenceIds: evidence.slice(0, 1).map((item) => item.id),
          structuredSections: [],
          questionEvidenceIds: [],
          answerEvidenceIds: [],
          category: "Framework",
          tags: ["framework"],
          applicableScenarios: []
        }, ...steps.map((block, index) => {
          const span = evidence.find((item) => item.locator === block.locator) ?? evidence[index + 1]!;
          const text = block.text.replace(/^STEP:\s*/u, "");
          return {
            temporaryId: `step-${index + 1}`,
            cardType: "step" as const,
            parentTemporaryId: "framework",
            siblingOrder: index,
            title: text.split(/[：:]/u)[0] ?? text,
            viewpoint: text,
            evidenceIds: [span.id],
            structuredSections: [{ heading: "Action", content: text, evidenceIds: [span.id] }],
            questionEvidenceIds: [],
            answerEvidenceIds: [],
            category: "Framework",
            tags: ["step"],
            applicableScenarios: []
          };
        })]
      };
    }
    if (marker === "QUESTIONS" || marker === "QA") {
      const blocks = content.blocks.filter((block) => /^Q:/u.test(block.text));
      const qa = marker === "QA";
      return {
        sourceStructure: qa ? "qa_collection" : "question_collection",
        classificationEvidenceIds: evidence.slice(0, 1).map((item) => item.id),
        evidenceAssessments,
        knowledgeCards: [{
          temporaryId: "collection",
          cardType: "collection",
          title: content.title,
          viewpoint: qa ? "A collection of source-provided interview Q&A." : "A collection of interview questions.",
          evidenceIds: evidence.slice(0, 1).map((item) => item.id),
          structuredSections: [],
          questionEvidenceIds: [],
          answerEvidenceIds: [],
          category: "Interview",
          tags: ["interview"],
          applicableScenarios: []
        }, ...blocks.map((block, index) => {
          const span = evidence.find((item) => item.locator === block.locator) ?? evidence[index + 1]!;
          const [questionLine, ...answerLines] = block.text.split("\n");
          const question = (questionLine ?? "").replace(/^Q:\s*/u, "");
          const answer = answerLines.join("\n").replace(/^A:\s*/u, "");
          return {
            temporaryId: `${qa ? "qa" : "question"}-${index + 1}`,
            cardType: qa ? "qa" as const : "question" as const,
            parentTemporaryId: "collection",
            siblingOrder: index,
            title: question,
            viewpoint: qa ? `${question} ${answer}` : question,
            evidenceIds: [span.id],
            structuredSections: [],
            question,
            ...(qa ? { answer, answerStatus: "source_provided" as const } : { answerStatus: "not_provided" as const }),
            questionEvidenceIds: [span.id],
            answerEvidenceIds: qa ? [span.id] : [],
            category: "Interview",
            tags: ["interview"],
            applicableScenarios: []
          };
        })]
      };
    }
    return {
      sourceStructure: "guide",
      classificationEvidenceIds: evidence.slice(0, 1).map((item) => item.id),
      evidenceAssessments,
      knowledgeCards: [{
      temporaryId: "card-1",
      cardType: "guide",
      title: content.title || viewpoint.slice(0, 40) || "未命名知识卡片",
      viewpoint,
      evidenceIds: evidence.map((item) => item.id),
      structuredSections: [],
      questionEvidenceIds: [],
      answerEvidenceIds: [],
      category: "AI 产品学习",
      tags: ["AI", "产品学习", "收藏"],
      applicableScenarios: ["用于回顾收藏内容并支持后续项目检索"]
      }]
    };
  }
}

export class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly provider = "fake";

  constructor(
    readonly model = "fake-embedding-v1",
    readonly dimensions = 64
  ) {}

  async embed(text: string): Promise<number[]> {
    const vector = Array.from({ length: this.dimensions }, () => 0);
    const normalized = text.normalize("NFKC").toLowerCase();
    const wordTokens = normalized.match(/[a-z0-9]+/gu) ?? [];
    const cjk = [...normalized].filter((character) => /[\p{Script=Han}]/u.test(character));
    const cjkTokens = [
      ...cjk,
      ...cjk.slice(0, -1).map((character, index) => `${character}${cjk[index + 1]}`)
    ];
    const tokens = [...wordTokens, ...cjkTokens];
    for (const token of tokens) {
      const digest = createHash("sha256").update(token).digest();
      const index = digest.readUInt32BE(0) % this.dimensions;
      const sign = digest[4]! % 2 === 0 ? 1 : -1;
      vector[index] = (vector[index] ?? 0) + sign;
    }
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
    return vector.map((value) => value / norm);
  }
}

export class FakeOcrProvider implements OcrProvider {
  readonly provider = "fake";
  readonly modelVersion: string;
  readonly apiRegion = "test";

  constructor(readonly model = "fake-ocr-v1") {
    this.modelVersion = model;
  }

  async recognize(image: OcrImageInput): Promise<OcrResult> {
    const text = `fixture OCR image ${image.imageOrder + 1}`;
    return {
      regions: [{
        id: `ocr_${randomUUID()}`,
        imageId: image.imageId,
        imageOrder: image.imageOrder,
        imageHash: image.imageHash,
        regionOrder: 0,
        ocrText: text,
        boundingBox: {
          x: 100,
          y: 100,
          width: 800,
          height: 80,
          rotation: 0,
          coordinateSpace: "normalized_1000"
        },
        confidence: null,
        confidenceSource: "unavailable",
        humanVerified: false,
        ocrProvider: this.provider,
        ocrModel: this.model,
        ocrModelVersion: this.modelVersion
      }],
      metadata: {
        runId: randomUUID(),
        imageId: image.imageId,
        provider: this.provider,
        model: this.model,
        modelVersion: this.modelVersion,
        apiRegion: this.apiRegion,
        latencyMs: 0,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostCny: 0,
        outcome: "success"
      }
    };
  }
}
