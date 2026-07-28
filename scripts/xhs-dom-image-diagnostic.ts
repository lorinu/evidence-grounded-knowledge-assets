import { readFile } from "node:fs/promises";
import net from "node:net";
import { chromium } from "playwright";
import { loadConfig } from "../src/config.js";
import { assertAllowedBrowserRemote } from "../src/infrastructure/browser-acquisition.js";

async function loadDotEnv(): Promise<void> {
  const contents = await readFile(".env", "utf8");
  for (const line of contents.split(/\r?\n/u)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=(.*)\s*$/u);
    if (!match || process.env[match[1]!]) continue;
    process.env[match[1]!] = match[2]!.trim().replace(/^(['"])(.*)\1$/u, "$2");
  }
}

await loadDotEnv();
const sourceUrl = process.env.LIVE_XHS_URL;
if (!sourceUrl) throw new Error("LIVE_XHS_URL is required.");
const config = loadConfig(process.env);
if (!config.browserAcquisitionProxyUrl) throw new Error("Browser proxy is required.");
const proxy = new URL(config.browserAcquisitionProxyUrl);
if (
  proxy.protocol !== "http:"
  || proxy.username
  || proxy.password
  || !["localhost", "127.0.0.1", "::1"].includes(proxy.hostname)
  || (net.isIP(proxy.hostname) && !["127.0.0.1", "::1"].includes(proxy.hostname))
) {
  throw new Error("Only a credential-free loopback HTTP proxy is accepted.");
}

const browser = await chromium.launch({ headless: true, proxy: { server: proxy.origin } });
const context = await browser.newContext({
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
    assertAllowedBrowserRemote(requested, config);
    await route.continue();
  } catch {
    await route.abort("blockedbyclient");
  }
});

try {
  await page.goto(sourceUrl, {
    waitUntil: "domcontentloaded",
    timeout: config.fetchTimeoutMs
  });
  await page.waitForTimeout(Math.min(8_000, config.fetchTimeoutMs));
  const report = await page.evaluate(`(() => {
    const safeUrl = (raw) => {
      if (raw.startsWith("data:")) return "data:omitted";
      if (raw.startsWith("blob:")) return "blob:omitted";
      try {
        const url = new URL(raw);
        return url.hostname + url.pathname;
      } catch {
        return "invalid";
      }
    };
    const ancestry = (element) => {
      const values = [];
      let current = element;
      for (let depth = 0; current && depth < 6; depth += 1) {
        values.push(current.tagName.toLowerCase() + "." + String(current.className).trim().replace(/\\s+/gu, "."));
        current = current.parentElement;
      }
      return values;
    };
    const images = Array.from(document.images).map((image, index) => ({
      index,
      source: safeUrl(image.currentSrc || image.src),
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      clientWidth: Math.round(image.getBoundingClientRect().width),
      clientHeight: Math.round(image.getBoundingClientRect().height),
      ancestry: ancestry(image)
    }));
    return {
      finalPath: new URL(location.href).pathname,
      totalImageCount: images.length,
      images: images.filter((image) => image.source.includes("xhscdn.com")).slice(0, 80),
      carouselCandidates: Array.from(document.querySelectorAll(
        '[class*="swiper"],[class*="slider"],[class*="carousel"],[class*="note-content"]'
      )).map((element) => ({
        descriptor: element.tagName.toLowerCase() + "." + String(element.className).trim().replace(/\\s+/gu, "."),
        imageCount: element.querySelectorAll("img").length
      })).slice(0, 80)
    };
  })()`);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally {
  await context.close();
  await browser.close();
}
