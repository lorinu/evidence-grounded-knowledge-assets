import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, SqliteKnowledgeRepository } from "../src/infrastructure/database.js";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("task-oriented schema migration", () => {
  it("upgrades a historical flat card as legacy and supports the scoped rollback", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "knowledge-migration-"));
    temporaryDirectories.push(directory);
    const databasePath = path.join(directory, "historical.sqlite");
    const historical = new DatabaseSync(databasePath);
    for (const version of ["001_initial", "002_ocr_evidence", "003_workflow_progress", "004_evidence_blocks", "005_integrated_evidence_review"]) {
      historical.exec(fs.readFileSync(`migrations/${version}.sql`, "utf8"));
      historical.prepare(
        "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)"
      ).run(version, "2026-07-29T00:00:00.000Z");
    }
    historical.prepare(`
      INSERT INTO source_documents(
        id, source_url, canonical_url, title, author, raw_text, blocks_json,
        content_fingerprint, extracted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "source-legacy",
      "https://www.xiaohongshu.com/explore/legacy",
      "https://www.xiaohongshu.com/explore/legacy",
      "Historical source",
      null,
      "Historical flat knowledge.",
      "[]",
      "legacy-fingerprint",
      "2026-07-29T00:00:00.000Z"
    );
    historical.prepare(`
      INSERT INTO knowledge_cards(
        id, source_id, status, index_status, created_at, current_revision
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run("card-legacy", "source-legacy", "confirmed", "not_indexed", "2026-07-29T00:00:00.000Z", 1);
    historical.prepare(`
      INSERT INTO card_versions(
        card_id, revision, title, one_sentence_summary, category, tags_json,
        generation_json, created_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "card-legacy",
      1,
      "Historical flat card",
      "A card created before typed structures.",
      "Legacy",
      "[]",
      JSON.stringify({
        provider: "historical",
        model: "historical",
        promptVersion: "grounded-card-v1",
        schemaVersion: "knowledge-cards-v4",
        latencyMs: 0,
        generatedAt: "2026-07-29T00:00:00.000Z"
      }),
      "2026-07-29T00:00:00.000Z",
      "ai"
    );
    historical.close();

    const upgraded = openDatabase(databasePath);
    const repository = new SqliteKnowledgeRepository(upgraded);
    expect(repository.getCard("card-legacy")).toMatchObject({
      cardType: "legacy",
      structuredSections: [],
      questionEvidenceIds: [],
      answerEvidenceIds: []
    });
    repository.close();

    const rollback = new DatabaseSync(databasePath);
    rollback.exec(fs.readFileSync("migrations/007_text_evidence_reliability.down.sql", "utf8"));
    rollback.exec(fs.readFileSync("migrations/006_task_oriented_knowledge.down.sql", "utf8"));
    const cardColumns = rollback.prepare("PRAGMA table_info(knowledge_cards)").all()
      .map((column) => String((column as { name: unknown }).name));
    const versionColumns = rollback.prepare("PRAGMA table_info(card_versions)").all()
      .map((column) => String((column as { name: unknown }).name));
    expect(cardColumns).not.toContain("card_type");
    expect(versionColumns).not.toContain("answer_status");
    expect(rollback.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'review_tasks'"
    ).get()).toBeUndefined();
    rollback.close();
  });
});
