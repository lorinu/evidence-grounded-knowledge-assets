import type {
  ConfirmCardInput,
  KnowledgeCard,
  NormalizedSourceInput,
  WorkflowRun
} from "../domain/types.js";
import type {
  EmbeddingProvider,
  KnowledgeRepository
} from "../domain/ports.js";
import { validateReviewedPoints } from "../domain/evidence.js";
import { createWorkflowRun, type IngestionWorkflow } from "../workflows/ingestion.js";
import { normalizeSourceInput } from "../infrastructure/share-input.js";

function searchableText(card: KnowledgeCard): string {
  return [
    card.title,
    card.oneSentenceSummary,
    card.category,
    ...card.tags,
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
    const grounded = validateReviewedPoints(input.knowledgePoints, current.source, current.evidence);
    const reviewedAt = new Date().toISOString();
    const revised: KnowledgeCard = {
      ...current,
      status: "confirmed",
      indexStatus: "pending",
      title: input.title.trim(),
      knowledgePoints: grounded,
      userNotes: input.userNotes?.map((note) => note.trim()).filter(Boolean) ?? current.userNotes,
      reviewedAt,
      revision: current.revision + 1
    };
    const acceptedWithoutEdits =
      current.title === revised.title &&
      current.knowledgePoints.length === revised.knowledgePoints.length &&
      current.knowledgePoints.every((point, index) =>
        point.statement === revised.knowledgePoints[index]?.statement
      );
    this.repository.confirmCard(revised);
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
    this.repository.markFailed(cardId);
    return this.repository.getCard(cardId)!;
  }

  delete(cardId: string): void {
    const current = this.repository.getCard(cardId);
    if (!current) throw new Error("知识卡片不存在。");
    this.repository.softDelete(cardId);
  }

  async indexCard(cardId: string): Promise<void> {
    const card = this.repository.getCard(cardId);
    if (!card || card.status !== "confirmed") throw new Error("只能索引已确认知识资产。");
    try {
      const vector = await this.embeddingProvider.embed(searchableText(card));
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
