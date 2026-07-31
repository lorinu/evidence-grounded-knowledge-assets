import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  EvidenceSpan,
  EvidenceBlock,
  CardRevisionSummary,
  CardReviewEvent,
  ExtractedContent,
  GenerationMetadata,
  GroundedKnowledgePoint,
  KnowledgeCard,
  OcrCallMetadata,
  OcrRegion,
  SourceImage,
  WorkflowRun,
  ReviewTask
} from "../domain/types.js";
import { validatePersistedCardSet } from "../domain/knowledge-structure.js";
import type { KnowledgeRepository } from "../domain/ports.js";

type Row = Record<string, unknown>;

function rows(value: unknown): Row[] {
  return value as Row[];
}

function row(value: unknown): Row | undefined {
  return value as Row | undefined;
}

function now() {
  return new Date().toISOString();
}

export function openDatabase(databasePath: string): DatabaseSync {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);
  const migrationDirectory = path.resolve("migrations");
  const migrations = fs.readdirSync(migrationDirectory)
    .filter((filename) => /^\d+_.+\.sql$/u.test(filename) && !filename.endsWith(".down.sql"))
    .sort();
  for (const filename of migrations) {
    const version = filename.replace(/\.sql$/u, "");
    const applied = database.prepare(
      "SELECT 1 FROM schema_migrations WHERE version = ?"
    ).get(version);
    if (applied) continue;
    const migration = fs.readFileSync(path.join(migrationDirectory, filename), "utf8");
    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(migration);
      database.prepare(
        "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)"
      ).run(version, now());
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }
  return database;
}

export class SqliteKnowledgeRepository implements KnowledgeRepository {
  constructor(private readonly database: DatabaseSync) {}

  close() {
    this.database.close();
  }

