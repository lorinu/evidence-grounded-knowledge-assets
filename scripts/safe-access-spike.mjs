import { createHash } from "node:crypto";
import net from "node:net";
import { ProxyAgent, fetch } from "undici";

const targetRaw = process.env.SAFE_ACCESS_SPIKE_URL;
const proxyRaw = process.env.SAFE_ACCESS_PROXY_URL;
const maxBytes = Number(process.env.SAFE_ACCESS_MAX_BYTES ?? 2_000_000);
const timeoutMs = Number(process.env.SAFE_ACCESS_TIMEOUT_MS ?? 15_000);
const maxRedirects = Number(process.env.SAFE_ACCESS_MAX_REDIRECTS ?? 3);

if (!targetRaw || !proxyRaw) {
  throw new Error("SAFE_ACCESS_SPIKE_URL and SAFE_ACCESS_PROXY_URL are required.");
}

const pageHosts = new Set(["xiaohongshu.com", "www.xiaohongshu.com", "xhslink.com"]);
const imageHosts = new Set([
  "xhscdn.com",
  "sns-webpic-qc.xhscdn.com",
  "sns-img-qc.xhscdn.com",
  "ci.xiaohongshu.com"
]);

function isAllowedHost(hostname, allowed) {
  const host = hostname.toLowerCase().replace(/\.$/u, "");
  return [...allowed].some((entry) => host === entry || host.endsWith(`.${entry}`));
}

function assertTarget(rawUrl, allowed, label) {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" || url.username || url.password || !isAllowedHost(url.hostname, allowed)) {
    throw new Error(`${label} target is outside the HTTPS allowlist.`);
  }
  return url;
}

function assertTrustedProxy(rawUrl) {
  const url = new URL(rawUrl);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Spike proxy must be an operator-configured HTTP(S) endpoint without inline credentials.");
  }
  if (net.isIP(url.hostname) && !["127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("This local spike accepts only a loopback proxy endpoint.");
  }
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("This local spike accepts only a loopback proxy endpoint.");
  }
  return url;
}

async function readBounded(response, limit) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Response body is unavailable.");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error(`Response exceeded ${limit} bytes.`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((value) => Buffer.from(value)), size);
}

async function boundedFetch(rawUrl, allowedHosts, acceptedTypes, extraHeaders = {}) {
  let url = assertTarget(rawUrl, allowedHosts, "Remote");
  for (let redirect = 0; redirect <= maxRedirects; redirect += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(url, {
        dispatcher,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "EvidenceGroundedKnowledgeAssets/0.2 safe-access-spike",
          "accept": acceptedTypes.join(","),
          ...extraHeaders
        }
      });
    } finally {
      clearTimeout(timer);
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location || redirect === maxRedirects) throw new Error("Redirect validation failed.");
      url = assertTarget(new URL(location, url).toString(), allowedHosts, "Redirect");
      continue;
    }
    if (!response.ok) throw new Error(`Remote returned HTTP ${response.status}.`);
    const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!acceptedTypes.some((type) => contentType === type || contentType.startsWith(`${type}/`))) {
      throw new Error(`Unexpected content type: ${contentType || "missing"}.`);
    }
    return {
      url,
      contentType,
      body: await readBounded(response, maxBytes)
    };
  }
  throw new Error("Redirect limit exceeded.");
}

function discoverImageCandidates(html) {
  const decoded = html
    .replaceAll("\\u002F", "/")
    .replaceAll("\\/", "/")
    .replaceAll("\\u0026", "&")
    .replaceAll("&amp;", "&");
  const matches = decoded.match(/https:\/\/[^"'<>\\\s]+/gu) ?? [];
  const seen = new Set();
  const candidates = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[),;]+$/u, "");
    try {
      const url = assertTarget(cleaned, imageHosts, "Image");
      if (!seen.has(url.toString())) {
        seen.add(url.toString());
        candidates.push(url);
      }
    } catch {
      // Non-image and non-allowlisted URLs are intentionally ignored.
    }
  }
  return candidates;
}

const proxy = assertTrustedProxy(proxyRaw);
const dispatcher = new ProxyAgent(proxy.toString());
const report = {
  transport: {
    mode: "operator-configured-loopback-http-proxy",
    proxyHost: proxy.hostname,
    proxyPort: proxy.port,
    syntheticRangeAllowedAsDestination: false
  },
  page: {},
  image: {},
  failure: null
};

try {
  const page = await boundedFetch(targetRaw, pageHosts, ["text/html", "application/xhtml+xml"]);
  const html = page.body.toString("utf8");
  const candidates = discoverImageCandidates(html);
  const candidateHosts = Object.entries(
    candidates.reduce((counts, candidate) => {
      counts[candidate.hostname] = (counts[candidate.hostname] ?? 0) + 1;
      return counts;
    }, {})
  ).sort((left, right) => right[1] - left[1]);
  report.page = {
    status: "fetched",
    finalHost: page.url.hostname,
    finalPathPattern: page.url.pathname.replace(/[0-9a-f]{24}/giu, ":id"),
    contentType: page.contentType,
    bytes: page.body.byteLength,
    sha256: createHash("sha256").update(page.body).digest("hex"),
    imageCandidateCount: candidates.length,
    imageCandidateHosts: candidateHosts
  };

  let imageFailure;
  const imageAttempts = [];
  for (let index = 0; index < Math.min(candidates.length, 30); index += 1) {
    try {
      const image = await boundedFetch(
        candidates[index].toString(),
        imageHosts,
        ["image/jpeg", "image/png", "image/webp", "image/avif"],
        { "referer": page.url.origin }
      );
      if (image.body.byteLength < 20_000) {
        throw new Error("Candidate is too small to be a post-content image.");
      }
      report.image = {
        status: "fetched",
        candidateOrder: index,
        finalHost: image.url.hostname,
        contentType: image.contentType,
        bytes: image.body.byteLength,
        sha256: createHash("sha256").update(image.body).digest("hex")
      };
      imageAttempts.push({ candidateOrder: index, host: image.url.hostname, result: "accepted" });
      break;
    } catch (error) {
      imageFailure = error;
      imageAttempts.push({
        candidateOrder: index,
        host: candidates[index].hostname,
        pathExtension: candidates[index].pathname.split(".").pop()?.slice(0, 8) ?? "",
        queryKeys: [...candidates[index].searchParams.keys()].slice(0, 8),
        result: "rejected",
        reason: error instanceof Error ? error.message : "unknown"
      });
    }
  }
  report.imageAttempts = imageAttempts;
  if (report.image.status !== "fetched") {
    throw new Error(
      candidates.length === 0
        ? "No allowlisted image candidate was found in the page snapshot."
        : `No candidate image passed bounded fetching: ${imageFailure instanceof Error ? imageFailure.message : "unknown"}`
    );
  }
} catch (error) {
  report.failure = {
    type: error instanceof Error ? error.name : "Error",
    message: error instanceof Error ? error.message : "Unknown safe-access spike failure"
  };
  process.exitCode = 1;
} finally {
  await dispatcher.close();
}

console.log(JSON.stringify(report, null, 2));
