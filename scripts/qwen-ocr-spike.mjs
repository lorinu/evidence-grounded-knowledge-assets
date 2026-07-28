import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import net from "node:net";
import { isAbsolute, relative, resolve } from "node:path";
import { chromium } from "@playwright/test";

const targetRaw = process.env.SAFE_ACCESS_SPIKE_URL;
const proxyRaw = process.env.SAFE_ACCESS_PROXY_URL;
const endpoint = process.env.DASHSCOPE_OCR_ENDPOINT
  ?? "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
const apiRegion = process.env.DASHSCOPE_API_REGION ?? "cn-beijing";
const timeoutMs = Number(process.env.SAFE_ACCESS_TIMEOUT_MS ?? 30_000);
const maxImageBytes = Number(process.env.SAFE_ACCESS_MAX_IMAGE_BYTES ?? 8_000_000);
const imageOutputDir = process.env.OCR_SPIKE_IMAGE_DIR;
const skipApi = process.env.OCR_SPIKE_SKIP_API === "true";
const models = ["qwen3.5-ocr", "qwen-vl-ocr-2025-11-20"];

async function readDotEnvSecret(name) {
  if (process.env[name]) return process.env[name];
  try {
    const contents = await readFile(".env", "utf8");
    for (const line of contents.split(/\r?\n/u)) {
      const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=(.*)\s*$/u);
      if (!match || match[1] !== name) continue;
      const value = match[2].trim();
      return value.replace(/^(['"])(.*)\1$/u, "$2");
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  return undefined;
}

const apiKey = await readDotEnvSecret("DASHSCOPE_API_KEY");
if (!targetRaw || !proxyRaw || !apiKey) {
  throw new Error(
    "SAFE_ACCESS_SPIKE_URL, SAFE_ACCESS_PROXY_URL and DASHSCOPE_API_KEY (process or .env) are required."
  );
}

const remoteHosts = new Set(["xiaohongshu.com", "xhslink.com", "xhscdn.com"]);

function isAllowedHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/u, "");
  return [...remoteHosts].some((entry) => host === entry || host.endsWith(`.${entry}`));
}

function assertRemote(rawUrl) {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" || url.username || url.password || !isAllowedHost(url.hostname)) {
    throw new Error("Remote target is outside the HTTPS Xiaohongshu/CDN allowlist.");
  }
  return url;
}

function assertProxy(rawUrl) {
  const url = new URL(rawUrl);
  if (
    url.protocol !== "http:"
    || url.username
    || url.password
    || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
    || (net.isIP(url.hostname) && !["127.0.0.1", "::1"].includes(url.hostname))
  ) {
    throw new Error("The spike accepts only a credential-free loopback HTTP proxy.");
  }
  return url;
}

function assertProviderEndpoint(rawUrl) {
  const url = new URL(rawUrl);
  const allowed = new Set([
    "dashscope.aliyuncs.com",
    "dashscope-intl.aliyuncs.com",
    "dashscope-us.aliyuncs.com"
  ]);
  const workspaceEndpoint = /^[a-z0-9-]+\.(cn-beijing|ap-southeast-1)\.maas\.aliyuncs\.com$/u;
  if (
    url.protocol !== "https:"
    || url.username
    || url.password
    || (!allowed.has(url.hostname) && !workspaceEndpoint.test(url.hostname))
  ) {
    throw new Error("DASHSCOPE_OCR_ENDPOINT is outside the Alibaba Cloud HTTPS allowlist.");
  }
  return url;
}

function classifyProviderFailure(status, payload) {
  if (status === 401 || status === 403) return "authentication_failed";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "provider_unavailable";
  const code = String(payload?.code ?? payload?.error?.code ?? "").toLowerCase();
  if (code.includes("model") && (code.includes("not") || code.includes("access"))) {
    return "model_unavailable";
  }
  return "provider_rejected";
}

function extractResponseText(payload) {
  const content = payload?.output?.choices?.[0]?.message?.content;
  if (!Array.isArray(content)) return null;
  const item = content.find((entry) => typeof entry?.text === "string");
  return item?.text ?? null;
}

function extractUsage(payload) {
  const usage = payload?.usage ?? {};
  const inputTokens = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0);
  const outputTokens = Number(usage.output_tokens ?? usage.completion_tokens ?? 0);
  return {
    inputTokens: Number.isFinite(inputTokens) ? inputTokens : 0,
    outputTokens: Number.isFinite(outputTokens) ? outputTokens : 0
  };
}

