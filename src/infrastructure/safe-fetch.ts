import dns from "node:dns/promises";
import net from "node:net";
import type { AppConfig } from "../config.js";

export type FetchFailureCode =
  | "invalid_url"
  | "unsupported_source"
  | "unsafe_destination"
  | "redirect_limit"
  | "response_too_large"
  | "request_timeout"
  | "http_error";

export class SafeFetchError extends Error {
  constructor(
    readonly code: FetchFailureCode,
    message: string
  ) {
    super(message);
    this.name = "SafeFetchError";
  }
}

function ipv4ToNumber(address: string): number {
  return address.split(".").reduce((value, octet) => (value << 8) + Number(octet), 0) >>> 0;
}

function inIpv4Range(address: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipv4ToNumber(address) & mask) === (ipv4ToNumber(base) & mask);
}

export function isPrivateOrLocalAddress(address: string): boolean {
  const version = net.isIP(address);
  if (version === 4) {
    return [
      ["0.0.0.0", 8],
      ["10.0.0.0", 8],
      ["100.64.0.0", 10],
      ["127.0.0.0", 8],
      ["169.254.0.0", 16],
      ["172.16.0.0", 12],
      ["192.0.0.0", 24],
      ["192.168.0.0", 16],
      ["198.18.0.0", 15],
      ["224.0.0.0", 4]
    ].some(([base, bits]) => inIpv4Range(address, String(base), Number(bits)));
  }
  if (version === 6) {
    const normalized = address.toLowerCase();
    return normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fe80:") ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("::ffff:127.") ||
      normalized.startsWith("::ffff:10.") ||
      normalized.startsWith("::ffff:192.168.");
  }
  return true;
}

export function isAllowedHost(hostname: string, allowedHosts: ReadonlySet<string>): boolean {
  const host = hostname.toLowerCase().replace(/\.$/u, "");
  return [...allowedHosts].some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

export function parseSupportedUrl(rawUrl: string, allowedHosts: ReadonlySet<string>): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SafeFetchError("invalid_url", "请输入有效的小红书分享链接。");
  }
  if (url.protocol !== "https:" || !isAllowedHost(url.hostname, allowedHosts)) {
    throw new SafeFetchError("unsupported_source", "当前仅支持允许列表中的 HTTPS 小红书链接。");
  }
  if (url.username || url.password) {
    throw new SafeFetchError("invalid_url", "链接不能包含用户名或密码。");
  }
  return url;
}

export interface SafeFetchResult {
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
}

export interface SafeFetchDependencies {
  lookup: typeof dns.lookup;
  fetchImpl: typeof fetch;
}

const defaultDependencies: SafeFetchDependencies = {
  lookup: dns.lookup,
  fetchImpl: fetch
};

async function assertPublicDestinationWith(url: URL, lookup: typeof dns.lookup) {
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(url.hostname, { all: true, verbatim: true }) as Array<{ address: string }>;
  } catch {
    throw new SafeFetchError("unsafe_destination", "无法验证链接目标。");
  }
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateOrLocalAddress(address))) {
    throw new SafeFetchError("unsafe_destination", "链接目标不符合安全访问规则。");
  }
}

export async function safeFetchText(
  rawUrl: string,
  config: AppConfig,
  dependencies: SafeFetchDependencies = defaultDependencies
): Promise<SafeFetchResult> {
  let url = parseSupportedUrl(rawUrl, config.allowedSourceHosts);
  for (let redirect = 0; redirect <= config.fetchMaxRedirects; redirect += 1) {
    await assertPublicDestinationWith(url, dependencies.lookup);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.fetchTimeoutMs);
    let response: Response;
    try {
      response = await dependencies.fetchImpl(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "EvidenceGroundedKnowledgeAssets/0.1 (+text-only MVP)",
          "accept": "text/html,application/xhtml+xml"
        }
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new SafeFetchError("request_timeout", "内容读取超时，请稍后重试。");
      }
      throw new SafeFetchError("http_error", `内容读取失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      clearTimeout(timeout);
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new SafeFetchError("http_error", "重定向响应缺少目标地址。");
      if (redirect === config.fetchMaxRedirects) {
        throw new SafeFetchError("redirect_limit", "链接重定向次数超过限制。");
      }
      const next = new URL(location, url);
      url = parseSupportedUrl(next.toString(), config.allowedSourceHosts);
      continue;
    }

    if (!response.ok) {
      throw new SafeFetchError("http_error", `来源返回 HTTP ${response.status}。`);
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
      throw new SafeFetchError("http_error", "来源没有返回可处理的网页文本。");
    }
    const reader = response.body?.getReader();
    if (!reader) throw new SafeFetchError("http_error", "来源响应没有可读取内容。");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > config.fetchMaxBytes) {
        await reader.cancel();
        throw new SafeFetchError("response_too_large", "来源内容超过允许大小。");
      }
      chunks.push(value);
    }
    const joined = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      joined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return {
      finalUrl: url.toString(),
      status: response.status,
      contentType,
      body: new TextDecoder().decode(joined)
    };
  }
  throw new SafeFetchError("redirect_limit", "链接重定向次数超过限制。");
}
