import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { chromium, type BrowserContext, type Page, type Response } from "playwright";
import type { AppConfig } from "../config.js";
import type { ContentExtractor } from "../domain/ports.js";
import type { ExtractedContent, SourceImage } from "../domain/types.js";
import { isAllowedHost, parseSupportedUrl } from "./safe-fetch.js";
import { ExtractionError, parseXiaohongshuHtml } from "./xiaohongshu-extractor.js";

type CapturedImage = {
  url: string;
  contentType: SourceImage["contentType"];
  bytes: Uint8Array;
  hash: string;
};

export type CarouselImageCandidate = {
  urls: string[];
  slideClasses: string[];
};

const supportedImageTypes = new Set<SourceImage["contentType"]>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif"
]);

export function assertLoopbackProxy(rawUrl: string): URL {
  const url = new URL(rawUrl);
  if (
    url.protocol !== "http:"
    || url.username
    || url.password
    || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)
    || (net.isIP(url.hostname) && !["127.0.0.1", "::1"].includes(url.hostname))
  ) {
    throw new ExtractionError(
      "page_inaccessible",
      "浏览器采集代理必须是运维配置的无凭证 loopback HTTP 地址。"
    );
  }
  return url;
}

export function assertAllowedBrowserRemote(rawUrl: string, config: AppConfig): URL {
  const url = new URL(rawUrl);
  if (
    url.protocol !== "https:"
    || url.username
    || url.password
    || (
      !isAllowedHost(url.hostname, config.allowedSourceHosts)
      && !isAllowedHost(url.hostname, config.allowedImageHosts)
    )
  ) {
    throw new ExtractionError("page_inaccessible", "浏览器请求超出小红书页面或图片允许列表。");
  }
  return url;
}

function xiaohongshuItemId(url: URL): string | undefined {
  return url.pathname.match(/^\/(?:discovery\/item|explore)\/([a-zA-Z0-9]+)\/?$/u)?.[1];
}

export function assertMatchingXiaohongshuItemPage(sourceUrl: URL, finalUrl: URL): void {
  const sourceItemId = xiaohongshuItemId(sourceUrl);
  const finalItemId = xiaohongshuItemId(finalUrl);
  if (!sourceItemId || finalItemId !== sourceItemId) {
    throw new ExtractionError(
      "page_inaccessible",
      "小红书分享链接没有停留在对应的帖子详情页，链接可能已失效或需要重新分享。"
    );
  }
}

function normalizeContentType(response: Response): SourceImage["contentType"] | undefined {
  const value = response.headers()["content-type"]?.split(";")[0]?.trim().toLowerCase();
  return supportedImageTypes.has(value as SourceImage["contentType"])
    ? value as SourceImage["contentType"]
    : undefined;
}

async function captureImage(
  response: Response,
  config: AppConfig
): Promise<CapturedImage | undefined> {
  const url = assertAllowedBrowserRemote(response.url(), config);
  if (!isAllowedHost(url.hostname, config.allowedImageHosts)) return undefined;
  const contentType = normalizeContentType(response);
  if (!contentType || !response.ok()) return undefined;
  const body = await response.body();
  if (body.byteLength > config.fetchMaxImageBytes) {
    throw new ExtractionError("image_too_large", "帖子图片超过允许大小。");
  }
  if (body.byteLength < 20_000) return undefined;
  const bytes = new Uint8Array(body);
  return {
    url: url.toString(),
    contentType,
    bytes,
    hash: createHash("sha256").update(bytes).digest("hex")
  };
}

export function selectOrderedCarouselImageUrls(
  candidates: CarouselImageCandidate[],
  config: AppConfig
): string[] {
  const seen = new Set<string>();
  return candidates.flatMap((candidate) => {
    if (candidate.slideClasses.includes("swiper-slide-duplicate")) return [];
    return candidate.urls;
  }).filter((rawUrl) => {
    try {
      const url = assertAllowedBrowserRemote(rawUrl, config);
      if (!isAllowedHost(url.hostname, config.allowedImageHosts) || seen.has(url.toString())) {
        return false;
      }
      seen.add(url.toString());
      return true;
    } catch {
      return false;
    }
  });
}

async function orderedDomImageUrls(page: Page, config: AppConfig): Promise<string[]> {
  const candidates = await page.evaluate(() => {
    return Array.from(document.querySelectorAll<HTMLImageElement>(".note-slider img")).map((image) => {
      const urls: string[] = [];
      if (image.currentSrc) urls.push(image.currentSrc);
      if (image.src) urls.push(image.src);
      for (const item of image.srcset.split(",")) {
        const candidate = item.trim().split(/\s+/u)[0];
        if (candidate) urls.push(candidate);
      }
      const slide = image.closest(".swiper-slide");
      return {
        urls,
        slideClasses: slide ? Array.from(slide.classList) : []
      };
    });
  });
  return selectOrderedCarouselImageUrls(candidates, config);
}

