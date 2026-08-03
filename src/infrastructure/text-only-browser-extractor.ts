import * as cheerio from "cheerio";
import { chromium, type Browser, type BrowserContext } from "playwright";
import { textOnlyBrowserChannelOption, type AppConfig } from "../config.js";
import type { NormalizedSourceInput } from "../domain/types.js";
import type { TextOnlyExtractor } from "../domain/text-only-ports.js";
import {
  TEXT_ONLY_UNSUPPORTED_REASON,
  type TextOnlyExtraction,
  type TextOnlyExtractionDiagnostics
} from "../domain/text-only-card.js";
import {
  assertAllowedBrowserRemote,
  assertLoopbackProxy,
  assertMatchingXiaohongshuItemPage
} from "./browser-acquisition.js";
import { isAllowedHost, parseSupportedUrl } from "./safe-fetch.js";
import { stripUrlQueryAndFragment } from "./share-input.js";
import { normalizeText } from "./xiaohongshu-extractor.js";

export type TextOnlyExtractionFailureCode = "unsupported" | "page_inaccessible" | "parse_error";

export class TextOnlyExtractionError extends Error {
  constructor(
    readonly code: TextOnlyExtractionFailureCode,
    message: string,
    readonly partial?: Partial<TextOnlyExtraction>
  ) {
    super(message);
    this.name = "TextOnlyExtractionError";
  }
}

const riskChallengePatterns = [
  /IP存在风险/iu,
  /IP瀛樺湪椋庨櫓/iu,
  /300012/u
];

const loginPromptPattern = /账号登录|登录后查看|登录后参与评论|手机号登录|扫码登录/iu;
const verificationPattern = /安全验证|验证码|访问异常/iu;
const unavailablePattern = /内容不存在|笔记不存在|已删除|暂时无法查看|当前笔记暂时无法浏览/iu;

const boilerplatePatterns = [
  /^(?:首页|发现|发布|通知|我|登录|注册)$/u,
  /^(?:用户协议|隐私政策|侵权投诉|社区规范|儿童青少年个人信息保护规则)$/u,
  /^(?:展开|收起|查看全部|更多|分享|收藏|点赞|评论|说点什么)$/u,
  /^(?:小红书|你的生活兴趣社区|打开小红书看更多|扫码打开小红书)$/u,
  /^(?:©|Copyright|ICP备案|网络文化经营许可证)/iu,
  /^(?:共\s*\d+\s*条评论|暂无评论|登录后参与评论)/u
];

function meta($: cheerio.CheerioAPI, names: string[]): string[] {
  return names.flatMap((name) => {
    const value = $(`meta[property="${name}"], meta[name="${name}"]`).first().attr("content");
    return value?.trim() ? [normalizeText(value)] : [];
  });
}

function cleanedLines(value: string): string[] {
  return normalizeText(value)
    .split(/\n+/u)
    .map((line) => {
      let normalized = normalizeText(line);
      while (
        normalized.length > 0
        && normalized.length % 2 === 0
        && normalized.slice(0, normalized.length / 2) === normalized.slice(normalized.length / 2)
      ) normalized = normalized.slice(0, normalized.length / 2);
      return normalized;
    })
    .filter((line) => line.length >= 8 && !boilerplatePatterns.some((pattern) => pattern.test(line)));
}

export function deduplicateTextCandidates(values: string[]): string[] {
  const ordered = values.flatMap(cleanedLines);
  return ordered.filter((candidate, index) => {
    if (ordered.findIndex((value) => value === candidate) !== index) return false;
    return !ordered.some((other, otherIndex) => (
      otherIndex !== index
      && other.length > candidate.length
      && other.includes(candidate)
    ));
  });
}

function chooseTitle(candidates: string[], body: string): string {
  for (const candidate of candidates.map(normalizeText)) {
    if (!candidate || candidate.length > 160) continue;
    if (boilerplatePatterns.some((pattern) => pattern.test(candidate))) continue;
    if (candidate === body || (candidate.length > 80 && body.startsWith(candidate))) continue;
    return candidate;
  }
  return "";
}

