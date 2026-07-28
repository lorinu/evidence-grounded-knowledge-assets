import dns from "node:dns/promises";
import { describe, expect, it, vi } from "vitest";
import {
  isPrivateOrLocalAddress,
  parseSupportedUrl,
  safeFetchText,
  SafeFetchError
} from "../src/infrastructure/safe-fetch.js";
import { testConfig } from "./helpers.js";

const publicLookup = (async () => [{ address: "93.184.216.34", family: 4 }]) as unknown as typeof dns.lookup;

describe("safe remote fetching", () => {
  it("rejects malformed and unsupported URLs before fetching", () => {
    const allowed = testConfig().allowedSourceHosts;
    expect(() => parseSupportedUrl("not-a-url", allowed)).toThrow(SafeFetchError);
    expect(() => parseSupportedUrl("https://example.com/post", allowed)).toThrow("当前仅支持");
    expect(() => parseSupportedUrl("http://www.xiaohongshu.com/post", allowed)).toThrow("当前仅支持");
  });

  it("recognizes local, private and link-local addresses", () => {
    for (const address of ["127.0.0.1", "10.0.0.5", "172.16.1.2", "192.168.1.3", "169.254.1.1", "::1", "fe80::1"]) {
      expect(isPrivateOrLocalAddress(address)).toBe(true);
    }
    expect(isPrivateOrLocalAddress("93.184.216.34")).toBe(false);
  });

  it("blocks a destination resolving to a private address", async () => {
    const lookup = (async () => [{ address: "127.0.0.1", family: 4 }]) as unknown as typeof dns.lookup;
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    await expect(safeFetchText("https://www.xiaohongshu.com/post", testConfig(), {
      lookup,
      fetchImpl
    })).rejects.toMatchObject({ code: "unsafe_destination" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("revalidates redirect hosts and rejects a disallowed redirect", async () => {
    const fetchImpl = (async () => new Response(null, {
      status: 302,
      headers: { location: "https://example.com/internal" }
    })) as typeof fetch;
    await expect(safeFetchText("https://www.xiaohongshu.com/post", testConfig(), {
      lookup: publicLookup,
      fetchImpl
    })).rejects.toMatchObject({ code: "unsupported_source" });
  });

  it("rejects oversized responses", async () => {
    const config = testConfig({ fetchMaxBytes: 32 });
    const fetchImpl = (async () => new Response("x".repeat(100), {
      status: 200,
      headers: { "content-type": "text/html" }
    })) as typeof fetch;
    await expect(safeFetchText("https://www.xiaohongshu.com/post", config, {
      lookup: publicLookup,
      fetchImpl
    })).rejects.toMatchObject({ code: "response_too_large" });
  });

  it("returns a bounded HTML response", async () => {
    const fetchImpl = (async () => new Response("<html><body>supported text</body></html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" }
    })) as typeof fetch;
    const result = await safeFetchText("https://www.xiaohongshu.com/post", testConfig(), {
      lookup: publicLookup,
      fetchImpl
    });
    expect(result.body).toContain("supported text");
  });
});
