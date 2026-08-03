import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { chromium } from "playwright";
import { loadConfig, textOnlyBrowserChannelOption } from "../config.js";
import { assertLoopbackProxy } from "../infrastructure/browser-acquisition.js";

const config = loadConfig();
if (!config.textOnlyBrowserProfileDir) {
  throw new Error("Set TEXT_ONLY_BROWSER_PROFILE_DIR to an ignored local data directory first.");
}
if (!config.browserAcquisitionProxyUrl) {
  throw new Error("Set BROWSER_ACQUISITION_PROXY_URL to the configured credential-free loopback proxy.");
}

const proxy = assertLoopbackProxy(config.browserAcquisitionProxyUrl);
const context = await chromium.launchPersistentContext(config.textOnlyBrowserProfileDir, {
  ...textOnlyBrowserChannelOption(config.textOnlyBrowserChannel),
  headless: false,
  proxy: { server: proxy.origin },
  viewport: { width: 1280, height: 900 },
  locale: "zh-CN"
});

const page = context.pages()[0] ?? await context.newPage();
await page.goto("https://www.xiaohongshu.com/explore", {
  waitUntil: "domcontentloaded",
  timeout: config.fetchTimeoutMs
});

output.write([
  `A dedicated text-only ${config.textOnlyBrowserChannel === "msedge" ? "Microsoft Edge" : "Chromium"} window is open.`,
  "Complete ordinary Xiaohongshu login or verification manually in that window.",
  "This command does not ask for, print, or store your password in the application database.",
  "Press Enter here after the page is usable; the dedicated session will then be closed safely.",
  ""
].join("\n"));

const prompt = createInterface({ input, output });
try {
  await prompt.question("");
} finally {
  prompt.close();
  await context.close();
}
