import { createHash } from "node:crypto";
import net from "node:net";
import { chromium } from "@playwright/test";

const targetRaw = process.env.SAFE_ACCESS_SPIKE_URL;
const proxyRaw = process.env.SAFE_ACCESS_PROXY_URL;
const timeoutMs = Number(process.env.SAFE_ACCESS_TIMEOUT_MS ?? 20_000);
const maxImageBytes = Number(process.env.SAFE_ACCESS_MAX_IMAGE_BYTES ?? 8_000_000);

if (!targetRaw || !proxyRaw) {
  throw new Error("SAFE_ACCESS_SPIKE_URL and SAFE_ACCESS_PROXY_URL are required.");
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
  if (url.protocol !== "http:" || url.username || url.password) {
    throw new Error("The local browser spike requires a credential-free HTTP proxy.");
  }
  if (
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    (net.isIP(url.hostname) && !["127.0.0.1", "::1"].includes(url.hostname))
  ) {
    throw new Error("The local browser spike accepts only a loopback proxy endpoint.");
  }
  return url;
}

const target = assertRemote(targetRaw);
const proxy = assertProxy(proxyRaw);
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
const imageRecords = [];
let pageRecord;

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

page.on("response", async (response) => {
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
    if (!contentType.startsWith("image/") || contentType === "image/x-icon") return;
    const body = await response.body();
    if (body.byteLength < 20_000 || body.byteLength > maxImageBytes) return;
    imageRecords.push({
      orderObserved: imageRecords.length,
      host: url.hostname,
      contentType,
      bytes: body.byteLength,
      sha256: createHash("sha256").update(body).digest("hex")
    });
  } catch {
    // Aborted, cached and unreadable responses are not evidence.
  }
});

let failure = null;
try {
  await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: timeoutMs });
  await page.waitForTimeout(8_000);
} catch (error) {
  failure = error instanceof Error ? error.message : "Unknown browser acquisition failure";
}

await context.close();
await browser.close();

const report = {
  transport: {
    mode: "allowlist-constrained-headless-browser-over-loopback-proxy",
    proxyHost: proxy.hostname,
    proxyPort: proxy.port,
    syntheticRangeAllowedAsDestination: false
  },
  page: pageRecord ?? null,
  images: imageRecords.slice(0, 20),
  blockedThirdPartyHostCount: blockedHosts.size,
  failure
};

if (!pageRecord || imageRecords.length === 0) process.exitCode = 1;
console.log(JSON.stringify(report, null, 2));
