import { describe, expect, it } from "vitest";
import {
  assertAllowedBrowserRemote,
  assertLoopbackProxy,
  assertMatchingXiaohongshuItemPage,
  selectOrderedCarouselImageUrls
} from "../src/infrastructure/browser-acquisition.js";
import { testConfig } from "./helpers.js";

describe("browser acquisition security boundary", () => {
  it("accepts only credential-free loopback HTTP proxies", () => {
    expect(assertLoopbackProxy("http://127.0.0.1:7897").origin)
      .toBe("http://127.0.0.1:7897");
    expect(() => assertLoopbackProxy("http://user:pass@127.0.0.1:7897")).toThrow();
    expect(() => assertLoopbackProxy("http://192.168.1.10:7897")).toThrow();
    expect(() => assertLoopbackProxy("https://127.0.0.1:7897")).toThrow();
  });

  it("blocks private/TUN or unrelated remote URLs from the browser route", () => {
    const config = testConfig();
    expect(assertAllowedBrowserRemote(
      "https://sns-webpic-qc.xhscdn.com/example.webp",
      config
    ).hostname).toBe("sns-webpic-qc.xhscdn.com");
    expect(() => assertAllowedBrowserRemote("http://198.18.0.1/post", config)).toThrow();
    expect(() => assertAllowedBrowserRemote("https://evil.example/post", config)).toThrow();
    expect(() => assertAllowedBrowserRemote(
      "https://user:pass@www.xiaohongshu.com/explore/test",
      config
    )).toThrow();
  });

  it("requires the final page to match the shared post identity", () => {
    const source = new URL("https://www.xiaohongshu.com/discovery/item/abc123?xsec_token=token");
    expect(() => assertMatchingXiaohongshuItemPage(
      source,
      new URL("https://www.xiaohongshu.com/explore/abc123")
    )).not.toThrow();
    expect(() => assertMatchingXiaohongshuItemPage(
      source,
      new URL("https://www.xiaohongshu.com/explore")
    )).toThrow(/帖子详情页/u);
    expect(() => assertMatchingXiaohongshuItemPage(
      source,
      new URL("https://www.xiaohongshu.com/explore/different")
    )).toThrow(/帖子详情页/u);
  });

  it("keeps only ordered, unique post-carousel images", () => {
    const config = testConfig();
    expect(selectOrderedCarouselImageUrls([
      {
        urls: ["https://sns-webpic-qc.xhscdn.com/last.webp"],
        slideClasses: ["swiper-slide", "swiper-slide-duplicate"]
      },
      {
        urls: [
          "https://sns-webpic-qc.xhscdn.com/first.webp",
          "https://sns-webpic-qc.xhscdn.com/first.webp"
        ],
        slideClasses: ["swiper-slide", "swiper-slide-active"]
      },
      {
        urls: ["https://sns-webpic-qc.xhscdn.com/second.webp"],
        slideClasses: ["swiper-slide", "swiper-slide-next"]
      },
      {
        urls: ["https://evil.example/tracker.png"],
        slideClasses: ["swiper-slide"]
      }
    ], config)).toEqual([
      "https://sns-webpic-qc.xhscdn.com/first.webp",
      "https://sns-webpic-qc.xhscdn.com/second.webp"
    ]);
  });
});
