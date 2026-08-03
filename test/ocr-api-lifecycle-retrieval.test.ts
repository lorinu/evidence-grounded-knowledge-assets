import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/api/app.js";
import type { ExtractedContent } from "../src/domain/types.js";
import { createHarness, StaticExtractor } from "./helpers.js";

let app: FastifyInstance | undefined;

afterEach(async () => {
  if (app) await app.close();
  app = undefined;
});

describe("OCR API, review and retrieval lifecycle", () => {
  it("exposes typed OCR evidence, verifies image integrity and indexes confirmed OCR text", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "ocr-api-"));
    const storagePath = path.join(directory, "fixture.webp");
    const bytes = Buffer.from("api-image-fixture");
    await writeFile(storagePath, bytes);
    const imageHash = createHash("sha256").update(bytes).digest("hex");
    const source: ExtractedContent = {
      sourceUrl: "https://www.xiaohongshu.com/explore/ocr-api-fixture",
      canonicalUrl: "https://www.xiaohongshu.com/explore/ocr-api-fixture",
      title: "OCR API fixture",
      blocks: [],
      rawText: "",
      contentFingerprint: "ocr-api-fixture",
      extractedAt: "2026-07-28T00:00:00.000Z",
      images: [{
        id: "image-api-1",
        imageOrder: 0,
        imageHash,
        contentType: "image/webp",
        byteLength: bytes.byteLength,
        storagePath,
        acquiredAt: "2026-07-28T00:00:00.000Z"
      }]
    };
    const harness = createHarness({ extractor: new StaticExtractor(source) });
    try {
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
        payload: { url: source.sourceUrl }
      });
      const run = ingestion.json<{
        cardId: string;
        stage: string;
        processedImages: number;
        totalImages: number;
      }>();
      expect(run).toMatchObject({
        stage: "awaiting_review",
        processedImages: 1,
        totalImages: 1
      });

      const detail = await app.inject({
        method: "GET",
        url: `/api/cards/${run.cardId}`
      });
      const card = detail.json<{
        title: string;
        source: { images: Array<Record<string, unknown>> };
        evidence: Array<{
          id: string;
          evidenceType: string;
          humanVerified: boolean;
          confidence: number | null;
        }>;
        knowledgePoints: Array<{ statement: string; evidenceIds: string[] }>;
      }>();
      expect(card.source.images[0]).not.toHaveProperty("storagePath");
      expect(card.evidence[0]).toMatchObject({
        evidenceType: "image",
        humanVerified: false,
        confidence: null
      });
      expect(card.knowledgePoints[0]?.evidenceIds[0]).toMatch(/^eb_/u);

      const imageResponse = await app.inject({
        method: "GET",
        url: "/api/images/image-api-1"
      });
      expect(imageResponse.statusCode).toBe(200);
      expect(imageResponse.rawPayload.equals(bytes)).toBe(true);

      const blockEvidence = card.evidence.find((item) => "regionIds" in item);
      expect(blockEvidence).toBeDefined();
      const confirmed = await app.inject({
        method: "POST",
        url: `/api/cards/${run.cardId}/confirm`,
        payload: {
          title: card.title,
          knowledgePoints: card.knowledgePoints,
          evidenceRevisions: [{
            evidenceId: blockEvidence!.id,
            reviewedText: "fixture OCR image 1 reviewed as one integrated paragraph"
          }]
        }
      });
      expect(confirmed.statusCode).toBe(200);
      const confirmedCard = confirmed.json<{
        evidence: Array<{
          id: string;
          quote: string;
          originalQuote?: string;
          humanVerified?: boolean;
          semanticReliability?: string;
        }>;
        source: {
          ocrRegions: Array<{ humanVerified: boolean; ocrText: string }>;
          evidenceBlocks: Array<{ text: string; reviewedText?: string }>;
        };
      }>();
      expect(confirmedCard.evidence.find((item) => item.id === blockEvidence!.id)).toMatchObject({
        quote: "fixture OCR image 1 reviewed as one integrated paragraph",
        originalQuote: "fixture OCR image 1",
        semanticReliability: "high"
      });
      expect(confirmedCard.source.evidenceBlocks[0]).toMatchObject({
        text: "fixture OCR image 1",
        reviewedText: "fixture OCR image 1 reviewed as one integrated paragraph"
      });
      expect(confirmedCard.source.ocrRegions[0]).toMatchObject({
        humanVerified: false,
        ocrText: "fixture OCR image 1",
        imageHash,
        boundingBox: expect.objectContaining({
          x: 100,
          y: 100,
          width: 800,
          height: 80
        })
      });
      expect(harness.database.prepare(
        "SELECT reviewed_text, reviewed_by FROM evidence_block_revisions WHERE evidence_block_id = ?"
      ).get(blockEvidence!.id)).toMatchObject({
        reviewed_text: "fixture OCR image 1 reviewed as one integrated paragraph",
        reviewed_by: "user"
      });

      const search = await app.inject({
        method: "GET",
        url: "/api/search?q=fixture%20OCR%20image"
      });
      const results = search.json<Array<{
        cardId: string;
        knowledgePoints: Array<{
          evidence: Array<{ evidenceType: string; imageId: string }>;
        }>;
      }>>();
      expect(results[0]?.cardId).toBe(run.cardId);
      expect(results[0]?.knowledgePoints[0]?.evidence[0]).toMatchObject({
        evidenceType: "image",
        imageId: "image-api-1"
      });
    } finally {
      harness.repository.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
