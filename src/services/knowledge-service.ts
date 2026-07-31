import { randomUUID } from "node:crypto";
import type {
  CardReviewEvent,
  ConfirmCardInput,
  KnowledgeCard,
  NormalizedSourceInput,
  ReviewTask,
  WorkflowRun
} from "../domain/types.js";
import type {
  EmbeddingProvider,
  KnowledgeRepository
} from "../domain/ports.js";
import { validateReviewedPoints } from "../domain/evidence.js";
import { createWorkflowRun, type IngestionWorkflow } from "../workflows/ingestion.js";
import { normalizeSourceInput } from "../infrastructure/share-input.js";

function searchableText(card: KnowledgeCard, parentTitle?: string): string {
  return [
    card.title,
    parentTitle ?? "",
    card.oneSentenceSummary,
    card.category,
    ...card.tags,
    ...card.structuredSections.flatMap((section) => [section.heading, section.content]),
    card.question ?? "",
    card.answerStatus === "source_provided" ? card.answer ?? "" : "",
    ...card.knowledgePoints.flatMap((point) => [
      point.statement,
      ...point.evidenceIds.flatMap((evidenceId) => {
        const evidence = card.evidence.find((item) => item.id === evidenceId);
        return evidence ? [evidence.quote] : [];
      })
    ])
  ].join("\n");
}

export class KnowledgeService {
  constructor(
    private readonly repository: KnowledgeRepository,
    private readonly ingestionWorkflow: IngestionWorkflow,
    private readonly embeddingProvider: EmbeddingProvider,
    private readonly sourceInputPolicy: {
      allowedSourceHosts: ReadonlySet<string>;
      maxChars: number;
    } = {
      allowedSourceHosts: new Set(["xiaohongshu.com", "xhslink.com"]),
      maxChars: 10_000
    }
  ) {}

  private normalizeSource(sourceInput: string): NormalizedSourceInput {
    return normalizeSourceInput(
      sourceInput,
      this.sourceInputPolicy.allowedSourceHosts,
      this.sourceInputPolicy.maxChars
    );
  }

  async ingest(sourceInput: string): Promise<WorkflowRun> {
    const source = this.normalizeSource(sourceInput);
    const run = createWorkflowRun(source.safeSourceUrl);
    this.repository.createRun(run);
    return this.ingestionWorkflow.invoke(run.id, source);
  }

  startIngest(sourceInput: string): WorkflowRun {
    const source = this.normalizeSource(sourceInput);
    const run = createWorkflowRun(source.safeSourceUrl);
    this.repository.createRun(run);
    void this.ingestionWorkflow.invoke(run.id, source);
    return run;
  }

  getRun(id: string) {
    return this.repository.getRun(id);
  }

  listCards(status?: KnowledgeCard["status"]) {
    return this.repository.listCards(status);
  }

  getCard(id: string) {
    return this.repository.getCard(id);
  }

  getCardRevisions(id: string) {
    return this.repository.getCardRevisions(id);
  }

  getReviewTask(id: string): ReviewTask | undefined {
    return this.repository.getReviewTask(id);
  }

  listReviewTasks(): ReviewTask[] {
    return this.repository.listReviewTasks();
  }

  getCardReviewEvents(cardId: string): CardReviewEvent[] {
    return this.repository.listCardReviewEvents(cardId);
  }

  reviewOcrRegion(
    cardId: string,
    regionId: string,
    humanVerified: boolean,
    correctedText?: string
  ): KnowledgeCard {
    this.repository.setOcrRegionReview(
      cardId,
      regionId,
      humanVerified,
      correctedText
    );
    return this.repository.getCard(cardId)!;
  }