async function closeQuietly(context: BrowserContext | undefined) {
  try {
    await context?.close();
  } catch {
    // Closing failure must not replace the classified acquisition outcome.
  }
}

export class BrowserXiaohongshuExtractor implements ContentExtractor {
  constructor(private readonly config: AppConfig) {}

  async extract(rawUrl: string): Promise<ExtractedContent> {
    const sourceUrl = parseSupportedUrl(rawUrl, this.config.allowedSourceHosts);
    if (!this.config.browserAcquisitionProxyUrl) {
      throw new ExtractionError(
        "page_inaccessible",
        "当前代理/TUN 环境需要配置 BROWSER_ACQUISITION_PROXY_URL。"
      );
    }
    const proxy = assertLoopbackProxy(this.config.browserAcquisitionProxyUrl);
    const browser = await chromium.launch({ headless: true, proxy: { server: proxy.origin } });
    let context: BrowserContext | undefined;
    const captures: CapturedImage[] = [];
    const pending = new Set<Promise<void>>();
    let captureFailure: ExtractionError | undefined;
    try {
      context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        locale: "zh-CN",
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"
      });
      const page = await context.newPage();
      await page.route("**/*", async (route) => {
        const requested = route.request().url();
        if (requested.startsWith("data:") || requested.startsWith("blob:")) {
          await route.continue();
          return;
        }
        try {
          assertAllowedBrowserRemote(requested, this.config);
          await route.continue();
        } catch {
          await route.abort("blockedbyclient");
        }
      });
      page.on("response", (response) => {
        const operation = captureImage(response, this.config)
          .then((captured) => {
            if (captured) captures.push(captured);
          })
          .catch((error: unknown) => {
            captureFailure = error instanceof ExtractionError
              ? error
              : new ExtractionError("image_inaccessible", "帖子图片响应读取失败。");
          })
          .finally(() => pending.delete(operation));
        pending.add(operation);
      });

      await page.goto(sourceUrl.toString(), {
        waitUntil: "domcontentloaded",
        timeout: this.config.fetchTimeoutMs
      });
      await page.waitForTimeout(Math.min(8_000, this.config.fetchTimeoutMs));
      await Promise.allSettled([...pending]);
      if (captureFailure) throw captureFailure;
      const finalUrl = assertAllowedBrowserRemote(page.url(), this.config);
      if (!isAllowedHost(finalUrl.hostname, this.config.allowedSourceHosts)) {
        throw new ExtractionError("page_inaccessible", "页面最终地址不在来源允许列表。");
      }
      assertMatchingXiaohongshuItemPage(sourceUrl, finalUrl);
      const domUrls = await orderedDomImageUrls(page, this.config);
      const captureByUrl = new Map(captures.map((capture) => [capture.url, capture]));
      const ordered = domUrls.flatMap((url) => {
        const capture = captureByUrl.get(url);
        return capture ? [capture] : [];
      });
      const seenHashes = new Set<string>();
      const unique = ordered.filter((capture) => {
        if (seenHashes.has(capture.hash)) return false;
        seenHashes.add(capture.hash);
        return true;
      });
      if (unique.length === 0) {
        throw new ExtractionError(
          captures.length > 0 ? "image_order_unverified" : "image_inaccessible",
          captures.length > 0
            ? "已获取图片字节，但无法从页面 DOM 验证轮播顺序。"
            : "帖子图片不可访问或不符合图片安全边界。"
        );
      }

      await mkdir(this.config.imageStorageDir, { recursive: true });
      const acquiredAt = new Date().toISOString();
      const images: SourceImage[] = [];
      for (const [imageOrder, capture] of unique.entries()) {
        const extension = capture.contentType.split("/")[1] === "jpeg"
          ? "jpg"
          : capture.contentType.split("/")[1]!;
        const storagePath = path.resolve(this.config.imageStorageDir, `${capture.hash}.${extension}`);
        try {
          await writeFile(storagePath, capture.bytes, { flag: "wx" });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        }
        images.push({
          id: `img_${capture.hash.slice(0, 24)}`,
          imageOrder,
          imageHash: capture.hash,
          contentType: capture.contentType,
          byteLength: capture.bytes.byteLength,
          storagePath,
          acquiredAt
        });
      }
      const html = await page.content();
      return {
        ...parseXiaohongshuHtml(
          html,
          sourceUrl.toString(),
          finalUrl.toString(),
          this.config.minExtractedChars,
          true
        ),
        images
      };
    } catch (error) {
      if (error instanceof ExtractionError) throw error;
      throw new ExtractionError(
        "page_inaccessible",
        error instanceof Error ? `小红书页面采集失败：${error.message}` : "小红书页面采集失败。"
      );
    } finally {
      await closeQuietly(context);
      await browser.close();
    }
  }
}
