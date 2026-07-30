import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Writable } from "node:stream";
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type {
  ContentExtractor,
  EmbeddingProvider,
  KnowledgeGenerator,
  KnowledgeRepository,
  OcrProvider,
  RetrievalService
} from "../domain/ports.js";
import { createIngestionWorkflow } from "../workflows/ingestion.js";
import { KnowledgeService } from "../services/knowledge-service.js";
import type { KnowledgeCard } from "../domain/types.js";
import { ShareInputError } from "../infrastructure/share-input.js";

const urlBody = z.object({
  url: z.string(),
  wait: z.boolean().default(true)
});
const knowledgePointInput = z.object({
  statement: z.string().min(1),
  evidenceIds: z.array(z.string().min(1)).min(1)
});
const reviewBody = z.object({
  title: z.string().min(1),
  knowledgePoints: z.array(knowledgePointInput).min(1),
  evidenceRevisions: z.array(z.object({
    evidenceId: z.string().min(1),
    reviewedText: z.string().trim().min(1).max(20_000)
  })).max(100).optional(),
  userNotes: z.array(z.string()).optional()
});
const deleteBody = z.object({ confirm: z.literal(true) });
const ocrReviewBody = z.object({
  humanVerified: z.boolean(),
  correctedText: z.string().trim().min(1).max(10_000).optional()
});

function publicCard(card: KnowledgeCard) {
  return {
    ...card,
    source: {
      ...card.source,
      ...(card.source.images ? {
        images: card.source.images.map((image) => {
          const publicImage: Partial<typeof image> = { ...image };
          delete publicImage.storagePath;
          return publicImage;
        })
      } : {})
    }
  };
}

export interface AppDependencies {
  config: AppConfig;
  repository: KnowledgeRepository;
  extractor: ContentExtractor;
  ocrProvider: OcrProvider;
  generator: KnowledgeGenerator;
  embeddingProvider: EmbeddingProvider;
  retrievalService: RetrievalService;
  logStream?: Writable;
}

function errorResponse(error: unknown) {
  if (error instanceof ShareInputError) {
    return { statusCode: 400, code: error.code, message: error.message };
  }
  if (error instanceof z.ZodError) {
    return { statusCode: 400, code: "invalid_request", message: error.issues[0]?.message ?? "请求格式错误。" };
  }
  return {
    statusCode: 400,
    code: "operation_failed",
    message: error instanceof Error ? error.message : "操作失败。"
  };
}