function estimateCostCny(model, usage) {
  const rates = model === "qwen3.5-ocr"
    ? { input: 0.5, output: 2 }
    : { input: 0.3, output: 0.5 };
  return Number(
    ((usage.inputTokens * rates.input + usage.outputTokens * rates.output) / 1_000_000).toFixed(8)
  );
}

async function acquireAuthorizedImages(target, proxy) {
  const browser = await chromium.launch({
    headless: true,
    proxy: { server: proxy.origin }
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "zh-CN",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"
  });
  const page = await context.newPage();
  const blockedHosts = new Set();
  const candidates = [];
  const responseTasks = [];
  let observedOrder = 0;
  let pageRecord;
  let failure = null;

  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith("data:") || url.startsWith("blob:")) {
      await route.continue();
      return;
    }
    try {
      assertRemote(url);
      await route.continue();
    } catch {
      try {
        blockedHosts.add(new URL(url).hostname);
      } catch {
        blockedHosts.add("invalid-url");
      }
      await route.abort("blockedbyclient");
    }
  });

  page.on("response", (response) => {
    const orderObserved = observedOrder;
    observedOrder += 1;
    responseTasks.push((async () => {
      try {
        const url = assertRemote(response.url());
        const contentType = response.headers()["content-type"]?.split(";")[0]?.toLowerCase() ?? "";
        if (response.request().resourceType() === "document") {
          const body = await response.body();
          pageRecord = {
            status: response.status(),
            host: url.hostname,
            pathPattern: url.pathname.replace(/[0-9a-f]{24}/giu, ":id"),
            contentType,
            bytes: body.byteLength,
            sha256: createHash("sha256").update(body).digest("hex")
          };
          return;
        }
        if (
          !/^sns-webpic(?:-[a-z]+)?\.xhscdn\.com$/u.test(url.hostname)
          || !contentType.startsWith("image/")
          || contentType === "image/x-icon"
        ) {
          return;
        }
        const body = await response.body();
        if (body.byteLength < 20_000 || body.byteLength > maxImageBytes) return;
        candidates.push({
          orderObserved,
          host: url.hostname,
          contentType,
          bytes: body.byteLength,
          sha256: createHash("sha256").update(body).digest("hex"),
          body
        });
      } catch {
        // Aborted, cached and unreadable responses are not evidence.
      }
    })());
  });

  try {
    await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await page.waitForTimeout(8_000);
  } catch (error) {
    failure = error instanceof Error ? error.message : "Unknown browser acquisition failure";
  }
  await Promise.allSettled(responseTasks);
  await context.close();
  await browser.close();

  const byHash = new Map();
  for (const candidate of candidates.sort((left, right) => left.orderObserved - right.orderObserved)) {
    if (!byHash.has(candidate.sha256)) byHash.set(candidate.sha256, candidate);
  }
  const images = [...byHash.values()].slice(0, 10).map((image, index) => ({
    ...image,
    imageOrder: index
  }));
  return { page: pageRecord ?? null, images, blockedThirdPartyHostCount: blockedHosts.size, failure };
}

