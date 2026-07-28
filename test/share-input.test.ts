import { describe, expect, it } from "vitest";
import {
  normalizeSourceInput,
  ShareInputError
} from "../src/infrastructure/share-input.js";
import { testConfig } from "./helpers.js";

const allowedHosts = testConfig().allowedSourceHosts;
const maxChars = testConfig().sourceInputMaxChars;
const discoveryUrl = "https://www.xiaohongshu.com/discovery/item/6a50e92d0000000011011b9b"
  + "?source=webshare&xhsshare=pc_web&xsec_token=fixture=&xsec_source=pc_share";

describe("Xiaohongshu share-input normalization", () => {
  it("preserves a pure URL for acquisition and removes its query from persistence", () => {
    expect(normalizeSourceInput(discoveryUrl, allowedHosts, maxChars)).toEqual({
      acquisitionUrl: discoveryUrl,
      safeSourceUrl: "https://www.xiaohongshu.com/discovery/item/6a50e92d0000000011011b9b"
    });
  });

  it("extracts one URL from a realistic complete share message", () => {
    const shareText = [
      "70 【AI产品经理面试题：什么场景下不适合用 RAG？ - 示例作者 | 小红书】",
      "😆 syntheticShareCode 😆",
      discoveryUrl
    ].join(" ");

    const result = normalizeSourceInput(shareText, allowedHosts, maxChars);

    expect(result.acquisitionUrl).toBe(discoveryUrl);
    expect(result.safeSourceUrl).not.toContain("?");
    expect(JSON.stringify(result)).not.toContain("syntheticShareCode");
  });

  it("supports embedded short links and trims adjacent share punctuation", () => {
    expect(normalizeSourceInput(
      "复制这条内容 https://xhslink.com/a1B2c3。）",
      allowedHosts,
      maxChars
    )).toEqual({
      acquisitionUrl: "https://xhslink.com/a1B2c3",
      safeSourceUrl: "https://xhslink.com/a1B2c3"
    });
    expect(normalizeSourceInput(
      `${discoveryUrl}.`,
      allowedHosts,
      maxChars
    ).acquisitionUrl).toBe(discoveryUrl);
  });

  it("deduplicates repeated identical supported URLs", () => {
    const result = normalizeSourceInput(
      `${discoveryUrl}\n再次粘贴：${discoveryUrl}`,
      allowedHosts,
      maxChars
    );

    expect(result.acquisitionUrl).toBe(discoveryUrl);
  });

  it.each([
    {
      input: "只有标题和分享码，没有链接",
      code: "source_url_missing"
    },
    {
      input: "https://example.com/not-supported",
      code: "unsupported_source"
    },
    {
      input: "http://www.xiaohongshu.com/explore/insecure",
      code: "unsupported_source"
    },
    {
      input: "https://www.xiaohongshu.com/explore/one https://xhslink.com/two",
      code: "multiple_supported_sources"
    },
    {
      input: "x".repeat(maxChars + 1),
      code: "source_input_too_large"
    }
  ])("returns $code without echoing the input", ({ input, code }) => {
    let caught: unknown;
    try {
      normalizeSourceInput(input, allowedHosts, maxChars);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ShareInputError);
    expect(caught).toMatchObject({ code });
    expect((caught as Error).message).not.toContain(input);
  });
});
