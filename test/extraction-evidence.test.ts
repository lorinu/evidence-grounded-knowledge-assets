import { describe, expect, it } from "vitest";
import { groundGeneratedPoints, isEvidenceVerifiable, segmentEvidence, validateReviewedPoints } from "../src/domain/evidence.js";
import { ExtractionError, parseXiaohongshuHtml } from "../src/infrastructure/xiaohongshu-extractor.js";
import { sourceFixture } from "./helpers.js";

describe("text extraction and evidence grounding", () => {
  it("extracts ordered text and stable provenance from fixture HTML", () => {
    const content = parseXiaohongshuHtml(`
      <html><head>
        <meta property="og:title" content="AI 产品评测方法" />
        <meta property="og:description" content="离线指标不能替代真实用户反馈。评测结果需要关联具体的模型与提示词版本。" />
      </head><body><main><p>Bad Case 应经过人工复核并保留原文证据。</p></main></body></html>
    `, "https://www.xiaohongshu.com/a", "https://www.xiaohongshu.com/a", 30);
    expect(content.title).toBe("AI 产品评测方法");
    expect(content.blocks.map((block) => block.locator)).toEqual(["block-0001", "block-0002"]);
    expect(content.contentFingerprint).toHaveLength(64);
  });

  it("reports the text-only boundary for image-dominant content", () => {
    expect(() => parseXiaohongshuHtml(
      "<html><body><img src='post.jpg' /><p>太短</p></body></html>",
      "https://www.xiaohongshu.com/a",
      "https://www.xiaohongshu.com/a",
      80
    )).toThrowError(ExtractionError);
    try {
      parseXiaohongshuHtml(
        "<html><body><img src='post.jpg' /><p>太短</p></body></html>",
        "https://www.xiaohongshu.com/a",
        "https://www.xiaohongshu.com/a",
        80
      );
    } catch (error) {
      expect(error).toMatchObject({ code: "text_only_boundary" });
    }
  });

  it("only grounds points with verifiable source spans", () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    expect(evidence.every((span) => isEvidenceVerifiable(source, span))).toBe(true);
    const result = groundGeneratedPoints([
      { statement: "Supported point", evidenceIds: [evidence[0]!.id] },
      { statement: "Unsupported point", evidenceIds: ["missing"] }
    ], source, evidence);
    expect(result.grounded).toHaveLength(1);
    expect(result.unsupported).toEqual(["Unsupported point"]);
  });

  it("prevents human confirmation without evidence", () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    expect(() => validateReviewedPoints([
      { statement: "No evidence", evidenceIds: [] }
    ], source, evidence)).toThrow("必须绑定");
  });
});
