import { describe, expect, it } from "vitest";
import { evaluateTaskRetrieval } from "../src/evaluation/retrieval-golden.js";

describe("task-oriented retrieval golden queries", () => {
  it("meets the deterministic top-five acceptance gate", async () => {
    const report = await evaluateTaskRetrieval();
    expect(report.metrics).toMatchObject({
      targetRecallAt5: 1,
      typeAppropriateness: 1,
      parentContextCorrectness: 1,
      answerStatusCorrectness: 1,
      evidenceTraceability: 1
    });
  });
});