async function callOcr(model, image, providerEndpoint) {
  const dataUrl = `data:${image.contentType};base64,${image.body.toString("base64")}`;
  const requestBody = {
    model,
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  const startedAt = performance.now();
  let response;
  try {
    response = await fetch(providerEndpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "authorization": `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify(requestBody)
    });
  } finally {
    clearTimeout(timer);
  }
  const latencyMs = Math.round(performance.now() - startedAt);
  let payload;
  try {
    payload = await response.json();
  } catch {
    return {
      modelRequested: model,
      modelReturned: null,
      latencyMs,
      outcome: "malformed_response",
      httpStatus: response.status,
      requestId: response.headers.get("x-request-id"),
      text: null,
      usage: { inputTokens: 0, outputTokens: 0 },
      estimatedCostCny: 0,
      confidence: null,
      confidenceSource: "unavailable"
    };
  }
  if (!response.ok || payload?.code) {
    return {
      modelRequested: model,
      modelReturned: payload?.model ?? null,
      latencyMs,
      outcome: classifyProviderFailure(response.status, payload),
      httpStatus: response.status,
      requestId: payload?.request_id ?? response.headers.get("x-request-id"),
      providerCode: payload?.code ?? payload?.error?.code ?? null,
      providerMessage: String(payload?.message ?? payload?.error?.message ?? "").slice(0, 300),
      text: null,
      usage: extractUsage(payload),
      estimatedCostCny: 0,
      confidence: null,
      confidenceSource: "unavailable"
    };
  }
  const text = extractResponseText(payload);
  const usage = extractUsage(payload);
  return {
    modelRequested: model,
    modelReturned: payload?.model ?? model,
    latencyMs,
    outcome: text ? "success" : "malformed_response",
    httpStatus: response.status,
    requestId: payload?.request_id ?? response.headers.get("x-request-id"),
    text,
    usage,
    estimatedCostCny: estimateCostCny(model, usage),
    confidence: null,
    confidenceSource: "unavailable"
  };
}

async function preserveAuthorizedImages(images, outputDir) {
  if (!outputDir) return [];
  const allowedRoot = resolve("data", "ocr-spike");
  const resolvedOutput = resolve(outputDir);
  const pathFromRoot = relative(allowedRoot, resolvedOutput);
  if (pathFromRoot.startsWith("..") || isAbsolute(pathFromRoot)) {
    throw new Error("OCR_SPIKE_IMAGE_DIR must stay within data/ocr-spike.");
  }
  await mkdir(resolvedOutput, { recursive: true });
  const records = [];
  for (const image of images) {
    const extension = image.contentType === "image/webp" ? "webp"
      : image.contentType === "image/png" ? "png"
        : "jpg";
    const filename = `image-${image.imageOrder + 1}-${image.sha256.slice(0, 12)}.${extension}`;
    await writeFile(resolve(resolvedOutput, filename), image.body, { flag: "wx" });
    records.push({ imageOrder: image.imageOrder, sha256: image.sha256, filename });
  }
  return records;
}

const target = assertRemote(targetRaw);
const proxy = assertProxy(proxyRaw);
const providerEndpoint = assertProviderEndpoint(endpoint);
const acquisition = await acquireAuthorizedImages(target, proxy);
if (!acquisition.page || acquisition.images.length === 0) {
  console.log(JSON.stringify({
    apiRegion,
    endpointHost: providerEndpoint.hostname,
    acquisition: {
      page: acquisition.page,
      imageCount: acquisition.images.length,
      blockedThirdPartyHostCount: acquisition.blockedThirdPartyHostCount,
      failure: acquisition.failure
    },
    outcomes: []
  }, null, 2));
  process.exit(1);
}

const preservedImages = await preserveAuthorizedImages(acquisition.images, imageOutputDir);
const outcomes = [];
if (!skipApi) {
  for (const image of acquisition.images) {
    for (const model of models) {
      console.error(`Calling ${model} for authorized image ${image.imageOrder + 1}/${acquisition.images.length}...`);
      outcomes.push({
        image: {
          imageOrder: image.imageOrder,
          sha256: image.sha256,
          contentType: image.contentType,
          bytes: image.bytes
        },
        result: await callOcr(model, image, providerEndpoint)
      });
    }
  }
}

console.log(JSON.stringify({
  runType: "real-api",
  apiRegion,
  endpointHost: providerEndpoint.hostname,
  acquisition: {
    page: acquisition.page,
    images: acquisition.images.map((image) => ({
      orderObserved: image.orderObserved,
      host: image.host,
      contentType: image.contentType,
      bytes: image.bytes,
      sha256: image.sha256,
      imageOrder: image.imageOrder
    })),
    blockedThirdPartyHostCount: acquisition.blockedThirdPartyHostCount,
    failure: acquisition.failure
  },
  preservedImages,
  outcomes
}, null, 2));