  async confirm(cardId: string, input: ConfirmCardInput): Promise<KnowledgeCard> {
    const current = this.repository.getCard(cardId);
    if (!current || !["draft", "confirmed"].includes(current.status)) {
      throw new Error("找不到可确认的知识卡片。");
    }
    if (!input.title.trim()) throw new Error("标题不能为空。");
    const reviewedAt = new Date().toISOString();
    const requestedRevisions = new Map<string, string>();
    for (const revision of input.evidenceRevisions ?? []) {
      const reviewedText = revision.reviewedText.trim();
      if (!reviewedText) throw new Error("整合文字段落不能为空。");
      if (requestedRevisions.has(revision.evidenceId)) {
        throw new Error("同一个整合文字段落不能重复提交修订。");
      }
      requestedRevisions.set(revision.evidenceId, reviewedText);
    }
    const reviewableEvidenceIds = new Set(input.knowledgePoints.flatMap((point) => point.evidenceIds));
    if ([...requestedRevisions.keys()].some((evidenceId) => !reviewableEvidenceIds.has(evidenceId))) {
      throw new Error("只能修订当前知识点引用的整合文字段落。");
    }
    const evidenceBlocks = (current.source.evidenceBlocks ?? []).map((block) => {
      const reviewedText = requestedRevisions.get(block.evidenceId);
      if (reviewedText === undefined) return block;
      requestedRevisions.delete(block.evidenceId);
      return {
        ...block,
        reviewedText,
        reviewedBy: "user",
        reviewedAt
      };
    });
    if (requestedRevisions.size > 0) {
      throw new Error("只能修订当前知识卡片引用的整合文字段落。");
    }
    const source = { ...current.source, evidenceBlocks };
    const evidence = current.evidence.map((item) => {
      const block = evidenceBlocks.find((candidate) => candidate.evidenceId === item.id);
      if (!block) return item;
      const quote = block.reviewedText ?? block.text;
      return {
        ...item,
        quote,
        originalQuote: block.text,
        ...(block.reviewedText ? { reviewedText: block.reviewedText } : {}),
        ...(block.reviewedBy ? { reviewedBy: block.reviewedBy } : {}),
        ...(block.reviewedAt ? { reviewedAt: block.reviewedAt } : {}),
        endOffset: quote.length
      };
    });
    const grounded = validateReviewedPoints(input.knowledgePoints, source, evidence);
    const revised: KnowledgeCard = {
      ...current,
      status: "confirmed",
      indexStatus: "pending",
      title: input.title.trim(),
      knowledgePoints: grounded,
      evidence,
      source,
      userNotes: input.userNotes?.map((note) => note.trim()).filter(Boolean) ?? current.userNotes,
      reviewedAt,
      revision: current.revision + 1
    };
    const acceptedWithoutEdits =
      current.title === revised.title &&
      current.knowledgePoints.length === revised.knowledgePoints.length &&
      current.knowledgePoints.every((point, index) =>
        point.statement === revised.knowledgePoints[index]?.statement
      ) &&
      (input.evidenceRevisions?.length ?? 0) === 0;
    const reviewTask = this.repository.getReviewTaskForCard(cardId);
    const member = reviewTask?.cards.find((item) => item.cardId === cardId);
    const event = reviewTask && member?.decision === "pending"
      ? {
          id: randomUUID(),
          reviewTaskId: reviewTask.id,
          cardId,
          reviewer: "user",
          decision: acceptedWithoutEdits ? "confirmed" : "edited_and_confirmed",
          method: "individual",
          priorRevision: current.revision,
          newRevision: revised.revision,
          createdAt: reviewedAt
        } satisfies CardReviewEvent
      : undefined;
    this.repository.confirmCard(revised, event);
    this.repository.recordMetric("card_review_confirmed", 1, {
      cardId,
      integratedEvidenceCount: new Set(grounded.flatMap((point) => point.evidenceIds)).size
    });
    this.repository.recordMetric("draft_accepted", acceptedWithoutEdits ? 1 : 0, { cardId });
    this.repository.recordMetric("draft_edited", acceptedWithoutEdits ? 0 : 1, { cardId });
    const run = this.repository.getRunForCard(cardId);
    if (run) {
      this.repository.recordMetric(
        "collection_completion_ms",
        Math.max(0, Date.parse(reviewedAt) - Date.parse(run.startedAt)),
        { cardId }
      );
    }
    await this.indexCard(cardId);
    return this.repository.getCard(cardId)!;
  }

