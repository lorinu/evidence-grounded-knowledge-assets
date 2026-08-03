import { DatabaseSync } from "node:sqlite";
import type { TextOnlyRunRepository } from "../domain/text-only-ports.js";
import type {
  TextOnlyClassification,
  TextOnlyExtraction,
  TextOnlyGeneratedResult,
  TextOnlyRun,
  TextOnlyRunStage
} from "../domain/text-only-card.js";

type Row = Record<string, unknown>;

export class SqliteTextOnlyRunRepository implements TextOnlyRunRepository {
  constructor(private readonly database: DatabaseSync) {}

  create(run: TextOnlyRun): void {
    this.database.prepare(`
      INSERT INTO text_card_runs(id, source_url, status, stage, started_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(run.id, run.sourceUrl, run.status, run.stage, run.startedAt);
  }

  get(id: string): TextOnlyRun | undefined {
    const found = this.database.prepare("SELECT * FROM text_card_runs WHERE id = ?").get(id) as Row | undefined;
    if (!found) return undefined;
    const extraction = found.body_text && found.title && found.canonical_url && found.extracted_at
      ? {
          title: String(found.title),
          body: String(found.body_text),
          sourceUrl: String(found.source_url),
          canonicalUrl: String(found.canonical_url),
          extractedAt: String(found.extracted_at),
          diagnostics: JSON.parse(String(found.extraction_diagnostics_json ?? "{}")) as TextOnlyExtraction["diagnostics"]
        }
      : undefined;
    const classification = found.classification_json && found.classification_source
      ? {
          ...(JSON.parse(String(found.classification_json)) as Pick<TextOnlyClassification, "type" | "confidence" | "reason">),
          source: found.classification_source as TextOnlyClassification["source"],
          provider: String(found.classification_provider),
          model: String(found.classification_model),
          promptVersion: String(found.classification_prompt_version),
          classifiedAt: String(found.classified_at)
        }
      : undefined;
    return {
      id: String(found.id),
      sourceUrl: String(found.source_url),
      status: found.status as TextOnlyRun["status"],
      stage: found.stage as TextOnlyRun["stage"],
      ...(extraction ? { extraction } : {}),
      ...(classification ? { classification } : {}),
      ...(found.template_type ? { templateType: found.template_type as NonNullable<TextOnlyRun["templateType"]> } : {}),
      ...(found.template_version ? { templateVersion: String(found.template_version) } : {}),
      ...(found.result_json
        ? { result: JSON.parse(String(found.result_json)) as TextOnlyGeneratedResult }
        : {}),
      ...(found.failure_code ? { failureCode: String(found.failure_code) } : {}),
      ...(found.failure_reason ? { failureReason: String(found.failure_reason) } : {}),
      startedAt: String(found.started_at),
      ...(found.classified_at ? { classifiedAt: String(found.classified_at) } : {}),
      ...(found.completed_at ? { completedAt: String(found.completed_at) } : {})
    };
  }

  updateStage(id: string, stage: TextOnlyRunStage): TextOnlyRun {
    this.database.prepare(`
      UPDATE text_card_runs SET status = 'processing', stage = ?, failure_code = NULL, failure_reason = NULL
      WHERE id = ?
    `).run(stage, id);
    return this.required(id);
  }

  saveExtraction(id: string, extraction: TextOnlyExtraction): TextOnlyRun {
    this.database.prepare(`
      UPDATE text_card_runs
      SET title = ?, body_text = ?, source_url = ?, canonical_url = ?, extraction_diagnostics_json = ?,
          extracted_at = ?
      WHERE id = ?
    `).run(
      extraction.title,
      extraction.body,
      extraction.sourceUrl,
      extraction.canonicalUrl,
      JSON.stringify(extraction.diagnostics),
      extraction.extractedAt,
      id
    );
    return this.required(id);
  }

  saveClassification(id: string, classification: TextOnlyClassification): TextOnlyRun {
    this.database.prepare(`
      UPDATE text_card_runs
      SET classification_json = ?, classification_source = ?, classification_provider = ?,
          classification_model = ?, classification_prompt_version = ?, classified_at = ?
      WHERE id = ?
    `).run(
      JSON.stringify({
        type: classification.type,
        confidence: classification.confidence,
        reason: classification.reason
      }),
      classification.source,
      classification.provider,
      classification.model,
      classification.promptVersion,
      classification.classifiedAt,
      id
    );
    return this.required(id);
  }

  complete(id: string, result: TextOnlyGeneratedResult): TextOnlyRun {
    const completedAt = new Date().toISOString();
    this.database.prepare(`
      UPDATE text_card_runs
      SET status = 'completed', stage = 'completed', template_type = ?, template_version = ?,
          result_json = ?, failure_code = NULL, failure_reason = NULL, completed_at = ?
      WHERE id = ?
    `).run(result.templateType, result.templateVersion, JSON.stringify(result), completedAt, id);
    return this.required(id);
  }

  markUnsupported(id: string, reason: string): TextOnlyRun {
    const completedAt = new Date().toISOString();
    this.database.prepare(`
      UPDATE text_card_runs
      SET status = 'unsupported', stage = 'unsupported', failure_code = 'unsupported',
          failure_reason = ?, completed_at = ?
      WHERE id = ?
    `).run(reason, completedAt, id);
    return this.required(id);
  }

  markFailed(id: string, code: string, reason: string): TextOnlyRun {
    const completedAt = new Date().toISOString();
    this.database.prepare(`
      UPDATE text_card_runs
      SET status = 'failed', stage = 'failed', failure_code = ?, failure_reason = ?, completed_at = ?
      WHERE id = ?
    `).run(code, reason, completedAt, id);
    return this.required(id);
  }

  private required(id: string): TextOnlyRun {
    const run = this.get(id);
    if (!run) throw new Error(`Unknown text-only run: ${id}`);
    return run;
  }
}
