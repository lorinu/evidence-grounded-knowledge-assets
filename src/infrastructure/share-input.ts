import type { NormalizedSourceInput } from "../domain/types.js";
import { isAllowedHost } from "./safe-fetch.js";

export type ShareInputFailureCode =
  | "source_url_missing"
  | "unsupported_source"
  | "multiple_supported_sources"
  | "source_input_too_large";

export class ShareInputError extends Error {
  constructor(
    readonly code: ShareInputFailureCode,
    message: string
  ) {
    super(message);
    this.name = "ShareInputError";
  }
}

const urlCandidatePattern = /https?:\/\/[^\s<>"'`]+/giu;
const trailingSharePunctuation = /[),.!?;:\]}>，。！？；：、）》】」』]+$/u;

function trimAdjacentSharePunctuation(value: string): string {
  return value.replace(trailingSharePunctuation, "");
}

function safeSourceIdentity(url: URL): string {
  const safe = new URL(url);
  safe.search = "";
  safe.hash = "";
  return safe.toString();
}

export function normalizeSourceInput(
  rawInput: string,
  allowedSourceHosts: ReadonlySet<string>,
  maxChars: number
): NormalizedSourceInput {
  if (rawInput.length > maxChars) {
    throw new ShareInputError(
      "source_input_too_large",
      `分享内容不能超过 ${maxChars} 个字符。`
    );
  }

  const rawCandidates = rawInput.match(urlCandidatePattern) ?? [];
  if (rawCandidates.length === 0) {
    throw new ShareInputError(
      "source_url_missing",
      "没有找到小红书链接，请粘贴小红书分享内容或链接。"
    );
  }

  const supported = new Map<string, URL>();
  for (const rawCandidate of rawCandidates) {
    const candidate = trimAdjacentSharePunctuation(rawCandidate);
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      continue;
    }
    if (
      url.protocol !== "https:"
      || url.username
      || url.password
      || !isAllowedHost(url.hostname, allowedSourceHosts)
    ) {
      continue;
    }
    supported.set(url.toString(), url);
  }

  if (supported.size === 0) {
    throw new ShareInputError(
      "unsupported_source",
      "找到的链接不是当前支持的小红书来源。"
    );
  }
  if (supported.size > 1) {
    throw new ShareInputError(
      "multiple_supported_sources",
      "检测到多个不同的小红书链接，请一次只提交一篇内容。"
    );
  }

  const selected = [...supported.values()][0]!;
  return {
    acquisitionUrl: selected.toString(),
    safeSourceUrl: safeSourceIdentity(selected)
  };
}

export function stripUrlQueryAndFragment(rawUrl: string, fallback: string): string {
  try {
    return safeSourceIdentity(new URL(rawUrl));
  } catch {
    return fallback;
  }
}