function isSubstantive(value: string): boolean {
  const compact = value.replace(/[\s\p{P}\p{S}]/gu, "");
  return compact.length >= 20;
}

function removeLoginChrome($: cheerio.CheerioAPI): void {
  $("[role='dialog'], [class*='login'], [class*='modal'], [class*='mask']").each((_index, element) => {
    if (loginPromptPattern.test(normalizeText($(element).text()))) $(element).remove();
  });
}

export function parseTextOnlyHtml(options: {
  html: string;
  sourceUrl: string;
  canonicalUrl: string;
  minBodyChars: number;
  blockedImageMediaRequests?: number;
}): TextOnlyExtraction {
  const $ = cheerio.load(options.html);
  const visible = normalizeText($.root().text());
  if (riskChallengePatterns.some((pattern) => pattern.test(visible))) {
    throw new TextOnlyExtractionError("page_inaccessible", "小红书返回了 IP 风险控制（300012），本次采集已停止且不会自动重试。");
  }
  const hasLoginPrompt = loginPromptPattern.test(visible);
  const hasVerificationPrompt = verificationPattern.test(visible);
  const hasUnavailablePrompt = unavailablePattern.test(visible);

  const titleCandidates = [
    ...meta($, ["og:title", "twitter:title"]),
    normalizeText($("h1").first().text()),
    normalizeText($("title").first().text())
  ];
  const descriptionCandidates = meta($, ["og:description", "description", "twitter:description"]);
  removeLoginChrome($);
  $("script,style,noscript,svg,nav,footer,header,aside,form").remove();
  const domCandidates = $(
    "#detail-desc, [data-testid='note-content'], .note-content .desc, .note-content, article, main, [class*='note'] [class*='desc'], [class*='content'] p"
  ).toArray().map((element) => $(element).text());
  const blocks = deduplicateTextCandidates([...descriptionCandidates, ...domCandidates]);
  const substantive = blocks.filter(isSubstantive);
  const body = normalizeText(substantive.join("\n\n"));
  const title = chooseTitle(titleCandidates, body);
  const diagnostics: TextOnlyExtractionDiagnostics = {
    blockedImageMediaRequests: options.blockedImageMediaRequests ?? 0,
    rawCandidateCount: descriptionCandidates.length + domCandidates.length,
    survivingBlockCount: substantive.length,
    cleanedBodyChars: body.length
  };
  const partial: TextOnlyExtraction = {
    title,
    body,
    sourceUrl: options.sourceUrl,
    canonicalUrl: options.canonicalUrl,
    extractedAt: new Date().toISOString(),
    diagnostics
  };
  if (substantive.length === 0 || body.length < options.minBodyChars) {
    if (hasVerificationPrompt) {
      throw new TextOnlyExtractionError(
        "page_inaccessible",
        "页面只提供安全验证提示，未找到可直接提取的帖子正文。",
        partial
      );
    }
    if (hasUnavailablePrompt) {
      throw new TextOnlyExtractionError(
        "page_inaccessible",
        "小红书当前未提供可访问的帖子正文（页面报告帖子暂时不可浏览或不存在）。",
        partial
      );
    }
    if (hasLoginPrompt) {
      throw new TextOnlyExtractionError(
        "page_inaccessible",
        "页面只提供登录提示，未找到可直接提取的帖子正文。",
        partial
      );
    }
    throw new TextOnlyExtractionError("unsupported", TEXT_ONLY_UNSUPPORTED_REASON, partial);
  }
  return partial;
}

function itemId(url: URL): string | undefined {
  return url.pathname.match(/^\/(?:discovery\/item|explore)\/([a-zA-Z0-9]+)\/?$/u)?.[1];
}