  reject(cardId: string): KnowledgeCard {
    const current = this.repository.getCard(cardId);
    if (!current || current.status !== "draft") throw new Error("找不到可拒绝的草稿。");
    const reviewTask = this.repository.getReviewTaskForCard(cardId);
    const member = reviewTask?.cards.find((item) => item.cardId === cardId);
    if (reviewTask && member?.decision === "pending") {
      this.repository.rejectCard(cardId, {
        id: randomUUID(),
        reviewTaskId: reviewTask.id,
        cardId,
        reviewer: "user",
        decision: "rejected",
        method: "individual",
        priorRevision: current.revision,
        newRevision: current.revision,
        createdAt: new Date().toISOString()
      });
    } else {
      this.repository.markFailed(cardId);
    }
    return this.repository.getCard(cardId)!;
  }

  async confirmEligibleCards(
    reviewTaskId: string,
    expectedTaskVersion: number,
    requestedCardIds?: string[]
  ): Promise<ReviewTask> {
    const task = this.repository.getReviewTask(reviewTaskId);
    if (!task) throw new Error("review_task_not_found");
    if (task.version !== expectedTaskVersion) throw new Error("stale_review_task");
    const requested = requestedCardIds ? new Set(requestedCardIds) : undefined;
    const selected = task.cards.filter((item) =>
      item.decision === "pending"
      && item.eligible
      && (!requested || requested.has(item.cardId))
    );
    if (requested && selected.length !== requested.size) {
      const exclusions = task.cards
        .filter((item) => requested.has(item.cardId) && !item.eligible)
        .map((item) => ({ cardId: item.cardId, reasons: item.exclusionReasons }));
      throw new Error(`batch_contains_ineligible_cards:${JSON.stringify(exclusions)}`);
    }
    if (selected.length === 0) throw new Error("no_eligible_cards");
    const reviewedAt = new Date().toISOString();
    const batchActionId = randomUUID();
    const cards = selected.map((item) => {
      const current = this.repository.getCard(item.cardId);
      if (!current || current.status !== "draft" || current.revision !== item.cardRevision) {
        throw new Error("stale_review_card");
      }
      return {
        ...current,
        status: "confirmed",
        indexStatus: "pending",
        knowledgePoints: current.knowledgePoints.map((point) => ({
          ...point,
          id: randomUUID()
        })),
        reviewedAt,
        revision: current.revision + 1
      } satisfies KnowledgeCard;
    });
    const events = cards.map((card): CardReviewEvent => ({
      id: randomUUID(),
      reviewTaskId,
      cardId: card.id,
      reviewer: "user",
      decision: "confirmed",
      method: "batch",
      batchActionId,
      priorRevision: card.revision - 1,
      newRevision: card.revision,
      createdAt: reviewedAt
    }));
    this.repository.confirmCardsBatch(cards, events, reviewTaskId, expectedTaskVersion);
    await Promise.all(cards.map((card) => this.indexCard(card.id)));
    return this.repository.getReviewTask(reviewTaskId)!;
  }

  delete(cardId: string, hierarchyAction?: "delete_set" | "detach_children"): void {
    const current = this.repository.getCard(cardId);
    if (!current) throw new Error("知识卡片不存在。");
    this.repository.softDelete(cardId, hierarchyAction);
  }

  async indexCard(cardId: string): Promise<void> {
    const card = this.repository.getCard(cardId);
    if (!card || card.status !== "confirmed") throw new Error("只能索引已确认知识资产。");
    try {
      const parentTitle = card.parentCardId
        ? this.repository.getCard(card.parentCardId)?.title
        : undefined;
      const vector = await this.embeddingProvider.embed(searchableText(card, parentTitle));
      this.repository.saveEmbedding(cardId, this.embeddingProvider.model, vector);
    } catch (error) {
      this.repository.markIndexStatus(
        cardId,
        "failed",
        error instanceof Error ? error.message : "Embedding 生成失败"
      );
    }
  }

  async reindex(): Promise<{ indexed: number; failed: number }> {
    let indexed = 0;
    let failed = 0;
    for (const card of this.repository.listCards("confirmed")) {
      this.repository.markIndexStatus(card.id, "pending");
      await this.indexCard(card.id);
      if (this.repository.getCard(card.id)?.indexStatus === "indexed") indexed += 1;
      else failed += 1;
    }
    return { indexed, failed };
  }
}
