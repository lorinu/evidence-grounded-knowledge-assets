import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { OcrProvider } from "../domain/ports.js";
import type {
  OcrBoundingBox,
  OcrImageInput,
  OcrOutcome,
  OcrRegion,
  OcrResult
} from "../domain/types.js";

const responseSchema = z.object({
  request_id: z.string().optional(),
  model: z.string().optional(),
  output: z.object({
    choices: z.array(z.object({
      message: z.object({
        content: z.array(z.object({ text: z.string().optional() }).passthrough())
      })
    })).min(1)
  }),
  usage: z.object({
    input_tokens: z.number().nonnegative().optional(),
    output_tokens: z.number().nonnegative().optional()
  }).optional()
}).passthrough();

const regionSchema = z.array(z.object({
  rotate_rect: z.tuple([
    z.number(),
    z.number(),
    z.number().positive(),
    z.number().positive(),
    z.number()
  ]),
  text: z.string().trim().min(1)
})).min(1);

export class OcrProviderError extends Error {
  constructor(
    readonly outcome: Exclude<OcrOutcome, "success">,
    message: string,
    readonly providerCode?: string
  ) {
    super(message);
    this.name = "OcrProviderError";
  }
}

function providerOutcome(status: number, code = ""): Exclude<OcrOutcome, "success"> {
  if (status === 429) return "rate_limited";
  if (status >= 500) return "provider_unavailable";
  const normalized = code.toLowerCase();
  if (normalized.includes("model")) return "model_unavailable";
  return "malformed_response";
}

function stripJsonFence(value: string): string {
  return value.trim()
    .replace(/^```(?:json)?\s*/iu, "")
    .replace(/\s*```$/u, "")
    .trim();
}

export function normalizeRotateRect(
  raw: [number, number, number, number, number]
): OcrBoundingBox {
  const [centerX, centerY, firstSize, secondSize, rotation] = raw;
  const normalizedRotation = ((rotation % 360) + 360) % 360;
  const verticalEncoding = Math.abs(normalizedRotation % 180) === 90;
  const width = verticalEncoding ? secondSize : firstSize;
  const height = verticalEncoding ? firstSize : secondSize;
  const x = centerX - width / 2;
  const y = centerY - height / 2;
  if (
    ![x, y, width, height, normalizedRotation].every(Number.isFinite)
    || width <= 0
    || height <= 0
    || x < 0
    || y < 0
    || x + width > 1000
    || y + height > 1000
  ) {
    throw new OcrProviderError("malformed_response", "OCR 返回了超出 normalized_1000 范围的区域。");
  }
  return {
    x,
    y,
    width,
    height,
    rotation: normalizedRotation,
    coordinateSpace: "normalized_1000"
  };
}

function estimateCostCny(model: string, inputTokens: number, outputTokens: number): number | null {
  if (model !== "qwen-vl-ocr-2025-11-20") return null;
  return Number(((inputTokens * 0.3 + outputTokens * 0.5) / 1_000_000).toFixed(8));
}

function assertEndpoint(rawUrl: string): URL {
  const url = new URL(rawUrl);
  const legacyHosts = new Set([
    "dashscope.aliyuncs.com",
    "dashscope-intl.aliyuncs.com",
    "dashscope-us.aliyuncs.com"
  ]);
  const workspaceHost = /^[a-z0-9-]+\.(cn-beijing|ap-southeast-1)\.maas\.aliyuncs\.com$/u;
  if (
    url.protocol !== "https:"
    || url.username
    || url.password
    || (!legacyHosts.has(url.hostname) && !workspaceHost.test(url.hostname))
  ) {
    throw new Error("OCR_API_BASE_URL 必须是允许的阿里云百炼 HTTPS endpoint。");
  }
  return url;
}

export class QwenOcrProvider implements OcrProvider {
  readonly provider = "alibaba-cloud-model-studio";
  readonly model: string;
  readonly modelVersion: string;
  readonly apiRegion: string;
  private readonly endpoint: URL;

  constructor(
    private readonly config: AppConfig,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    if (!config.ocrApiKey) throw new Error("OCR_PROVIDER=qwen 时必须配置 DASHSCOPE_API_KEY。");
    if (config.ocrModel !== "qwen-vl-ocr-2025-11-20") {
      throw new Error("MVP OCR 模型必须固定为 qwen-vl-ocr-2025-11-20。");
    }
    this.model = config.ocrModel;
    this.modelVersion = config.ocrModel;
    this.apiRegion = config.ocrApiRegion;
    this.endpoint = assertEndpoint(config.ocrApiBaseUrl);
  }