export function assertTextOnlyFinalPost(source: URL, finalUrl: URL): void {
  const errorCode = finalUrl.searchParams.get("error_code");
  if (errorCode === "300012" || finalUrl.pathname.startsWith("/website-login/error")) {
    throw new TextOnlyExtractionError(
      "page_inaccessible",
      "小红书返回了登录或 IP 风险控制页面，本次采集已停止且不会自动重试。"
    );
  }
  if (errorCode === "300031" || finalUrl.pathname.startsWith("/404")) {
    throw new TextOnlyExtractionError(
      "page_inaccessible",
      "小红书当前报告该帖子暂时无法浏览，未取得正文。"
    );
  }
  if (itemId(source)) {
    assertMatchingXiaohongshuItemPage(source, finalUrl);
    return;
  }
  if (!itemId(finalUrl)) {
    throw new TextOnlyExtractionError("page_inaccessible", "分享链接没有停留在可验证的帖子详情页。");
  }
}

async function closeQuietly(context: BrowserContext | undefined): Promise<void> {
  try {
    await context?.close();
  } catch {
    // Cleanup must not replace the classified extraction outcome.
  }
}

export class BrowserTextOnlyExtractor implements TextOnlyExtractor {
  constructor(private readonly config: AppConfig) {}

  async extract(source: NormalizedSourceInput): Promise<TextOnlyExtraction> {
    const sourceUrl = parseSupportedUrl(source.acquisitionUrl, this.config.allowedSourceHosts);
    if (!this.config.browserAcquisitionProxyUrl) {
      throw new TextOnlyExtractionError("page_inaccessible", "当前浏览器采集需要配置 loopback 代理地址。");
    }
    const proxy = assertLoopbackProxy(this.config.browserAcquisitionProxyUrl);
    let browser: Browser | undefined;
    let context: BrowserContext | undefined;
    let blockedImageMediaRequests = 0;
    try {
      if (this.config.textOnlyBrowserProfileDir) {
        context = await chromium.launchPersistentContext(this.config.textOnlyBrowserProfileDir, {
          ...textOnlyBrowserChannelOption(this.config.textOnlyBrowserChannel),
          headless: this.config.textOnlyBrowserHeadless,
          proxy: { server: proxy.origin },
          viewport: { width: 1280, height: 900 },
          locale: "zh-CN"
        });
      } else {
        browser = await chromium.launch({
          ...textOnlyBrowserChannelOption(this.config.textOnlyBrowserChannel),
          headless: this.config.textOnlyBrowserHeadless,
          proxy: { server: proxy.origin }
        });
        context = await browser.newContext({
          viewport: { width: 1280, height: 900 },
          locale: "zh-CN"
        });
      }
      const page = await context.newPage();
      await page.route("**/*", async (route) => {
        const request = route.request();
        if (["image", "media"].includes(request.resourceType())) {
          blockedImageMediaRequests += 1;
          await route.abort("blockedbyclient");
          return;
        }
        const requested = request.url();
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
      await page.goto(sourceUrl.toString(), {
        waitUntil: "domcontentloaded",
        timeout: this.config.fetchTimeoutMs
      });
      await page.waitForTimeout(Math.min(8_000, this.config.fetchTimeoutMs));
      const finalUrl = assertAllowedBrowserRemote(page.url(), this.config);
      if (!isAllowedHost(finalUrl.hostname, this.config.allowedSourceHosts)) {
        throw new TextOnlyExtractionError("page_inaccessible", "页面最终地址不在来源允许列表。");
      }
      assertTextOnlyFinalPost(sourceUrl, finalUrl);
      return parseTextOnlyHtml({
        html: await page.content(),
        sourceUrl: source.safeSourceUrl,
        canonicalUrl: stripUrlQueryAndFragment(finalUrl.toString(), source.safeSourceUrl),
        minBodyChars: this.config.minTextOnlyBodyChars,
        blockedImageMediaRequests
      });
    } catch (error) {
      if (error instanceof TextOnlyExtractionError) throw error;
      throw new TextOnlyExtractionError(
        "page_inaccessible",
        error instanceof Error ? `小红书页面纯文本采集失败：${error.message}` : "小红书页面纯文本采集失败。"
      );
    } finally {
      await closeQuietly(context);
      await browser?.close();
    }
  }
}
