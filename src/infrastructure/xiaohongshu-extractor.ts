import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import type { AppConfig } from "../config.js";
import type { ContentExtractor } from "../domain/ports.js";
import type { ExtractedContent, SourceBlock } from "../domain/types.js";
import { safeFetchText } from "./safe-fetch.js";

export class ExtractionError extends Error {
  constructor(
    readonly code:
      | "insufficient_text"
      | "text_only_boundary"
      | "parse_error"
      | "page_inaccessible"
      | "image_inaccessible"
      | "image_order_unverified"
      | "image_too_large"
      | "unsupported_image_type",
    message: string
  ) {
    super(message);
    this.name = "ExtractionError";
  }
}

export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\r\n?/gu, "\n")
    .replace(/[ \t]+/gu, " ")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

function uniqueBlocks(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const normalized = normalizeText(value);
    if (normalized.length < 8 || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  }).map(normalizeText);
}

function meta($: cheerio.CheerioAPI, names: string[]): string {
  for (const name of names) {
    const value = $(`meta[property="${name}"], meta[name="${name}"]`).first().attr("content");
    if (value?.trim()) return normalizeText(value);
  }
  return "";
}

export function parseXiaohongshuHtml(
  html: string,
  sourceUrl: string,
  canonicalUrl: string,
  minExtractedChars: number,
  allowImageDominant = false
): ExtractedContent {
  const $ = cheerio.load(html);
  $("script,style,noscript,svg,nav,footer,header").remove();
  const title = meta($, ["og:title", "twitter:title"]) || normalizeText($("title").first().text());
  const description = meta($, ["og:description", "description", "twitter:description"]);
  const author = meta($, ["author", "article:author"]);
  const candidates = [
    description,
    ...$("article p, main p, [class*='note'] p, [class*='desc'], [class*='content']")
      .toArray()
      .map((element) => $(element).text())
  ];
  const texts = uniqueBlocks(candidates).filter((text) => text !== title);
  const blocks: SourceBlock[] = texts.map((text, index) => ({
    locator: `block-${String(index + 1).padStart(4, "0")}`,
    order: index,
    text
  }));
  const rawText = normalizeText(blocks.map((block) => block.text).join("\n\n"));
  if (rawText.length < minExtractedChars && !allowImageDominant) {
    const hasImages = $("img").length > 0;
    throw new ExtractionError(
      hasImages ? "text_only_boundary" : "insufficient_text",
      hasImages
        ? "帖子没有足够的可提取文本；图片内容不在当前 MVP 处理范围内。"
        : "帖子没有足够的可提取文本，未生成知识卡片。"
    );
  }
  return {
    sourceUrl,
    canonicalUrl,
    title: title || rawText.slice(0, 60) || "小红书图片收藏",
    ...(author ? { author } : {}),
    blocks,
    rawText,
    contentFingerprint: createHash("sha256").update(rawText).digest("hex"),
    extractedAt: new Date().toISOString()
  };
}

export class XiaohongshuTextExtractor implements ContentExtractor {
  constructor(private readonly config: AppConfig) {}

  async extract(url: string): Promise<ExtractedContent> {
    const response = await safeFetchText(url, this.config);
    return parseXiaohongshuHtml(
      response.body,
      url,
      response.finalUrl,
      this.config.minExtractedChars
    );
  }
}
