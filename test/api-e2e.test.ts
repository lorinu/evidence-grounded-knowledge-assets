import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Writable } from "node:stream";
import { createApp } from "../src/api/app.js";
import type { ContentExtractor } from "../src/domain/ports.js";
import { createHarness, sourceFixture } from "./helpers.js";

let app: FastifyInstance | undefined;

afterEach(async () => {
  if (app) await app.close();
  app = undefined;
});

describe("HTTP MVP flow", () => {
  it("accepts complete share text while keeping tokens out of persistence and logs", async () => {
    const token = "synthetic-private-token";
    const acquisitionUrl = "https://www.xiaohongshu.com/discovery/item/6a50e92d0000000011011b9b"
      + `?source=webshare&xsec_token=${token}=&xsec_source=pc_share`;
    const shareText = `70 【RAG 面试题 - 小红书】 😆 share-code 😆 ${acquisitionUrl}`;
    let receivedUrl = "";
    const extractor: ContentExtractor = {
      async extract(url) {
        receivedUrl = url;
        return {
          ...sourceFixture(),
          sourceUrl: url,
          canonicalUrl: `https://www.xiaohongshu.com/explore/6a50e92d0000000011011b9b?xsec_token=${token}`
        };
      }
    };
    let logs = "";
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logs += chunk.toString();
        callback();
      }
    });
    const harness = createHarness({ extractor });
    app = await createApp({
      config: harness.config,
      repository: harness.repository,
      extractor: harness.extractor,
      ocrProvider: harness.ocrProvider,
      generator: harness.generator,
      embeddingProvider: harness.embeddingProvider,
      retrievalService: harness.retrieval,
      logStream
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/ingestions",
      payload: { url: shareText }
    });

    expect(response.statusCode).toBe(201);
    expect(receivedUrl).toBe(acquisitionUrl);
    const run = response.json<{ id: string; cardId: string; sourceUrl: string }>();
    expect(run.sourceUrl).toBe(
      "https://www.xiaohongshu.com/discovery/item/6a50e92d0000000011011b9b"
    );
    const persistedRun = harness.repository.getRun(run.id);
    const card = harness.service.getCard(run.cardId);
    const persisted = JSON.stringify({
      run: persistedRun,
      source: card?.source,
      metrics: harness.repository.getMetrics()
    });
    expect(card?.source.sourceUrl).not.toContain("?");
    expect(card?.source.canonicalUrl)
      .toBe("https://www.xiaohongshu.com/explore/6a50e92d0000000011011b9b");
    expect(persisted).not.toContain(token);
    expect(persisted).not.toContain("share-code");
    expect(logs).not.toContain(token);
    expect(logs).not.toContain("share-code");
    harness.repository.close();
  });

  it.each([
    {
      input: "没有链接",
      code: "source_url_missing"
    },
    {
      input: "https://example.com/not-supported",
      code: "unsupported_source"
    },
    {
      input: "https://www.xiaohongshu.com/explore/one https://xhslink.com/two",
      code: "multiple_supported_sources"
    }
  ])("returns the classified $code error without echoing input", async ({ input, code }) => {
    const harness = createHarness();
    app = await createApp({
      config: harness.config,
      repository: harness.repository,
      extractor: harness.extractor,
      ocrProvider: harness.ocrProvider,
      generator: harness.generator,
      embeddingProvider: harness.embeddingProvider,
      retrievalService: harness.retrieval
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/ingestions",
      payload: { url: input }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ code: string }>().code).toBe(code);
    expect(response.body).not.toContain(input);
    expect(harness.repository.listCards()).toHaveLength(0);
    harness.repository.close();
  });

  it("submits, reviews, confirms and retrieves a grounded card", async () => {
    const harness = createHarness();
    app = await createApp({
      config: harness.config,
      repository: harness.repository,
      extractor: harness.extractor,
      ocrProvider: harness.ocrProvider,
      generator: harness.generator,
      embeddingProvider: harness.embeddingProvider,
      retrievalService: harness.retrieval
    });
    const ingestion = await app.inject({
      method: "POST",
      url: "/api/ingestions",
      payload: { url: "https://www.xiaohongshu.com/explore/test-note" }
    });
    expect(ingestion.statusCode).toBe(201);
    const run = ingestion.json<{ cardId: string; status: string }>();
    expect(run.status).toBe("awaiting_review");

    const detail = await app.inject({ method: "GET", url: `/api/cards/${run.cardId}` });
    const card = detail.json<{
      title: string;
      status: string;
      knowledgePoints: Array<{ statement: string; evidenceIds: string[] }>;
    }>();
    expect(card.status).toBe("draft");

    const confirmation = await app.inject({
      method: "POST",
      url: `/api/cards/${run.cardId}/confirm`,
      payload: {
        title: card.title,
        knowledgePoints: card.knowledgePoints
      }
    });
    expect(confirmation.statusCode).toBe(200);
    expect(confirmation.json<{ status: string; indexStatus: string }>()).toMatchObject({
      status: "confirmed",
      indexStatus: "indexed"
    });
    const revisions = await app.inject({
      method: "GET",
      url: `/api/cards/${run.cardId}/revisions`
    });
    expect(revisions.json<Array<{ revision: number }>>().map((item) => item.revision)).toEqual([2, 1]);

    const search = await app.inject({
      method: "GET",
      url: "/api/search?q=offline%20metrics%20human%20bad%20cases"
    });
    expect(search.statusCode).toBe(200);
    expect(search.json<Array<{ cardId: string; knowledgePoints: unknown[] }>>()[0]).toMatchObject({
      cardId: run.cardId
    });

    const page = await app.inject({ method: "GET", url: "/" });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("个人知识资产");
    harness.repository.close();
  });

  it("does not confirm a point without evidence", async () => {
    const harness = createHarness();
    app = await createApp({
      config: harness.config,
      repository: harness.repository,
      extractor: harness.extractor,
      ocrProvider: harness.ocrProvider,
      generator: harness.generator,
      embeddingProvider: harness.embeddingProvider,
      retrievalService: harness.retrieval
    });
    const ingestion = await app.inject({
      method: "POST",
      url: "/api/ingestions",
      payload: { url: "https://www.xiaohongshu.com/explore/test-note" }
    });
    const cardId = ingestion.json<{ cardId: string }>().cardId;
    const response = await app.inject({
      method: "POST",
      url: `/api/cards/${cardId}/confirm`,
      payload: {
        title: "Unsupported",
        knowledgePoints: [{ statement: "Invented statement", evidenceIds: [] }]
      }
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ message: string }>().message).toContain("Too small");
    expect(harness.service.getCard(cardId)?.status).toBe("draft");
    harness.repository.close();
  });

  it("reviews one generated set as a task while retaining card-level audit", async () => {
    const harness = createHarness();
    app = await createApp({
      config: harness.config,
      repository: harness.repository,
      extractor: harness.extractor,
      ocrProvider: harness.ocrProvider,
      generator: harness.generator,
      embeddingProvider: harness.embeddingProvider,
      retrievalService: harness.retrieval
    });
    const ingestion = await app.inject({
      method: "POST",
      url: "/api/ingestions",
      payload: { url: "https://www.xiaohongshu.com/explore/test-note" }
    });
    const run = ingestion.json<{ cardId: string; reviewTaskId: string }>();
    const queue = await app.inject({ method: "GET", url: "/api/review-tasks" });
    const task = queue.json<Array<{
      id: string;
      version: number;
      cards: Array<{ cardId: string; eligible: boolean; card: { cardType: string } }>;
    }>>()[0]!;
    expect(task).toMatchObject({
      id: run.reviewTaskId,
      version: 1,
      cards: [{ cardId: run.cardId, eligible: true, card: { cardType: "guide" } }]
    });

    const batch = await app.inject({
      method: "POST",
      url: `/api/review-tasks/${task.id}/confirm-eligible`,
      payload: { expectedVersion: task.version, cardIds: [run.cardId] }
    });
    expect(batch.statusCode).toBe(200);
    expect(batch.json<{ status: string; cards: Array<{ decision: string }> }>()).toMatchObject({
      status: "completed",
      cards: [{ decision: "confirmed" }]
    });
    const stale = await app.inject({
      method: "POST",
      url: `/api/review-tasks/${task.id}/confirm-eligible`,
      payload: { expectedVersion: task.version, cardIds: [run.cardId] }
    });
    expect(stale.statusCode).toBe(409);
    const events = await app.inject({
      method: "GET",
      url: `/api/cards/${run.cardId}/review-events`
    });
    expect(events.json<Array<{ method: string; batchActionId: string }>>()[0]).toMatchObject({
      method: "batch",
      batchActionId: expect.any(String)
    });
    const search = await app.inject({
      method: "GET",
      url: "/api/search?q=offline%20metrics&intent=task_solving"
    });
    expect(search.json<Array<{ appliedIntent: string }>>()[0]?.appliedIntent).toBe("task_solving");
    harness.repository.close();
  });

  it("serves the application shell for every deep-linkable product route", async () => {
    const harness = createHarness();
    app = await createApp({
      config: harness.config,
      repository: harness.repository,
      extractor: harness.extractor,
      ocrProvider: harness.ocrProvider,
      generator: harness.generator,
      embeddingProvider: harness.embeddingProvider,
      retrievalService: harness.retrieval
    });

    for (const route of [
      "/",
      "/collect",
      "/text-cards",
      "/review",
      "/library",
      "/cards/example-card",
      "/search?q=evidence"
    ]) {
      const response = await app.inject({ method: "GET", url: route });
      expect(response.statusCode, route).toBe(200);
      expect(response.body, route).toContain('id="app"');
    }

    harness.repository.close();
  });
});
