import { describe, expect, it } from "vitest";
import {
  TextOnlyExtractionError,
  assertTextOnlyFinalPost,
  deduplicateTextCandidates,
  parseTextOnlyHtml
} from "../src/infrastructure/text-only-browser-extractor.js";
import { normalizeText } from "../src/infrastructure/xiaohongshu-extractor.js";

const sourceUrl = "https://www.xiaohongshu.com/explore/abc123";

function parse(html: string, minBodyChars = 60) {
  return parseTextOnlyHtml({ html, sourceUrl, canonicalUrl: sourceUrl, minBodyChars });
}

describe("DOM-only Xiaohongshu extraction", () => {
  it("keeps substantive DOM text while removing boilerplate and nested duplicates", () => {
    const body = "评估 RAG 系统需要同时观察检索质量、生成质量和端到端业务效果。离线评估可以准备有代表性的测试集，并分别计算召回率、答案正确性与引用一致性。线上还要结合用户反馈、任务完成率和失败样本持续迭代。";
    const result = parse(`
      <html><head><meta property="og:title" content="如何评估 RAG 系统"></head><body>
        <nav>首页\n发现\n登录</nav>
        <main><article class="note-content"><p>${body}</p><div class="desc">${body}</div></article></main>
        <footer>用户协议</footer><img src="cover.jpg">
      </body></html>
    `);
    expect(result.title).toBe("如何评估 RAG 系统");
    expect(result.body).toBe(normalizeText(body));
    expect(result.diagnostics.survivingBlockCount).toBe(1);
    expect(result.body).not.toContain("用户协议");
  });

  it("rejects insufficient text without considering image content", () => {
    expect(() => parse("<main><p>正文太短，只有一句。</p><img src='many-text.jpg'></main>", 200))
      .toThrowError(TextOnlyExtractionError);
    try {
      parse("<main><p>正文太短，只有一句。</p><img src='many-text.jpg'></main>", 200);
    } catch (error) {
      expect(error).toMatchObject({ code: "unsupported" });
      expect((error as Error).message).toContain("不支持图片文字识别");
    }
  });

  it("does not let platform boilerplate inflate the body threshold", () => {
    const noise = Array.from({ length: 50 }, () => "用户协议").join("\n");
    expect(() => parse(`<main>${noise}<p>正文不足。</p></main>`, 60)).toThrow();
  });

  it("rejects challenge pages before visible-character sufficiency", () => {
    const filler = "页面内容".repeat(100);
    expect(() => parse(`<main>IP存在风险 300012 ${filler}</main>`))
      .toThrowError(/IP 风险控制（300012）/);
    expect(() => parse(`<main>IP瀛樺湪椋庨櫓 ${filler}</main>`))
      .toThrowError(/IP 风险控制（300012）/);
  });

  it("keeps a valid post when weak verification copy exists only in page chrome", () => {
    const body = "这是一段可以直接从帖子详情页提取的完整正文。正文解释了真实面试中提出的问题、追问顺序和作者记录这些问题的背景，同时包含足够多的具体内容来满足纯文本卡片生成的最低要求。页面外围还可能预置安全验证或访问异常提示，但这些备用文案不是当前帖子正文，也不能覆盖已经取得的有效正文。";
    const result = parse(`
      <html><head><meta property="og:title" content="小厂 Agent 二面问题"></head><body>
        <main><article class="note-content"><p>${body}</p></article></main>
        <aside class="fallback-message">访问异常时请完成安全验证</aside>
      </body></html>
    `, 100);
    expect(result.body).toBe(normalizeText(body));
  });

  it("reports verification-only and unavailable-only pages precisely", () => {
    expect(() => parse("<main>访问异常，请完成安全验证和验证码</main>", 60))
      .toThrowError(/只提供安全验证提示/);
    expect(() => parse("<main>当前笔记暂时无法浏览</main>", 60))
      .toThrowError(/暂时不可浏览或不存在/);
  });

  it("classifies observed risk and unavailable redirect codes before parsing", () => {
    const source = new URL("https://www.xiaohongshu.com/discovery/item/abc123?xsec_token=ephemeral");
    expect(() => assertTextOnlyFinalPost(
      source,
      new URL("https://www.xiaohongshu.com/website-login/error?error_code=300012")
    )).toThrowError(/风险控制页面/);
    expect(() => assertTextOnlyFinalPost(
      source,
      new URL("https://www.xiaohongshu.com/404/sec_example?error_code=300031")
    )).toThrowError(/暂时无法浏览/);
  });

  it("keeps a valid post when ordinary login chrome is also present", () => {
    const body = "这是一段能够从帖子详情 DOM 直接提取的完整正文。它记录了面试中的具体问题、追问顺序以及作者对面试过程的说明，并继续补充足够的信息以超过正文长度阈值。页面同时带有登录弹窗，但登录弹窗不属于帖子正文，也不应让整个帖子被误判为不可访问。";
    const result = parse(`
      <html><head><meta property="og:title" content="小厂 Agent 二面问题"></head><body>
        <main><article class="note-content"><p>${body}</p></article></main>
        <div role="dialog" class="login-modal"><p>账号登录</p><p>登录后查看完整评论</p></div>
      </body></html>
    `, 100);
    expect(result.title).toBe("小厂 Agent 二面问题");
    expect(result.body).toBe(normalizeText(body));
    expect(result.body).not.toContain("账号登录");
  });

  it("still rejects a login-only page even when its login panel is verbose", () => {
    const loginCopy = "账号登录 登录后查看 手机号登录 扫码登录 ".repeat(30);
    try {
      parse(`<main><div role="dialog" class="login-modal">${loginCopy}</div></main>`, 60);
      throw new Error("expected login-only page to fail");
    } catch (error) {
      expect(error).toMatchObject({ code: "page_inaccessible" });
      expect((error as Error).message).toContain("只提供登录提示");
    }
  });

  it("bounds unusable titles without inventing one", () => {
    const body = "这是一段足够长的正文内容，用于确认标题缺失时系统仍然保留空标题，而不会从正文中自行编造一个来源标题。正文继续补充必要信息，使它超过测试设置的最低长度要求。";
    expect(parse(`<title>${"超长".repeat(100)}</title><main><p>${body}</p></main>`).title).toBe("");
  });

  it("deduplicates exact and containment-related candidates", () => {
    expect(deduplicateTextCandidates([
      "完整的正文段落包含一个被嵌套重复的子段落，并保留更多上下文信息。",
      "被嵌套重复的子段落"
    ])).toEqual([normalizeText("完整的正文段落包含一个被嵌套重复的子段落，并保留更多上下文信息。")]);
  });
});
