import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type {
  ContentExtractor,
  KnowledgeGenerator,
  KnowledgeRepository,
  OcrProvider
} from "../domain/ports.js";
import type {
  EvidenceSpan,
  ExtractedContent,
  EvidenceBlock,
  GeneratedKnowledgeCards,
  KnowledgeCard,
  NormalizedSourceInput,
  OcrCallMetadata,
  OcrRegion,
  WorkflowRun
} from "../domain/types.js";
import {
  groundGeneratedPoints,
  evidenceBlocksToEvidence,
  imageRegionsToEvidence,
  segmentEvidence
} from "../domain/evidence.js";
import {
  KNOWLEDGE_CARD_PROMPT_VERSION,
  KNOWLEDGE_CARD_SCHEMA_VERSION
} from "../domain/knowledge-card-generation.js";
import {
  deduplicateAndOrderKnowledgeInput,
  type OrderedKnowledgeInputSegment
} from "../domain/mixed-evidence.js";
import { constructEvidenceBlocks } from "../domain/evidence-blocks.js";
import { validateGeneratedKnowledgeSet } from "../domain/knowledge-structure.js";
import { KnowledgeGenerationError } from "../infrastructure/deepseek-knowledge-generator.js";
import { ExtractionError } from "../infrastructure/xiaohongshu-extractor.js";
import { OcrProviderError } from "../infrastructure/qwen-ocr-provider.js";
import { SafeFetchError } from "../infrastructure/safe-fetch.js";
import { stripUrlQueryAndFragment } from "../infrastructure/share-input.js";

type Failure = { code: string; message: string };

const IngestionState = Annotation.Root({
  runId: Annotation<string>(),
  acquisitionUrl: Annotation<string>(),
  safeSourceUrl: Annotation<string>(),
  content: Annotation<ExtractedContent | undefined>(),
  generationContent: Annotation<ExtractedContent | undefined>(),
  ocrRegions: Annotation<OcrRegion[]>(),
  ocrRuns: Annotation<OcrCallMetadata[]>(),
  evidenceBlocks: Annotation<EvidenceBlock[]>(),
  orderedSegments: Annotation<OrderedKnowledgeInputSegment[]>(),
  evidence: Annotation<EvidenceSpan[]>(),
  generationEvidence: Annotation<EvidenceSpan[]>(),
  generated: Annotation<GeneratedKnowledgeCards | undefined>(),
  cards: Annotation<KnowledgeCard[]>(),
  generationLatencyMs: Annotation<number>(),
  failure: Annotation<Failure | undefined>()
});

export interface IngestionWorkflow {
  invoke(runId: string, source: NormalizedSourceInput): Promise<WorkflowRun>;
}

function failureFrom(error: unknown): Failure {
  if (error instanceof SafeFetchError || error instanceof ExtractionError) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof OcrProviderError) {
    return { code: `ocr_${error.outcome}`, message: error.message };
  }
  return {
    code: "workflow_error",
    message: "内容处理失败，请稍后重试。"
  };
}