  async recognize(image: OcrImageInput): Promise<OcrResult> {
    if (image.bytes.byteLength <= 0 || image.bytes.byteLength > this.config.fetchMaxImageBytes) {
      throw new OcrProviderError("low_quality", "OCR 图片字节为空或超过大小限制。");
    }
    if (!/^[a-f0-9]{64}$/u.test(image.imageHash)) {
      throw new OcrProviderError("malformed_response", "OCR 输入缺少有效的不可变图片哈希。");
    }
    const dataUrl = `data:${image.contentType};base64,${Buffer.from(image.bytes).toString("base64")}`;
    const requestBody = {
      model: this.model,
      input: {
        messages: [{
          role: "user",
          content: [{
            image: dataUrl,
            min_pixels: 3072,
            max_pixels: 8388608,
            enable_rotate: false
          }]
        }]
      },
      parameters: {
        ocr_options: { task: "advanced_recognition" }
      }
    };

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.config.ocrMaxRetries; attempt += 1) {
      const started = performance.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.config.ocrTimeoutMs);
      try {
        const response = await this.fetchImpl(this.endpoint, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "authorization": `Bearer ${this.config.ocrApiKey}`,
            "content-type": "application/json"
          },
          body: JSON.stringify(requestBody)
        });
        const latencyMs = Math.round(performance.now() - started);
        const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
        if (!response.ok || payload?.code) {
          const code = String(payload?.code ?? "");
          const outcome = providerOutcome(response.status, code);
          const error = new OcrProviderError(
            outcome,
            String(payload?.message ?? `Qwen OCR 返回 HTTP ${response.status}`).slice(0, 300),
            code || undefined
          );
          if (
            attempt < this.config.ocrMaxRetries
            && (outcome === "rate_limited" || outcome === "provider_unavailable")
          ) {
            lastError = error;
            await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt));
            continue;
          }
          throw error;
        }
        const parsed = responseSchema.safeParse(payload);
        if (!parsed.success) {
          throw new OcrProviderError("malformed_response", "Qwen OCR 响应不符合已验证 schema。");
        }
        const rawText = parsed.data.output.choices[0]?.message.content
          .find((item) => typeof item.text === "string")?.text;
        if (!rawText) {
          throw new OcrProviderError("malformed_response", "Qwen OCR 响应缺少区域文本。");
        }
        let rawRegions: z.infer<typeof regionSchema>;
        try {
          rawRegions = regionSchema.parse(JSON.parse(stripJsonFence(rawText)));
        } catch {
          throw new OcrProviderError("malformed_response", "Qwen OCR 区域 JSON 无法解析。");
        }
        const returnedModel = parsed.data.model ?? this.model;
        if (returnedModel !== this.model) {
          throw new OcrProviderError("model_unavailable", "Qwen OCR 返回的模型与固定版本不一致。");
        }
        const regions: OcrRegion[] = rawRegions.map((region, regionOrder) => ({
          id: `ocr_${randomUUID()}`,
          imageId: image.imageId,
          imageOrder: image.imageOrder,
          imageHash: image.imageHash,
          regionOrder,
          ocrText: region.text,
          boundingBox: normalizeRotateRect(region.rotate_rect),
          confidence: null,
          confidenceSource: "unavailable",
          humanVerified: false,
          ocrProvider: this.provider,
          ocrModel: this.model,
          ocrModelVersion: returnedModel
        }));
        const joinedText = regions.map((region) => region.ocrText).join("");
        if (joinedText.trim().length < 8) {
          throw new OcrProviderError("low_quality", "OCR 可用文字不足。");
        }
        const inputTokens = parsed.data.usage?.input_tokens ?? 0;
        const outputTokens = parsed.data.usage?.output_tokens ?? 0;
        return {
          regions,
          metadata: {
            runId: randomUUID(),
            imageId: image.imageId,
            provider: this.provider,
            model: this.model,
            modelVersion: returnedModel,
            apiRegion: this.apiRegion,
            latencyMs,
            inputTokens,
            outputTokens,
            estimatedCostCny: estimateCostCny(this.model, inputTokens, outputTokens),
            outcome: "success",
            ...(parsed.data.request_id ? { requestId: parsed.data.request_id } : {})
          }
        };
      } catch (error) {
        if (controller.signal.aborted) {
          lastError = new OcrProviderError("provider_unavailable", "Qwen OCR 请求超时。");
          if (attempt < this.config.ocrMaxRetries) continue;
          throw lastError;
        }
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError ?? new OcrProviderError("provider_unavailable", "Qwen OCR 调用失败。");
  }
}