  createRun(run: WorkflowRun): void {
    this.database.prepare(`
      INSERT INTO workflow_runs(
        id, source_url, status, stage, processed_images, total_images,
        card_id, card_ids_json, failure_code, failure_message, started_at, completed_at
        , review_task_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      run.id,
      run.sourceUrl,
      run.status,
      run.stage,
      run.processedImages,
      run.totalImages,
      run.cardId ?? null,
      JSON.stringify(run.cardIds ?? []),
      run.failureCode ?? null,
      run.failureMessage ?? null,
      run.startedAt,
      run.completedAt ?? null,
      run.reviewTaskId ?? null
    );
  }

  updateRun(run: WorkflowRun): void {
    this.database.prepare(`
      UPDATE workflow_runs
      SET status = ?, stage = ?, processed_images = ?, total_images = ?,
          card_id = ?, card_ids_json = ?, failure_code = ?, failure_message = ?, completed_at = ?
          , review_task_id = ?
      WHERE id = ?
    `).run(
      run.status,
      run.stage,
      run.processedImages,
      run.totalImages,
      run.cardId ?? null,
      JSON.stringify(run.cardIds ?? []),
      run.failureCode ?? null,
      run.failureMessage ?? null,
      run.completedAt ?? null,
      run.reviewTaskId ?? null,
      run.id
    );
  }

  getRun(id: string): WorkflowRun | undefined {
    const found = row(this.database.prepare("SELECT * FROM workflow_runs WHERE id = ?").get(id));
    if (!found) return undefined;
    return {
      id: String(found.id),
      sourceUrl: String(found.source_url),
      status: found.status as WorkflowRun["status"],
      stage: found.stage as WorkflowRun["stage"],
      processedImages: Number(found.processed_images),
      totalImages: Number(found.total_images),
      ...(found.card_id ? { cardId: String(found.card_id) } : {}),
      cardIds: JSON.parse(String(found.card_ids_json ?? "[]")) as string[],
      ...(found.review_task_id ? { reviewTaskId: String(found.review_task_id) } : {}),
      ...(found.failure_code ? { failureCode: String(found.failure_code) } : {}),
      ...(found.failure_message ? { failureMessage: String(found.failure_message) } : {}),
      startedAt: String(found.started_at),
      ...(found.completed_at ? { completedAt: String(found.completed_at) } : {})
    };
  }

  getRunForCard(cardId: string): WorkflowRun | undefined {
    const found = row(this.database.prepare(`
      SELECT wr.id FROM workflow_runs wr
      WHERE wr.card_id = ?
         OR EXISTS (
           SELECT 1 FROM json_each(COALESCE(wr.card_ids_json, '[]'))
           WHERE json_each.value = ?
         )
      ORDER BY wr.started_at DESC LIMIT 1
    `).get(cardId, cardId));
    return found ? this.getRun(String(found.id)) : undefined;
  }

  getSourceImage(imageId: string): SourceImage | undefined {
    const found = row(this.database.prepare(
      "SELECT * FROM source_images WHERE id = ?"
    ).get(imageId));
    if (!found) return undefined;
    return {
      id: String(found.id),
      sourceId: String(found.source_id),
      imageOrder: Number(found.image_order),
      imageHash: String(found.image_hash),
      contentType: found.content_type as SourceImage["contentType"],
      byteLength: Number(found.byte_length),
      storagePath: String(found.storage_path),
      acquiredAt: String(found.acquired_at)
    };
  }

  setOcrRegionReview(
    cardId: string,
    regionId: string,
    humanVerified: boolean,
    correctedText?: string
  ): void {
    const result = this.database.prepare(`
      UPDATE ocr_regions
      SET human_verified = ?, corrected_text = ?
      WHERE id = ?
        AND image_id IN (
          SELECT si.id
          FROM source_images si
          JOIN knowledge_cards kc ON kc.source_id = si.source_id
          WHERE kc.id = ? AND kc.status = 'draft'
        )
    `).run(
      humanVerified ? 1 : 0,
      correctedText?.trim() ? correctedText.trim() : null,
      regionId,
      cardId
    );
    if (Number(result.changes) !== 1) {
      throw new Error("OCR region was not found on an editable draft.");
    }
  }

  saveDraft(card: KnowledgeCard): void {
    this.transaction(() => this.insertDraft(card));
  }

  saveDraftSet(cards: KnowledgeCard[], reviewTask: ReviewTask): void {
    validatePersistedCardSet(cards);
    if (
      reviewTask.cards.length !== cards.length
      || reviewTask.sourceId !== cards[0]?.sourceId
      || reviewTask.cards.some((member) => !cards.some((card) => card.id === member.cardId))
    ) throw new Error("Review task membership must exactly match the related card set.");
    this.transaction(() => {
      for (const card of [...cards].sort((left, right) => Number(!!left.parentCardId) - Number(!!right.parentCardId))) {
        this.insertDraft(card);
      }
      this.database.prepare(`
        INSERT INTO review_tasks(id, source_id, generation_set_id, status, version, created_at, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        reviewTask.id, reviewTask.sourceId, reviewTask.generationSetId, reviewTask.status,
        reviewTask.version, reviewTask.createdAt, reviewTask.completedAt ?? null
      );
      const member = this.database.prepare(`
        INSERT INTO review_task_cards(review_task_id, card_id, decision, card_revision)
        VALUES (?, ?, ?, ?)
      `);
      for (const item of reviewTask.cards) {
        member.run(reviewTask.id, item.cardId, item.decision, item.cardRevision);
      }
    });
  }

  private insertDraft(card: KnowledgeCard): void {
      const sourceExists = !!this.database.prepare(
        "SELECT 1 FROM source_documents WHERE id = ?"
      ).get(card.sourceId);
      if (!sourceExists) {
        this.database.prepare(`
        INSERT INTO source_documents(
          id, source_url, canonical_url, title, author, raw_text, blocks_json,
          content_fingerprint, extracted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
        card.sourceId,
        card.source.sourceUrl,
        card.source.canonicalUrl,
        card.source.title,
        card.source.author ?? null,
        card.source.rawText,
        JSON.stringify(card.source.blocks),
        card.source.contentFingerprint,
        card.source.extractedAt
        );
        this.insertImagesAndOcr(card.sourceId, card.source);
        this.insertEvidenceBlocks(card.sourceId, card.source.evidenceBlocks ?? []);
        this.insertEvidence(card.sourceId, card.evidence);
      }
      this.database.prepare(`
        INSERT INTO knowledge_cards(
          id, source_id, status, index_status, created_at, reviewed_at, deleted_at, current_revision,
          card_type, parent_card_id, sibling_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        card.id,
        card.sourceId,
        card.status,
        card.indexStatus,
        card.createdAt,
        card.reviewedAt ?? null,
        card.deletedAt ?? null,
        card.revision,
        card.cardType,
        card.parentCardId ?? null,
        card.siblingOrder ?? null
      );
      this.insertVersion(card, "ai");
  }

  getReviewTask(id: string): ReviewTask | undefined {
    const task = row(this.database.prepare("SELECT * FROM review_tasks WHERE id = ?").get(id));
    return task ? this.hydrateReviewTask(task) : undefined;
  }

  getReviewTaskForCard(cardId: string): ReviewTask | undefined {
    const task = row(this.database.prepare(`
      SELECT rt.* FROM review_tasks rt
      JOIN review_task_cards rtc ON rtc.review_task_id = rt.id
      WHERE rtc.card_id = ?
    `).get(cardId));
    return task ? this.hydrateReviewTask(task) : undefined;
  }

  listReviewTasks(): ReviewTask[] {
    return rows(this.database.prepare(
      "SELECT * FROM review_tasks ORDER BY created_at DESC"
    ).all()).map((task) => this.hydrateReviewTask(task));
  }

  recordReviewDecision(event: CardReviewEvent): void {
    this.transaction(() => {
      this.insertReviewEvent(event);
      this.refreshReviewTask(event.reviewTaskId);
    });
  }

  private insertReviewEvent(event: CardReviewEvent): void {
    this.database.prepare(`
      INSERT INTO card_review_events(
        id, review_task_id, card_id, reviewer, decision, method, batch_action_id,
        prior_revision, new_revision, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      event.id, event.reviewTaskId, event.cardId, event.reviewer, event.decision,
      event.method, event.batchActionId ?? null, event.priorRevision, event.newRevision, event.createdAt
    );
    this.database.prepare(`
      UPDATE review_task_cards SET decision = ?, card_revision = ?
      WHERE review_task_id = ? AND card_id = ?
    `).run(event.decision, event.newRevision, event.reviewTaskId, event.cardId);
  }

  confirmCard(card: KnowledgeCard, event?: CardReviewEvent): void {
    this.transaction(() => {
      this.applyConfirmation(card);
      if (event) {
        this.insertReviewEvent(event);
        this.refreshReviewTask(event.reviewTaskId);
      }
    });
  }

  confirmCardsBatch(
    cards: KnowledgeCard[],
    events: CardReviewEvent[],
    reviewTaskId: string,
    expectedTaskVersion: number
  ): void {
    this.transaction(() => {
      const task = row(this.database.prepare(
        "SELECT version FROM review_tasks WHERE id = ?"
      ).get(reviewTaskId));
      if (!task || Number(task.version) !== expectedTaskVersion) throw new Error("stale_review_task");
      if (cards.length === 0 || cards.length !== events.length) throw new Error("invalid_batch");
      for (const card of cards) {
        const current = this.getCard(card.id);
        const member = row(this.database.prepare(`
          SELECT decision, card_revision FROM review_task_cards
          WHERE review_task_id = ? AND card_id = ?
        `).get(reviewTaskId, card.id));
        if (
          !current || current.status !== "draft" || current.revision !== card.revision - 1
          || !member || member.decision !== "pending"
          || Number(member.card_revision) !== current.revision
        ) throw new Error("stale_review_card");
        if (this.reviewExclusionReasons(current).length > 0) {
          throw new Error("card_requires_attention");
        }
      }
      for (const card of cards) this.applyConfirmation(card);
      for (const event of events) this.insertReviewEvent(event);
      this.refreshReviewTask(reviewTaskId);
    });
  }

  private applyConfirmation(card: KnowledgeCard): void {
    this.updateEvidenceBlocks(card.source.evidenceBlocks ?? []);
    this.insertVersion(card, "user");
    this.database.prepare(`
      UPDATE knowledge_cards
      SET status = 'confirmed', index_status = 'pending', reviewed_at = ?,
          current_revision = ?, deleted_at = NULL
      WHERE id = ?
    `).run(card.reviewedAt ?? now(), card.revision, card.id);
    this.database.prepare(`
      INSERT INTO indexing_outbox(card_id, status, attempt_count, last_error, updated_at)
      VALUES (?, 'pending', 0, NULL, ?)
      ON CONFLICT(card_id) DO UPDATE SET
        status = 'pending', last_error = NULL, updated_at = excluded.updated_at
    `).run(card.id, now());
  }

  listCardReviewEvents(cardId: string): CardReviewEvent[] {
    return rows(this.database.prepare(`
      SELECT * FROM card_review_events WHERE card_id = ? ORDER BY created_at, id
    `).all(cardId)).map((event) => ({
      id: String(event.id),
      reviewTaskId: String(event.review_task_id),
      cardId: String(event.card_id),
      reviewer: String(event.reviewer),
      decision: event.decision as CardReviewEvent["decision"],
      method: event.method as CardReviewEvent["method"],
      ...(event.batch_action_id ? { batchActionId: String(event.batch_action_id) } : {}),
      priorRevision: Number(event.prior_revision),
      newRevision: Number(event.new_revision),
      createdAt: String(event.created_at)
    }));
  }

  rejectCard(cardId: string, event: CardReviewEvent): void {
    this.transaction(() => {
      this.database.prepare(`
        UPDATE knowledge_cards SET status = 'failed', index_status = 'not_indexed'
        WHERE id = ? AND status = 'draft'
      `).run(cardId);
      this.insertReviewEvent(event);
      this.refreshReviewTask(event.reviewTaskId);
    });
  }

  getCard(id: string, includeDeleted = false): KnowledgeCard | undefined {
    const cardRow = row(this.database.prepare(`
      SELECT * FROM knowledge_cards
      WHERE id = ? ${includeDeleted ? "" : "AND status <> 'deleted'"}
    `).get(id));
    if (!cardRow) return undefined;
    return this.hydrateCard(cardRow);
  }

  getCardRevisions(cardId: string): CardRevisionSummary[] {
    return rows(this.database.prepare(`
      SELECT revision, title, created_by, created_at
      FROM card_versions
      WHERE card_id = ?
      ORDER BY revision DESC
    `).all(cardId)).map((item) => ({
      revision: Number(item.revision),
      title: String(item.title),
      createdBy: item.created_by as CardRevisionSummary["createdBy"],
      createdAt: String(item.created_at)
    }));
  }

  listCards(status?: KnowledgeCard["status"]): KnowledgeCard[] {
    const query = status
      ? "SELECT * FROM knowledge_cards WHERE status = ? ORDER BY created_at DESC"
      : "SELECT * FROM knowledge_cards WHERE status <> 'deleted' ORDER BY created_at DESC";
    const found = status
      ? rows(this.database.prepare(query).all(status))
      : rows(this.database.prepare(query).all());
    return found.map((item) => this.hydrateCard(item));
  }

  markFailed(cardId: string): void {
    this.database.prepare(
      "UPDATE knowledge_cards SET status = 'failed', index_status = 'not_indexed' WHERE id = ?"
    ).run(cardId);
  }

  softDelete(cardId: string, hierarchyAction?: "delete_set" | "detach_children"): void {
    this.transaction(() => {
      const childIds = rows(this.database.prepare(`
        SELECT id FROM knowledge_cards WHERE parent_card_id = ? AND status <> 'deleted'
      `).all(cardId)).map((item) => String(item.id));
      if (childIds.length > 0 && !hierarchyAction) throw new Error("parent_has_active_children");
      if (hierarchyAction === "detach_children") {
        this.database.prepare(`
          UPDATE knowledge_cards SET parent_card_id = NULL, sibling_order = NULL
          WHERE parent_card_id = ? AND status <> 'deleted'
        `).run(cardId);
      }
      const targets = hierarchyAction === "delete_set" ? [cardId, ...childIds] : [cardId];
      for (const target of targets) {
        this.database.prepare(
          "UPDATE knowledge_cards SET status = 'deleted', index_status = 'not_indexed', deleted_at = ? WHERE id = ?"
        ).run(now(), target);
        this.database.prepare("DELETE FROM card_search WHERE card_id = ?").run(target);
        this.database.prepare("DELETE FROM embeddings WHERE card_id = ?").run(target);
        this.database.prepare("DELETE FROM indexing_outbox WHERE card_id = ?").run(target);
      }
    });
  }

  saveEmbedding(cardId: string, model: string, vector: number[]): void {
    const card = this.getCard(cardId);
    if (!card || card.status !== "confirmed") {
      throw new Error("Only confirmed cards can be indexed");
    }
    const parentTitle = card.parentCardId
      ? this.getCard(card.parentCardId, true)?.title ?? ""
      : "";
    const searchablePoints = [
      card.cardType,
      parentTitle,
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
    this.transaction(() => {
      this.database.prepare(`
        INSERT INTO embeddings(card_id, model, vector_json, indexed_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(card_id, model) DO UPDATE SET
          vector_json = excluded.vector_json, indexed_at = excluded.indexed_at
      `).run(cardId, model, JSON.stringify(vector), now());
      this.database.prepare("DELETE FROM card_search WHERE card_id = ?").run(cardId);
      this.database.prepare(`
        INSERT INTO card_search(card_id, title, summary, knowledge_points, tags)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        cardId,
        card.title,
        card.oneSentenceSummary,
        searchablePoints,
        card.tags.join(" ")
      );
      this.database.prepare(
        "UPDATE knowledge_cards SET index_status = 'indexed' WHERE id = ?"
      ).run(cardId);
      this.database.prepare(`
        UPDATE indexing_outbox
        SET status = 'indexed', attempt_count = attempt_count + 1, last_error = NULL, updated_at = ?
        WHERE card_id = ?
      `).run(now(), cardId);
    });
  }

  markIndexStatus(cardId: string, status: KnowledgeCard["indexStatus"], error?: string): void {
    this.transaction(() => {
      this.database.prepare(
        "UPDATE knowledge_cards SET index_status = ? WHERE id = ?"
      ).run(status, cardId);
      const outboxStatus = status === "indexed" ? "indexed" : status === "failed" ? "failed" : "pending";
      this.database.prepare(`
        INSERT INTO indexing_outbox(card_id, status, attempt_count, last_error, updated_at)
        VALUES (?, ?, 1, ?, ?)
        ON CONFLICT(card_id) DO UPDATE SET
          status = excluded.status,
          attempt_count = indexing_outbox.attempt_count + 1,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at
      `).run(cardId, outboxStatus, error ?? null, now());
    });
  }

  listIndexableCards(): KnowledgeCard[] {
    return rows(this.database.prepare(`
      SELECT * FROM knowledge_cards
      WHERE status = 'confirmed' AND index_status IN ('pending','failed')
      ORDER BY created_at
    `).all()).map((item) => this.hydrateCard(item));
  }

  lexicalSearch(query: string, limit: number): Array<{ cardId: string; rank: number }> {
    const terms = query
      .normalize("NFKC")
      .split(/\s+/u)
      .map((term) => term.replaceAll('"', "").trim())
      .filter(Boolean);
    if (terms.length === 0) return [];
    const expression = terms.map((term) => `"${term}"`).join(" OR ");
    const found = rows(this.database.prepare(`
      SELECT card_id, bm25(card_search) AS score
      FROM card_search
      WHERE card_search MATCH ?
      ORDER BY score
      LIMIT ?
    `).all(expression, limit));
    return found.map((item, index) => ({ cardId: String(item.card_id), rank: index + 1 }));
  }

  listEmbeddings(model: string): Array<{ cardId: string; vector: number[] }> {
    return rows(this.database.prepare(`
      SELECT e.card_id, e.vector_json
      FROM embeddings e
      JOIN knowledge_cards c ON c.id = e.card_id
      WHERE e.model = ? AND c.status = 'confirmed' AND c.index_status = 'indexed'
    `).all(model)).map((item) => ({
      cardId: String(item.card_id),
      vector: JSON.parse(String(item.vector_json)) as number[]
    }));
  }

  searchCardByIds(cardIds: string[]): KnowledgeCard[] {
    if (cardIds.length === 0) return [];
    const placeholders = cardIds.map(() => "?").join(",");
    const found = rows(this.database.prepare(`
      SELECT * FROM knowledge_cards
      WHERE id IN (${placeholders}) AND status = 'confirmed' AND index_status = 'indexed'
    `).all(...cardIds));
    const mapped = new Map(found.map((item) => [String(item.id), this.hydrateCard(item)]));
    return cardIds.flatMap((id) => {
      const card = mapped.get(id);
      return card ? [card] : [];
    });
  }

  recordMetric(name: string, value: number, metadata: Record<string, unknown> = {}): void {
    this.database.prepare(`
      INSERT INTO telemetry_metrics(name, value, metadata_json, recorded_at)
      VALUES (?, ?, ?, ?)
    `).run(name, value, JSON.stringify(metadata), now());
  }

  getMetrics() {
    return rows(this.database.prepare(
      "SELECT name, value, metadata_json, recorded_at FROM telemetry_metrics ORDER BY id"
    ).all()).map((item) => ({
      name: String(item.name),
      value: Number(item.value),
      metadata: JSON.parse(String(item.metadata_json)) as Record<string, unknown>,
      recordedAt: String(item.recorded_at)
    }));
  }

  private insertEvidence(sourceId: string, evidence: EvidenceSpan[]) {
    const statement = this.database.prepare(`
      INSERT INTO evidence_spans(
        id, source_id, locator, quote, start_offset, end_offset,
        semantic_reliability, reliability_reason
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const span of evidence.filter((item) => item.evidenceType === "text")) {
      statement.run(
        span.id,
        sourceId,
        span.locator,
        span.quote,
        span.startOffset,
        span.endOffset,
        span.semanticReliability ?? null,
        span.reliabilityReason ?? null
      );
    }
  }

  private insertImagesAndOcr(sourceId: string, source: ExtractedContent) {
    const imageStatement = this.database.prepare(`
      INSERT INTO source_images(
        id, source_id, image_order, image_hash, content_type, byte_length, storage_path, acquired_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const image of source.images ?? []) {
      imageStatement.run(
        image.id,
        sourceId,
        image.imageOrder,
        image.imageHash,
        image.contentType,
        image.byteLength,
        image.storagePath,
        image.acquiredAt
      );
    }
    const runMap = new Map((source.ocrRuns ?? []).map((run) => [run.runId, run]));
    const runStatement = this.database.prepare(`
      INSERT INTO ocr_runs(
        id, image_id, provider, model, model_version, api_region, status, request_id,
        latency_ms, input_tokens, output_tokens, estimated_cost_cny, error_code,
        started_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const regionStatement = this.database.prepare(`
      INSERT INTO ocr_regions(
        id, ocr_run_id, image_id, image_order, image_hash, region_order, ocr_text,
        bounding_box_json, confidence, confidence_source, human_verified, corrected_text,
        ocr_provider, ocr_model, ocr_model_version, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const regionsByImage = new Map<string, OcrRegion[]>();
    for (const region of source.ocrRegions ?? []) {
      const existing = regionsByImage.get(region.imageId) ?? [];
      existing.push(region);
      regionsByImage.set(region.imageId, existing);
    }
    for (const run of runMap.values()) {
      const imageId = run.imageId;
      if (!(source.images ?? []).some((image) => image.id === imageId)) {
        throw new Error(`OCR run ${run.runId} references an unknown image`);
      }
      const timestamp = source.extractedAt;
      runStatement.run(
        run.runId,
        imageId,
        run.provider,
        run.model,
        run.modelVersion,
        run.apiRegion,
        run.outcome,
        run.requestId ?? null,
        run.latencyMs,
        run.inputTokens,
        run.outputTokens,
        run.estimatedCostCny,
        run.errorCode ?? null,
        timestamp,
        timestamp
      );
      for (const region of regionsByImage.get(imageId) ?? []) {
        regionStatement.run(
          region.id,
          run.runId,
          region.imageId,
          region.imageOrder,
          region.imageHash,
          region.regionOrder,
          region.ocrText,
          JSON.stringify(region.boundingBox),
          region.confidence,
          region.confidenceSource,
          region.humanVerified ? 1 : 0,
          region.correctedText ?? null,
          region.ocrProvider,
          region.ocrModel,
          region.ocrModelVersion,
          timestamp
        );
      }
    }
  }

  private insertEvidenceBlocks(sourceId: string, blocks: EvidenceBlock[]) {
    const blockStatement = this.database.prepare(`
      INSERT INTO evidence_blocks(
        id, source_id, image_id, image_order, image_hash, block_order, text, bounding_box_json,
        semantic_reliability, reliability_reason, assessment_provider, assessment_model,
        assessment_prompt_version, assessed_at, reviewed_text, reviewed_by, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const regionStatement = this.database.prepare(`
      INSERT INTO evidence_block_regions(evidence_block_id, region_id, region_order)
      VALUES (?, ?, ?)
    `);
    for (const block of blocks) {
      blockStatement.run(
        block.evidenceId, sourceId, block.imageId, block.imageOrder, block.imageHash,
        block.order, block.text, JSON.stringify(block.boundingBox),
        block.semanticReliability, block.reliabilityReason, block.assessmentProvider,
        block.assessmentModel, block.assessmentPromptVersion, block.assessedAt,
        block.reviewedText ?? null, block.reviewedBy ?? null, block.reviewedAt ?? null
      );
      for (const [index, region] of block.regions.entries()) {
        regionStatement.run(block.evidenceId, region.regionId, index);
      }
    }
  }

  private updateEvidenceBlocks(blocks: EvidenceBlock[]) {
    const update = this.database.prepare(`
      UPDATE evidence_blocks
      SET semantic_reliability = ?, reliability_reason = ?, assessment_provider = ?,
          assessment_model = ?, assessment_prompt_version = ?, assessed_at = ?,
          reviewed_text = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ?
    `);
    const revision = this.database.prepare(`
      INSERT OR IGNORE INTO evidence_block_revisions(
        evidence_block_id, reviewed_text, reviewed_by, reviewed_at
      ) VALUES (?, ?, ?, ?)
    `);
    for (const block of blocks) {
      const result = update.run(
        block.semanticReliability,
        block.reliabilityReason,
        block.assessmentProvider,
        block.assessmentModel,
        block.assessmentPromptVersion,
        block.assessedAt,
        block.reviewedText ?? null,
        block.reviewedBy ?? null,
        block.reviewedAt ?? null,
        block.evidenceId
      );
      if (Number(result.changes) !== 1) {
        throw new Error(`Evidence Block ${block.evidenceId} was not found.`);
      }
      if (block.reviewedText && block.reviewedBy && block.reviewedAt) {
        revision.run(block.evidenceId, block.reviewedText, block.reviewedBy, block.reviewedAt);
      }
    }
  }

  private insertVersion(card: KnowledgeCard, createdBy: "ai" | "user") {
    this.database.prepare(`
      INSERT INTO card_versions(
        card_id, revision, title, one_sentence_summary, category, tags_json,
        generation_json, created_at, created_by, structured_sections_json,
        question_text, answer_text, answer_status, question_evidence_ids_json,
        answer_evidence_ids_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      card.id,
      card.revision,
      card.title,
      card.oneSentenceSummary,
      card.category,
      JSON.stringify(card.tags),
      JSON.stringify(card.generation),
      now(),
      createdBy,
      JSON.stringify(card.structuredSections),
      card.question ?? null,
      card.answer ?? null,
      card.answerStatus ?? null,
      JSON.stringify(card.questionEvidenceIds),
      JSON.stringify(card.answerEvidenceIds)
    );
    const pointStatement = this.database.prepare(`
      INSERT INTO knowledge_points(id, card_id, revision, statement, grounding_status)
      VALUES (?, ?, ?, ?, ?)
    `);
    const textLinkStatement = this.database.prepare(`
      INSERT INTO point_evidence(point_id, evidence_id) VALUES (?, ?)
    `);
    const imageLinkStatement = this.database.prepare(`
      INSERT INTO point_image_evidence(point_id, region_id) VALUES (?, ?)
    `);
    const blockLinkStatement = this.database.prepare(`
      INSERT INTO point_block_evidence(point_id, evidence_block_id) VALUES (?, ?)
    `);
    const evidenceMap = new Map(card.evidence.map((item) => [item.id, item]));
    for (const point of card.knowledgePoints) {
      pointStatement.run(point.id, card.id, card.revision, point.statement, point.groundingStatus);
      for (const evidenceId of point.evidenceIds) {
        if (evidenceMap.get(evidenceId)?.regionIds?.length) {
          blockLinkStatement.run(point.id, evidenceId);
        } else if (evidenceMap.get(evidenceId)?.evidenceType === "image") {
          imageLinkStatement.run(point.id, evidenceId);
        } else {
          textLinkStatement.run(point.id, evidenceId);
        }
      }
    }
    const suggestionStatement = this.database.prepare(
      "INSERT INTO ai_suggestions(card_id, revision, suggestion) VALUES (?, ?, ?)"
    );
    for (const suggestion of card.aiSuggestions) {
      suggestionStatement.run(card.id, card.revision, suggestion);
    }
    const noteStatement = this.database.prepare(
      "INSERT INTO user_notes(card_id, revision, note) VALUES (?, ?, ?)"
    );
    for (const note of card.userNotes) {
      noteStatement.run(card.id, card.revision, note);
    }
  }

  private hydrateCard(cardRow: Row): KnowledgeCard {
    const cardId = String(cardRow.id);
    const revision = Number(cardRow.current_revision);
    const version = row(this.database.prepare(`
      SELECT * FROM card_versions WHERE card_id = ? AND revision = ?
    `).get(cardId, revision));
    if (!version) throw new Error(`Missing card version for ${cardId}`);
    const sourceRow = row(this.database.prepare(
      "SELECT * FROM source_documents WHERE id = ?"
    ).get(String(cardRow.source_id)));
    if (!sourceRow) throw new Error(`Missing source for ${cardId}`);
    const source: ExtractedContent = {
      sourceUrl: String(sourceRow.source_url),
      canonicalUrl: String(sourceRow.canonical_url),
      title: String(sourceRow.title),
      ...(sourceRow.author ? { author: String(sourceRow.author) } : {}),
      blocks: JSON.parse(String(sourceRow.blocks_json)) as ExtractedContent["blocks"],
      rawText: String(sourceRow.raw_text),
      contentFingerprint: String(sourceRow.content_fingerprint),
      extractedAt: String(sourceRow.extracted_at)
    };
    const images = rows(this.database.prepare(`
      SELECT * FROM source_images WHERE source_id = ? ORDER BY image_order
    `).all(String(cardRow.source_id))).map((item): SourceImage => ({
      id: String(item.id),
      sourceId: String(item.source_id),
      imageOrder: Number(item.image_order),
      imageHash: String(item.image_hash),
      contentType: item.content_type as SourceImage["contentType"],
      byteLength: Number(item.byte_length),
      storagePath: String(item.storage_path),
      acquiredAt: String(item.acquired_at)
    }));
    const ocrRegions = rows(this.database.prepare(`
      SELECT * FROM ocr_regions
      WHERE image_id IN (SELECT id FROM source_images WHERE source_id = ?)
      ORDER BY image_order, region_order
    `).all(String(cardRow.source_id))).map((item): OcrRegion => ({
      id: String(item.id),
      imageId: String(item.image_id),
      imageOrder: Number(item.image_order),
      imageHash: String(item.image_hash),
      regionOrder: Number(item.region_order),
      ocrText: String(item.ocr_text),
      boundingBox: JSON.parse(String(item.bounding_box_json)) as OcrRegion["boundingBox"],
      confidence: item.confidence === null ? null : Number(item.confidence),
      confidenceSource: item.confidence_source as OcrRegion["confidenceSource"],
      humanVerified: Number(item.human_verified) === 1,
      ...(item.corrected_text ? { correctedText: String(item.corrected_text) } : {}),
      ocrProvider: String(item.ocr_provider),
      ocrModel: String(item.ocr_model),
      ocrModelVersion: String(item.ocr_model_version)
    }));
    const ocrRuns = rows(this.database.prepare(`
      SELECT * FROM ocr_runs
      WHERE image_id IN (SELECT id FROM source_images WHERE source_id = ?)
      ORDER BY completed_at
    `).all(String(cardRow.source_id))).map((item): OcrCallMetadata => ({
      runId: String(item.id),
      imageId: String(item.image_id),
      provider: String(item.provider),
      model: String(item.model),
      modelVersion: String(item.model_version),
      apiRegion: String(item.api_region),
      latencyMs: Number(item.latency_ms),
      inputTokens: Number(item.input_tokens),
      outputTokens: Number(item.output_tokens),
      estimatedCostCny: item.estimated_cost_cny === null ? null : Number(item.estimated_cost_cny),
      outcome: item.status as OcrCallMetadata["outcome"],
      ...(item.request_id ? { requestId: String(item.request_id) } : {}),
      ...(item.error_code ? { errorCode: String(item.error_code) } : {})
    }));
    if (images.length > 0) source.images = images;
    if (ocrRegions.length > 0) source.ocrRegions = ocrRegions;
    if (ocrRuns.length > 0) source.ocrRuns = ocrRuns;
    const evidenceBlocks = rows(this.database.prepare(`
      SELECT * FROM evidence_blocks WHERE source_id = ? ORDER BY block_order
    `).all(String(cardRow.source_id))).map((item): EvidenceBlock => ({
      evidenceId: String(item.id),
      imageId: String(item.image_id),
      imageOrder: Number(item.image_order),
      imageHash: String(item.image_hash),
      order: Number(item.block_order),
      text: String(item.text),
      ...(item.reviewed_text ? { reviewedText: String(item.reviewed_text) } : {}),
      ...(item.reviewed_by ? { reviewedBy: String(item.reviewed_by) } : {}),
      ...(item.reviewed_at ? { reviewedAt: String(item.reviewed_at) } : {}),
      semanticReliability: item.semantic_reliability as EvidenceBlock["semanticReliability"],
      reliabilityReason: String(item.reliability_reason),
      assessmentProvider: String(item.assessment_provider),
      assessmentModel: String(item.assessment_model),
      assessmentPromptVersion: String(item.assessment_prompt_version),
      assessedAt: String(item.assessed_at),
      boundingBox: JSON.parse(String(item.bounding_box_json)) as EvidenceBlock["boundingBox"],
      regions: rows(this.database.prepare(`
        SELECT r.* FROM ocr_regions r
        JOIN evidence_block_regions ebr ON ebr.region_id = r.id
        WHERE ebr.evidence_block_id = ? ORDER BY ebr.region_order
      `).all(String(item.id))).map((region) => ({
        regionId: String(region.id),
        regionOrder: Number(region.region_order),
        text: String(region.corrected_text ?? region.ocr_text),
        boundingBox: JSON.parse(String(region.bounding_box_json)) as EvidenceBlock["boundingBox"]
      }))
    }));
    if (evidenceBlocks.length > 0) source.evidenceBlocks = evidenceBlocks;
    const evidence = rows(this.database.prepare(`
      SELECT id, locator, quote, start_offset, end_offset,
             semantic_reliability, reliability_reason
      FROM evidence_spans WHERE source_id = ? ORDER BY start_offset
    `).all(String(cardRow.source_id))).map((item): EvidenceSpan => ({
      id: String(item.id),
      evidenceType: "text",
      locator: String(item.locator),
      quote: String(item.quote),
      startOffset: Number(item.start_offset),
      endOffset: Number(item.end_offset),
      ...(item.semantic_reliability
        ? {
            semanticReliability: item.semantic_reliability as NonNullable<
              EvidenceSpan["semanticReliability"]
            >
          }
        : {}),
      ...(item.reliability_reason ? { reliabilityReason: String(item.reliability_reason) } : {})
    }));
    evidence.push(...ocrRegions.map((region): EvidenceSpan => ({
      id: region.id,
      evidenceType: "image",
      locator: `image-${String(region.imageOrder + 1).padStart(4, "0")}:region-${String(region.regionOrder + 1).padStart(4, "0")}`,
      quote: region.correctedText ?? region.ocrText,
      startOffset: 0,
      endOffset: (region.correctedText ?? region.ocrText).length,
      imageId: region.imageId,
      imageOrder: region.imageOrder,
      imageHash: region.imageHash,
      boundingBox: region.boundingBox,
      confidence: region.confidence,
      confidenceSource: region.confidenceSource,
      humanVerified: region.humanVerified,
      ocrProvider: region.ocrProvider,
      ocrModel: region.ocrModel,
      ocrModelVersion: region.ocrModelVersion
    })));
    evidence.unshift(...evidenceBlocks.map((block): EvidenceSpan => {
      const effectiveText = block.reviewedText ?? block.text;
      return {
      id: block.evidenceId,
      evidenceType: "image",
      locator: `image-${String(block.imageOrder + 1).padStart(4, "0")}:block-${String(block.order + 1).padStart(4, "0")}`,
      quote: effectiveText,
      originalQuote: block.text,
      ...(block.reviewedText ? { reviewedText: block.reviewedText } : {}),
      ...(block.reviewedBy ? { reviewedBy: block.reviewedBy } : {}),
      ...(block.reviewedAt ? { reviewedAt: block.reviewedAt } : {}),
      startOffset: 0,
      endOffset: effectiveText.length,
      imageId: block.imageId,
      imageOrder: block.imageOrder,
      imageHash: block.imageHash,
      boundingBox: block.boundingBox,
      confidence: null,
      confidenceSource: "unavailable",
      humanVerified: block.regions.every((blockRegion) =>
        ocrRegions.find((region) => region.id === blockRegion.regionId)?.humanVerified === true
      ),
      ocrProvider: ocrRegions.find((region) => region.id === block.regions[0]?.regionId)?.ocrProvider ?? "unknown",
      ocrModel: ocrRegions.find((region) => region.id === block.regions[0]?.regionId)?.ocrModel ?? "unknown",
      ocrModelVersion: ocrRegions.find((region) => region.id === block.regions[0]?.regionId)?.ocrModelVersion ?? "unknown",
      regionIds: block.regions.map((region) => region.regionId),
      semanticReliability: block.semanticReliability,
      reliabilityReason: block.reliabilityReason,
      assessmentProvider: block.assessmentProvider,
      assessmentModel: block.assessmentModel,
      assessmentPromptVersion: block.assessmentPromptVersion,
      assessedAt: block.assessedAt
      };
    }));
    const points = rows(this.database.prepare(`
      SELECT * FROM knowledge_points WHERE card_id = ? AND revision = ? ORDER BY rowid
    `).all(cardId, revision)).map((item): GroundedKnowledgePoint => ({
      id: String(item.id),
      statement: String(item.statement),
      groundingStatus: item.grounding_status as GroundedKnowledgePoint["groundingStatus"],
      evidenceIds: [
        ...rows(this.database.prepare(
        "SELECT evidence_id FROM point_evidence WHERE point_id = ?"
        ).all(String(item.id))).map((link) => String(link.evidence_id)),
        ...rows(this.database.prepare(
          "SELECT region_id FROM point_image_evidence WHERE point_id = ?"
        ).all(String(item.id))).map((link) => String(link.region_id)),
        ...rows(this.database.prepare(
          "SELECT evidence_block_id FROM point_block_evidence WHERE point_id = ?"
        ).all(String(item.id))).map((link) => String(link.evidence_block_id))
      ]
    }));
    const suggestions = rows(this.database.prepare(`
      SELECT suggestion FROM ai_suggestions WHERE card_id = ? AND revision = ? ORDER BY id
    `).all(cardId, revision)).map((item) => String(item.suggestion));
    const notes = rows(this.database.prepare(`
      SELECT note FROM user_notes WHERE card_id = ? AND revision = ? ORDER BY id
    `).all(cardId, revision)).map((item) => String(item.note));
    const generation = JSON.parse(String(version.generation_json)) as GenerationMetadata;
    return {
      id: cardId,
      sourceId: String(cardRow.source_id),
      status: cardRow.status as KnowledgeCard["status"],
      indexStatus: cardRow.index_status as KnowledgeCard["indexStatus"],
      cardType: cardRow.card_type as KnowledgeCard["cardType"],
      ...(cardRow.parent_card_id ? { parentCardId: String(cardRow.parent_card_id) } : {}),
      ...(cardRow.sibling_order !== null && cardRow.sibling_order !== undefined
        ? { siblingOrder: Number(cardRow.sibling_order) }
        : {}),
      title: String(version.title),
      oneSentenceSummary: String(version.one_sentence_summary),
      category: String(version.category),
      tags: JSON.parse(String(version.tags_json)) as string[],
      structuredSections: JSON.parse(String(version.structured_sections_json ?? "[]")) as KnowledgeCard["structuredSections"],
      ...(version.question_text ? { question: String(version.question_text) } : {}),
      ...(version.answer_text ? { answer: String(version.answer_text) } : {}),
      ...(version.answer_status
        ? { answerStatus: version.answer_status as NonNullable<KnowledgeCard["answerStatus"]> }
        : {}),
      questionEvidenceIds: JSON.parse(String(version.question_evidence_ids_json ?? "[]")) as string[],
      answerEvidenceIds: JSON.parse(String(version.answer_evidence_ids_json ?? "[]")) as string[],
      knowledgePoints: points,
      aiSuggestions: suggestions,
      userNotes: notes,
      evidence,
      source,
      generation,
      createdAt: String(cardRow.created_at),
      ...(cardRow.reviewed_at ? { reviewedAt: String(cardRow.reviewed_at) } : {}),
      ...(cardRow.deleted_at ? { deletedAt: String(cardRow.deleted_at) } : {}),
      revision
    };
  }

  private hydrateReviewTask(task: Row): ReviewTask {
    const members = rows(this.database.prepare(`
      SELECT rtc.*, kc.current_revision
      FROM review_task_cards rtc
      JOIN knowledge_cards kc ON kc.id = rtc.card_id
      WHERE rtc.review_task_id = ?
      ORDER BY kc.parent_card_id IS NOT NULL, kc.sibling_order, kc.created_at
    `).all(String(task.id)));
    return {
      id: String(task.id),
      sourceId: String(task.source_id),
      generationSetId: String(task.generation_set_id),
      status: task.status as ReviewTask["status"],
      version: Number(task.version),
      cards: members.map((member) => {
        const card = this.getCard(String(member.card_id), true)!;
        const exclusionReasons = this.reviewExclusionReasons(card);
        return {
          cardId: String(member.card_id),
          decision: member.decision as ReviewTask["cards"][number]["decision"],
          eligible: exclusionReasons.length === 0 && card.status === "draft",
          exclusionReasons,
          cardRevision: Number(member.card_revision)
        };
      }),
      createdAt: String(task.created_at),
      ...(task.completed_at ? { completedAt: String(task.completed_at) } : {})
    };
  }

  private refreshReviewTask(id: string): void {
    const pending = Number(row(this.database.prepare(`
      SELECT COUNT(*) AS count FROM review_task_cards
      WHERE review_task_id = ? AND decision = 'pending'
    `).get(id))?.count ?? 0);
    this.database.prepare(`
      UPDATE review_tasks
      SET status = ?, version = version + 1, completed_at = ?
      WHERE id = ?
    `).run(pending === 0 ? "completed" : "in_progress", pending === 0 ? now() : null, id);
  }

  private reviewExclusionReasons(card: KnowledgeCard): string[] {
    const reasons: string[] = [];
    const referencedIds = new Set([
      ...card.knowledgePoints.flatMap((point) => point.evidenceIds),
      ...card.structuredSections.flatMap((section) => section.evidenceIds),
      ...card.questionEvidenceIds,
      ...card.answerEvidenceIds
    ]);
    const availableIds = new Set(card.evidence.map((item) => item.id));
    if ([...referencedIds].some((id) => !availableIds.has(id))) {
      reasons.push("invalid_evidence_reference");
    }
    for (const item of card.evidence) {
      if (
        referencedIds.has(item.id)
        && (item.semanticReliability === "low" || item.semanticReliability === "unknown")
      ) reasons.push(`evidence_reliability:${item.id}`);
    }
    if (card.cardType === "question" && (
      !card.question?.trim() || Boolean(card.answer) || card.answerStatus !== "not_provided"
    )) reasons.push("invalid_question_contract");
    if (card.cardType === "qa" && (
      !card.question?.trim() || !card.answer?.trim()
      || card.answerStatus !== "source_provided"
      || card.questionEvidenceIds.length === 0
      || card.answerEvidenceIds.length === 0
    )) reasons.push("missing_source_answer");
    if (card.parentCardId) {
      const parent = this.getCard(card.parentCardId, true);
      if (!parent || parent.status === "deleted") reasons.push("invalid_parent");
      else if (parent.sourceId !== card.sourceId) reasons.push("cross_source_parent");
      else if (
        (parent.cardType === "framework" && card.cardType !== "step")
        || (parent.cardType === "collection" && !["question", "qa"].includes(card.cardType))
      ) reasons.push("invalid_hierarchy");
    } else if (["step", "question", "qa"].includes(card.cardType)) {
      reasons.push("missing_parent");
    }
    return [...new Set(reasons)];
  }

  private transaction<T>(operation: () => T): T {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const result = operation();
      this.database.exec("COMMIT");
      return result;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}