export async function createApp(dependencies: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      redact: ["req.headers.authorization", "req.headers.cookie", "req.body"],
      ...(dependencies.logStream ? { stream: dependencies.logStream } : {})
    },
    bodyLimit: 256 * 1024
  });
  const ingestionWorkflow = createIngestionWorkflow({
    extractor: dependencies.extractor,
    ocrProvider: dependencies.ocrProvider,
    generator: dependencies.generator,
    repository: dependencies.repository
  });
  const service = new KnowledgeService(
    dependencies.repository,
    ingestionWorkflow,
    dependencies.embeddingProvider,
    {
      allowedSourceHosts: dependencies.config.allowedSourceHosts,
      maxChars: dependencies.config.sourceInputMaxChars
    }
  );

  app.get("/api/health", async () => ({
    status: "ok",
    llmProvider: dependencies.generator.provider,
    llmModel: dependencies.generator.model,
    embeddingProvider: dependencies.embeddingProvider.provider,
    embeddingModel: dependencies.embeddingProvider.model,
    ocrProvider: dependencies.ocrProvider.provider,
    ocrModel: dependencies.ocrProvider.model,
    textOnlyMvp: false
  }));

  app.post("/api/ingestions", async (request, reply) => {
    try {
      const { url: sourceInput, wait } = urlBody.parse(request.body);
      if (!wait) {
        const run = service.startIngest(sourceInput);
        return reply.code(202).send(run);
      }
      const run = await service.ingest(sourceInput);
      return reply.code(run.status === "failed" ? 422 : 201).send(run);
    } catch (error) {
      const response = errorResponse(error);
      return reply.code(response.statusCode).send(response);
    }
  });

  app.get("/api/ingestions/:id", async (request, reply) => {
    const id = String((request.params as { id: string }).id);
    const run = service.getRun(id);
    if (!run) return reply.code(404).send({ code: "not_found", message: "处理任务不存在。" });
    return run;
  });

  app.get("/api/cards", async (request, reply) => {
    const status = (request.query as { status?: string }).status;
    if (status && !["draft", "confirmed", "failed"].includes(status)) {
      return reply.code(400).send({ code: "invalid_status", message: "未知卡片状态。" });
    }
    return service.listCards(status as "draft" | "confirmed" | "failed" | undefined)
      .map(publicCard);
  });

  app.get("/api/cards/:id", async (request, reply) => {
    const card = service.getCard(String((request.params as { id: string }).id));
    if (!card) return reply.code(404).send({ code: "not_found", message: "知识卡片不存在。" });
    return publicCard(card);
  });

  app.get("/api/cards/:id/revisions", async (request, reply) => {
    const id = String((request.params as { id: string }).id);
    if (!service.getCard(id)) {
      return reply.code(404).send({ code: "not_found", message: "知识卡片不存在。" });
    }
    return service.getCardRevisions(id);
  });

  app.post("/api/cards/:id/confirm", async (request, reply) => {
    try {
      const parsed = reviewBody.parse(request.body);
      const input = {
        title: parsed.title,
        knowledgePoints: parsed.knowledgePoints,
        ...(parsed.evidenceRevisions ? { evidenceRevisions: parsed.evidenceRevisions } : {}),
        ...(parsed.userNotes ? { userNotes: parsed.userNotes } : {})
      };
      const card = await service.confirm(String((request.params as { id: string }).id), input);
      return reply.send(publicCard(card));
    } catch (error) {
      const response = errorResponse(error);
      return reply.code(response.statusCode).send(response);
    }
  });

  app.put("/api/cards/:id", async (request, reply) => {
    try {
      const parsed = reviewBody.parse(request.body);
      const input = {
        title: parsed.title,
        knowledgePoints: parsed.knowledgePoints,
        ...(parsed.evidenceRevisions ? { evidenceRevisions: parsed.evidenceRevisions } : {}),
        ...(parsed.userNotes ? { userNotes: parsed.userNotes } : {})
      };
      const card = await service.confirm(String((request.params as { id: string }).id), input);
      return reply.send(publicCard(card));
    } catch (error) {
      const response = errorResponse(error);
      return reply.code(response.statusCode).send(response);
    }
  });

  app.post("/api/cards/:id/reject", async (request, reply) => {
    try {
      return publicCard(service.reject(String((request.params as { id: string }).id)));
    } catch (error) {
      const response = errorResponse(error);
      return reply.code(response.statusCode).send(response);
    }
  });

  app.patch("/api/cards/:cardId/evidence/:regionId", async (request, reply) => {
    try {
      const params = request.params as { cardId: string; regionId: string };
      const parsed = ocrReviewBody.parse(request.body);
      const card = service.reviewOcrRegion(
        params.cardId,
        params.regionId,
        parsed.humanVerified,
        parsed.correctedText
      );
      return reply.send(publicCard(card));
    } catch (error) {
      const response = errorResponse(error);
      return reply.code(response.statusCode).send(response);
    }
  });

  app.get("/api/images/:id", async (request, reply) => {
    const image = dependencies.repository.getSourceImage(
      String((request.params as { id: string }).id)
    );
    if (!image) {
      return reply.code(404).send({ code: "not_found", message: "Image not found." });
    }
    try {
      const bytes = await readFile(image.storagePath);
      const hash = createHash("sha256").update(bytes).digest("hex");
      if (hash !== image.imageHash || bytes.byteLength !== image.byteLength) {
        return reply.code(409).send({
          code: "image_integrity_failed",
          message: "Preserved image bytes no longer match their immutable evidence record."
        });
      }
      return reply
        .type(image.contentType)
        .header("cache-control", "private, max-age=3600, immutable")
        .header("etag", `"sha256-${image.imageHash}"`)
        .send(bytes);
    } catch {
      return reply.code(410).send({
        code: "image_unavailable",
        message: "Preserved image bytes are unavailable."
      });
    }
  });

  app.delete("/api/cards/:id", async (request, reply) => {
    try {
      deleteBody.parse(request.body);
      service.delete(String((request.params as { id: string }).id));
      return reply.code(204).send();
    } catch (error) {
      const response = errorResponse(error);
      return reply.code(response.statusCode).send(response);
    }
  });

  app.get("/api/search", async (request, reply) => {
    const query = String((request.query as { q?: string }).q ?? "").trim();
    if (!query) return reply.code(400).send({ code: "invalid_query", message: "请输入搜索内容。" });
    try {
      return await dependencies.retrievalService.search(query);
    } catch (error) {
      const response = errorResponse(error);
      return reply.code(response.statusCode).send(response);
    }
  });

  app.post("/api/reindex", async () => service.reindex());
  app.get("/api/metrics", async () => dependencies.repository.getMetrics());

  await app.register(fastifyStatic, {
    root: path.resolve("public"),
    prefix: "/"
  });
  const spaRoutes = ["/", "/collect", "/review", "/library", "/search", "/cards/:id"];
  for (const route of spaRoutes) {
    app.get(route, async (_request, reply) => reply.sendFile("index.html"));
  }
  return app;
}
