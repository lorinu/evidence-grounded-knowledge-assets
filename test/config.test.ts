import { describe, expect, it } from "vitest";
import { loadConfig, publicConfig, textOnlyBrowserChannelOption } from "../src/config.js";

describe("configuration", () => {
  it("loads deterministic fake providers by default", () => {
    const config = loadConfig({ DATABASE_PATH: ":memory:" });
    expect(config.llmProvider).toBe("fake");
    expect(config.ocrProvider).toBe("fake");
    expect(config.ocrModel).toBe("qwen-vl-ocr-2025-11-20");
    expect(config.embeddingProvider).toBe("fake");
    expect(config.allowedSourceHosts.has("xiaohongshu.com")).toBe(true);
    expect(config.textOnlyBrowserChannel).toBe("chromium");
    expect(config.textOnlyBrowserProfileDir).toBeUndefined();
    expect(config.textOnlyBrowserHeadless).toBe(true);
  });

  it("loads an opt-in local text-only browser profile without exposing it publicly", () => {
    const config = loadConfig({
      DATABASE_PATH: ":memory:",
      TEXT_ONLY_BROWSER_CHANNEL: "msedge",
      TEXT_ONLY_BROWSER_PROFILE_DIR: "./data/text-only-edge-profile",
      TEXT_ONLY_BROWSER_HEADLESS: "false"
    });
    expect(config.textOnlyBrowserChannel).toBe("msedge");
    expect(config.textOnlyBrowserProfileDir).toMatch(/data[\\/]text-only-edge-profile$/u);
    expect(config.textOnlyBrowserHeadless).toBe(false);
    expect(publicConfig(config)).not.toHaveProperty("textOnlyBrowserProfileDir");
    expect(publicConfig(config)).not.toHaveProperty("textOnlyBrowserChannel");
  });

  it("rejects an unsupported text-only browser channel", () => {
    expect(() => loadConfig({
      DATABASE_PATH: ":memory:",
      TEXT_ONLY_BROWSER_CHANNEL: "chrome"
    })).toThrow();
  });

  it("maps only the Edge selection to a Playwright channel override", () => {
    expect(textOnlyBrowserChannelOption("chromium")).toEqual({});
    expect(textOnlyBrowserChannelOption("msedge")).toEqual({ channel: "msedge" });
  });

  it("exposes no secret-bearing environment values", () => {
    const config = loadConfig({
      DATABASE_PATH: ":memory:",
      DEEPSEEK_API_KEY: "must-not-leak-deepseek",
      DASHSCOPE_API_KEY: "must-not-leak-dashscope"
    });
    expect(JSON.stringify(publicConfig(config))).not.toContain("must-not-leak-deepseek");
    expect(JSON.stringify(publicConfig(config))).not.toContain("must-not-leak-dashscope");
  });

  it("accepts the production provider split without exposing credentials", () => {
    const config = loadConfig({
      DATABASE_PATH: ":memory:",
      LLM_PROVIDER: "deepseek",
      LLM_MODEL: "deepseek-v4-flash",
      DEEPSEEK_API_KEY: "deepseek-secret",
      OCR_PROVIDER: "qwen",
      OCR_MODEL: "qwen-vl-ocr-2025-11-20",
      DASHSCOPE_API_KEY: "dashscope-secret"
    });
    expect(config.llmProvider).toBe("deepseek");
    expect(config.ocrProvider).toBe("qwen");
    expect(config.ocrModel).toBe("qwen-vl-ocr-2025-11-20");
    expect(publicConfig(config)).not.toHaveProperty("llmApiKey");
    expect(publicConfig(config)).not.toHaveProperty("ocrApiKey");
  });
});
