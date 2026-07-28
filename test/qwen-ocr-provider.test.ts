import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { QwenOcrProvider, normalizeRotateRect } from "../src/infrastructure/qwen-ocr-provider.js";
import { testConfig } from "./helpers.js";

const imageBytes = new TextEncoder().encode("authorized-image-fixture");
const imageHash = createHash("sha256").update(imageBytes).digest("hex");

function successResponse() {
  return new Response(JSON.stringify({
    request_id: "request-1",
    model: "qwen-vl-ocr-2025-11-20",
    output: {
      choices: [{
        message: {
          content: [{
            text: "```json\n[{\"rotate_rect\":[500,200,40,800,90],\"text\":\"中文识别结果完整文本\"}]\n```"
          }]
        }
      }]
    },
    usage: { input_tokens: 100, output_tokens: 20 }
  }), { status: 200, headers: { "content-type": "application/json" } });
}

describe("QwenOcrProvider", () => {
  it("sends verified bytes as a Base64 Data URL and preserves nullable confidence", async () => {
    let requestBody = "";
    const provider = new QwenOcrProvider(testConfig({
      ocrProvider: "qwen",
      ocrApiKey: "test-key"
    }), async (_url, init) => {
      requestBody = String(init?.body);
      return successResponse();
    });
    const result = await provider.recognize({
      imageId: "image-1",
      imageOrder: 0,
      imageHash,
      contentType: "image/webp",
      bytes: imageBytes
    });
    expect(requestBody).toContain("data:image/webp;base64,");
    expect(requestBody).not.toContain("xiaohongshu.com");
    expect(requestBody).not.toContain("test-key");
    expect(result.regions[0]?.confidence).toBeNull();
    expect(result.regions[0]?.confidenceSource).toBe("unavailable");
    expect(result.regions[0]?.humanVerified).toBe(false);
    expect(result.metadata.estimatedCostCny).toBe(0.00004);
  });

  it("normalizes provider geometry into a bounded normalized_1000 box", () => {
    expect(normalizeRotateRect([500, 200, 40, 800, 90])).toEqual({
      x: 100,
      y: 180,
      width: 800,
      height: 40,
      rotation: 90,
      coordinateSpace: "normalized_1000"
    });
  });

  it("rejects an unpinned OCR model", () => {
    expect(() => new QwenOcrProvider(testConfig({
      ocrProvider: "qwen",
      ocrModel: "qwen3.5-ocr",
      ocrApiKey: "test-key"
    }))).toThrow("固定");
  });

  it("classifies insufficient text and malformed responses without guessing", async () => {
    const lowQuality = new QwenOcrProvider(testConfig({
      ocrProvider: "qwen",
      ocrApiKey: "test-key"
    }), async () => new Response(JSON.stringify({
      model: "qwen-vl-ocr-2025-11-20",
      output: {
        choices: [{ message: { content: [{ text: JSON.stringify([{
          rotate_rect: [500, 500, 100, 40, 0],
          text: "短"
        }]) }] } }]
      }
    }), { status: 200 }));
    await expect(lowQuality.recognize({
      imageId: "image-1",
      imageOrder: 0,
      imageHash,
      contentType: "image/webp",
      bytes: imageBytes
    })).rejects.toMatchObject({ outcome: "low_quality" });

    const malformed = new QwenOcrProvider(testConfig({
      ocrProvider: "qwen",
      ocrApiKey: "test-key"
    }), async () => new Response("{}", { status: 200 }));
    await expect(malformed.recognize({
      imageId: "image-1",
      imageOrder: 0,
      imageHash,
      contentType: "image/webp",
      bytes: imageBytes
    })).rejects.toMatchObject({ outcome: "malformed_response" });
  });
});
