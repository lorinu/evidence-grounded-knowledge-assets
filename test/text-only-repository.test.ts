import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import { SqliteTextOnlyRunRepository } from "../src/infrastructure/text-only-run-repository.js";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

describe("isolated text-only persistence", () => {
  it("commits classification before generation and preserves it after failure", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "text-card-run-"));
    directories.push(directory);
    const database = openDatabase(path.join(directory, "knowledge.sqlite"));
    const repository = new SqliteTextOnlyRunRepository(database);
    repository.create({
      id: "text-run-1",
      sourceUrl: "https://www.xiaohongshu.com/explore/abc123",
      status: "queued",
      stage: "queued",
      startedAt: "2026-08-01T00:00:00.000Z"
    });
    repository.updateStage("text-run-1", "classifying");
    repository.saveClassification("text-run-1", {
      type: "knowledge",
      confidence: 0.92,
      reason: "主要目的为解释可复用方法。",
      source: "llm",
      provider: "fake",
      model: "fake-text-only-v1",
      promptVersion: "text-classifier-v1",
      classifiedAt: "2026-08-01T00:00:01.000Z"
    });
    expect(repository.get("text-run-1")).toMatchObject({ stage: "classifying", classification: { type: "knowledge" } });
    repository.updateStage("text-run-1", "generating");
    repository.markFailed("text-run-1", "invalid_model_output", "生成结果未通过结构校验。");
    expect(repository.get("text-run-1")).toMatchObject({
      status: "failed",
      classification: { type: "knowledge", confidence: 0.92 }
    });
    database.close();
  });

  it("persists only safe source identity and leaves legacy tables untouched", () => {
    const database = openDatabase(":memory:");
    const repository = new SqliteTextOnlyRunRepository(database);
    const legacyTables = ["workflow_runs", "source_documents", "source_images", "ocr_runs", "ocr_regions", "evidence_blocks", "review_tasks"];
    const before = Object.fromEntries(legacyTables.map((table) => [
      table,
      Number((database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count)
    ]));
    repository.create({
      id: "text-run-2",
      sourceUrl: "https://www.xiaohongshu.com/explore/abc123",
      status: "queued",
      stage: "queued",
      startedAt: "2026-08-01T00:00:00.000Z"
    });
    const serialized = JSON.stringify(repository.get("text-run-2"));
    expect(serialized).not.toContain("xsec_token");
    expect(serialized).not.toContain("?");
    expect(serialized).not.toMatch(/ocr|image|html/iu);
    for (const table of legacyTables) {
      const after = Number((database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count);
      expect(after, table).toBe(before[table]);
    }
    database.exec(fs.readFileSync("migrations/008_text_only_card_runs.down.sql", "utf8"));
    expect(database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='text_card_runs'").get())
      .toBeUndefined();
    for (const table of legacyTables) {
      expect(database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)).toBeTruthy();
    }
    database.close();
  });
});