export function createIngestionWorkflow(dependencies: {
  extractor: ContentExtractor;
  ocrProvider: OcrProvider;
  generator: KnowledgeGenerator;
  repository: KnowledgeRepository;
}): IngestionWorkflow {
  const { extractor, ocrProvider, generator, repository } = dependencies;
  const setProgress = (
    runId: string,
    stage: WorkflowRun["stage"],
    progress?: { processedImages: number; totalImages: number }
  ) => {
    const current = repository.getRun(runId);
    if (!current) return;
    repository.updateRun({
      ...current,
      stage,
      ...(progress ?? {})
    });
  };
  const graph = new StateGraph(IngestionState)
    .addNode("extract_content", async (state) => {
      setProgress(state.runId, "page_access");
      try {
        const extracted = await extractor.extract(state.acquisitionUrl);
        return {
          content: {
            ...extracted,
            sourceUrl: state.safeSourceUrl,
            canonicalUrl: stripUrlQueryAndFragment(
              extracted.canonicalUrl,
              state.safeSourceUrl
            )
          },
          failure: undefined
        };
      } catch (error) {
        return { failure: failureFrom(error) };
      }
    })
    .addNode("ocr_images", async (state) => {
      if (state.failure || !state.content) return {};
      try {
        const regions: OcrRegion[] = [];
        const runs: OcrCallMetadata[] = [];
        const images = state.content.images ?? [];
        setProgress(state.runId, "image_ocr", {
          processedImages: 0,
          totalImages: images.length
        });
        for (const [index, image] of images.entries()) {
          const bytes = new Uint8Array(await readFile(image.storagePath));
          const hash = createHash("sha256").update(bytes).digest("hex");
          if (hash !== image.imageHash) {
            throw new OcrProviderError("malformed_response", "持久化图片哈希与采集记录不一致。");
          }
          const result = await ocrProvider.recognize({
            imageId: image.id,
            imageOrder: image.imageOrder,
            imageHash: image.imageHash,
            contentType: image.contentType,
            bytes
          });
          regions.push(...result.regions);
          runs.push(result.metadata);
          setProgress(state.runId, "image_ocr", {
            processedImages: index + 1,
            totalImages: images.length
          });
        }
        return { ocrRegions: regions, ocrRuns: runs, failure: undefined };
      } catch (error) {
        return { failure: failureFrom(error) };
      }
    })
    .addNode("deduplicate_and_order_text", (state) => {
      setProgress(state.runId, "text_normalization");
      try {
        const evidenceBlocks = constructEvidenceBlocks(state.ocrRegions);
        return {
          evidenceBlocks,
          orderedSegments: deduplicateAndOrderKnowledgeInput(
            state.content?.blocks ?? [],
            evidenceBlocks
          )
        };
      } catch {
        return {
          failure: {
            code: "evidence_block_construction_failed",
            message: "OCR regions could not be converted into provenance-preserving evidence blocks."
          }
        };
      }
    })
    .addNode("build_text_and_image_evidence", (state) => {
      setProgress(state.runId, "evidence_construction");
      const content = {
        ...state.content!,
        ocrRegions: state.ocrRegions,
        evidenceBlocks: state.evidenceBlocks,
        ocrRuns: state.ocrRuns
      };
      const combinedText = state.orderedSegments.map((segment) => segment.text).join("\n");
      if (combinedText.length < 8) {
        return {
          failure: {
            code: "insufficient_mixed_evidence",
            message: "正文与图片 OCR 都没有提供足够的可验证文字。"
          }
        };
      }
      const generationContent: ExtractedContent = {
        ...content,
        bodyText: state.content!.rawText,
        blocks: state.orderedSegments.map((segment) => ({
          locator: segment.id,
          order: segment.order,
          text: segment.text
        })),
        rawText: combinedText,
        contentFingerprint: createHash("sha256").update(combinedText).digest("hex")
      };
      const generationEvidence = [
        ...segmentEvidence(state.content!),
        ...evidenceBlocksToEvidence(state.evidenceBlocks, state.ocrRegions)
      ];
      return {
        content,
        generationContent,
        generationEvidence,
        evidence: [
          ...generationEvidence,
          ...imageRegionsToEvidence(state.ocrRegions)
        ]
      };
    })
    .addNode("validate_extraction", (state) => {
      if (!state.content && !state.failure) {
        return { failure: { code: "insufficient_evidence", message: "没有可用于生成卡片的证据。" } };
      }
      return {};
    })
    .addNode("understand_knowledge", async (state) => {
      setProgress(state.runId, "knowledge_generation");
      const started = performance.now();
      try {
        const generated = validateGeneratedKnowledgeSet(await generator.generate(
          state.generationContent!,
          state.generationEvidence
        ), state.generationEvidence);
        const suppliedEvidenceIds = new Set(
          state.generationEvidence.map((item: EvidenceSpan) => item.id)
        );
        const blockEvidenceIds = new Set(
          state.generationEvidence
            .filter((item: EvidenceSpan) => item.evidenceType === "image" && item.regionIds?.length)
            .map((item: EvidenceSpan) => item.id)
        );
        const assessmentIds = new Set<string>();
        for (const assessment of generated.evidenceAssessments) {
          if (!blockEvidenceIds.has(assessment.evidenceId) || assessmentIds.has(assessment.evidenceId)) {
            throw new Error("Evidence assessment references are invalid.");
          }
          if (!["high", "medium", "low", "unknown"].includes(assessment.semanticReliability)) {
            throw new Error("Evidence assessment reliability is invalid.");
          }
          if (!assessment.reliabilityReason.trim()) throw new Error("Evidence assessment reason is missing.");
          assessmentIds.add(assessment.evidenceId);
        }
        if (assessmentIds.size !== blockEvidenceIds.size) {
          throw new Error("Evidence assessment coverage is incomplete.");
        }
        const duplicateKeys = new Set<string>();
        for (const candidate of generated.knowledgeCards) {
          if (!candidate.title.trim() || !candidate.viewpoint.trim() || candidate.evidenceIds.length === 0) {
            throw new Error("Knowledge candidate is incomplete.");
          }
          if (candidate.evidenceIds.some((id) => !suppliedEvidenceIds.has(id))) {
            throw new Error("Knowledge candidate cites unknown evidence.");
          }
          const key = `${candidate.viewpoint.normalize("NFKC").trim().toLowerCase()}|${[...new Set(candidate.evidenceIds)].sort().join(",")}`;
          if (duplicateKeys.has(key)) throw new Error("Duplicate knowledge candidate.");
          duplicateKeys.add(key);
        }
        return {
          generated,
          generationLatencyMs: Math.round(performance.now() - started)
        };
      } catch (error) {
        const failure = error instanceof KnowledgeGenerationError
          ? { code: error.code, message: error.message }
          : {
              code: "knowledge_generation_structure_invalid",
              message: error instanceof Error
                ? `Knowledge structure validation failed: ${error.message.slice(0, 700)}`
                : "Knowledge structure validation failed."
            };
        return {
          failure
        };
      }
    }, {
      retryPolicy: { maxAttempts: 2, initialInterval: 100, backoffFactor: 2 }
    })
    .addNode("bind_evidence", (state) => {
      setProgress(state.runId, "grounding_validation");
      const candidates = state.generated!.knowledgeCards;
      if (candidates.length === 0) {
        return {
          failure: {
            code: "grounding_failed",
            message: "AI 未能生成具有可验证原文证据的知识点。"
          }
        };
      }
      const createdAt = new Date().toISOString();
      const sourceId = randomUUID();
      const durableIds = new Map(
        candidates.map((candidate) => [candidate.temporaryId!, randomUUID()])
      );
      const assessmentMap = new Map(
        state.generated!.evidenceAssessments.map((assessment) => [assessment.evidenceId, assessment])
      );
      const assessedBlocks = (state.content!.evidenceBlocks ?? []).map((block) => {
        const assessment = assessmentMap.get(block.evidenceId);
        return assessment ? {
          ...block,
          semanticReliability: assessment.semanticReliability,
          reliabilityReason: assessment.reliabilityReason,
          assessmentProvider: assessment.assessmentProvider,
          assessmentModel: assessment.assessmentModel,
          assessmentPromptVersion: assessment.assessmentPromptVersion,
          assessedAt: assessment.assessedAt
        } : block;
      });
      const source: ExtractedContent = {
        ...state.content!,
        evidenceBlocks: assessedBlocks,
        ...(state.content!.images
          ? { images: state.content!.images.map((image) => ({ ...image, sourceId })) }
          : {})
      };
      const evidence = state.evidence.map((item) => {
        const block = assessedBlocks.find((candidate) => candidate.evidenceId === item.id);
        return block ? {
          ...item,
          semanticReliability: block.semanticReliability,
          reliabilityReason: block.reliabilityReason,
          assessmentProvider: block.assessmentProvider,
          assessmentModel: block.assessmentModel,
          assessmentPromptVersion: block.assessmentPromptVersion,
          assessedAt: block.assessedAt
        } : item;
      });
      const cards = candidates.flatMap((candidate): KnowledgeCard[] => {
        const { grounded, unsupported } = groundGeneratedPoints(
          [{ statement: candidate.viewpoint, evidenceIds: candidate.evidenceIds }],
          source,
          evidence
        );
        if (grounded.length === 0) return [];
        return [{
           id: durableIds.get(candidate.temporaryId!)!, sourceId, status: "draft", indexStatus: "not_indexed",
           cardType: candidate.cardType ?? "guide",
           ...(candidate.parentTemporaryId
             ? { parentCardId: durableIds.get(candidate.parentTemporaryId)! }
             : {}),
           ...(candidate.siblingOrder !== undefined ? { siblingOrder: candidate.siblingOrder } : {}),
           title: candidate.title, oneSentenceSummary: candidate.viewpoint,
           category: candidate.category, tags: candidate.tags, knowledgePoints: grounded,
           structuredSections: candidate.structuredSections ?? [],
           ...(candidate.question ? { question: candidate.question } : {}),
           ...(candidate.answer ? { answer: candidate.answer } : {}),
           ...(candidate.answerStatus ? { answerStatus: candidate.answerStatus } : {}),
           questionEvidenceIds: candidate.questionEvidenceIds ?? [],
           answerEvidenceIds: candidate.answerEvidenceIds ?? [],
          aiSuggestions: [...candidate.applicableScenarios, ...unsupported], userNotes: [],
          evidence, source,
          generation: {
            provider: generator.provider, model: generator.model,
            promptVersion: KNOWLEDGE_CARD_PROMPT_VERSION,
            schemaVersion: KNOWLEDGE_CARD_SCHEMA_VERSION,
            latencyMs: state.generationLatencyMs, generatedAt: createdAt
          },
          createdAt, revision: 1
        }];
      });
      if (cards.length === 0) return { failure: { code: "grounding_failed", message: "No generated card had valid evidence." } };
      return { cards };
    })
    .addNode("persist_draft", (state) => {
      setProgress(state.runId, "draft_persistence");
      const reviewTaskId = randomUUID();
      repository.saveDraftSet(state.cards, {
        id: reviewTaskId,
        sourceId: state.cards[0]!.sourceId,
        generationSetId: state.runId,
        status: "pending",
        version: 1,
        cards: state.cards.map((card) => ({
          cardId: card.id,
          decision: "pending",
          eligible: !card.evidence.some((item) =>
            item.semanticReliability === "low" || item.semanticReliability === "unknown"
          ),
          exclusionReasons: card.evidence
            .filter((item) => item.semanticReliability === "low" || item.semanticReliability === "unknown")
            .map((item) => `evidence_reliability:${item.id}`),
          cardRevision: card.revision
        })),
        createdAt: new Date().toISOString()
      });
      const current = repository.getRun(state.runId)!;
      repository.updateRun({
        ...current,
        status: "awaiting_review",
        stage: "awaiting_review",
        cardId: state.cards[0]!.id,
        cardIds: state.cards.map((card) => card.id),
        reviewTaskId,
        completedAt: new Date().toISOString()
      });
      return {};
    })
    .addNode("record_failure", (state) => {
      const current = repository.getRun(state.runId)!;
      repository.updateRun({
        ...current,
        status: "failed",
        stage: "failed",
        failureCode: state.failure?.code ?? "workflow_error",
        failureMessage: state.failure?.message ?? "内容处理失败。",
        completedAt: new Date().toISOString()
      });
      return {};
    })
    .addEdge(START, "extract_content")
    .addConditionalEdges("extract_content", (state) => state.failure ? "failed" : "continue", {
      failed: "record_failure",
      continue: "ocr_images"
    })
    .addConditionalEdges("ocr_images", (state) => state.failure ? "failed" : "continue", {
      failed: "record_failure",
      continue: "deduplicate_and_order_text"
    })
    .addConditionalEdges("deduplicate_and_order_text", (state) => state.failure ? "failed" : "continue", {
      failed: "record_failure",
      continue: "build_text_and_image_evidence"
    })
    .addEdge("build_text_and_image_evidence", "validate_extraction")
    .addConditionalEdges("validate_extraction", (state) => state.failure ? "failed" : "continue", {
      failed: "record_failure",
      continue: "understand_knowledge"
    })
    .addConditionalEdges("understand_knowledge", (state) => state.failure ? "failed" : "continue", {
      failed: "record_failure",
      continue: "bind_evidence"
    })
    .addConditionalEdges("bind_evidence", (state) => state.failure ? "failed" : "continue", {
      failed: "record_failure",
      continue: "persist_draft"
    })
    .addEdge("persist_draft", END)
    .addEdge("record_failure", END)
    .compile();

  return {
    async invoke(runId: string, source: NormalizedSourceInput) {
      const current = repository.getRun(runId);
      if (!current) throw new Error(`Unknown workflow run: ${runId}`);
      repository.updateRun({ ...current, status: "processing", stage: "page_access" });
      try {
        await graph.invoke({
          runId,
          acquisitionUrl: source.acquisitionUrl,
          safeSourceUrl: source.safeSourceUrl,
          content: undefined,
          generationContent: undefined,
          ocrRegions: [],
          ocrRuns: [],
          evidenceBlocks: [],
          orderedSegments: [],
          evidence: [],
          generationEvidence: [],
          generated: undefined,
          cards: [],
          generationLatencyMs: 0,
          failure: undefined
        });
      } catch (error) {
        const failed = failureFrom(error);
        repository.updateRun({
          ...repository.getRun(runId)!,
          status: "failed",
          stage: "failed",
          failureCode: failed.code,
          failureMessage: failed.message,
          completedAt: new Date().toISOString()
        });
      }
      return repository.getRun(runId)!;
    }
  };
}

export function createWorkflowRun(sourceUrl: string): WorkflowRun {
  return {
    id: randomUUID(),
    sourceUrl,
    status: "queued",
    stage: "queued",
    processedImages: 0,
    totalImages: 0,
    startedAt: new Date().toISOString()
  };
}
