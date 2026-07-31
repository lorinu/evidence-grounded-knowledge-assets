import { describe, expect, it } from "vitest";
import { evaluateDecomposition } from "../src/evaluation/decomposition.js";

describe("versioned decomposition golden fixtures", () => {
  it("matches all four human-authored contracts exactly", async () => {
    const report = await evaluateDecomposition();
    expect(report).toMatchObject({
      manifestVersion: "decomposition-golden-v1",
      promptVersion: "task-oriented-cards-v1",
      schemaVersion: "knowledge-cards-v5",
      metrics: {
        exactFixtures: 4,
        totalFixtures: 4,
        typeAccuracy: 1,
        parentLinkAccuracy: 1,
        siblingOrderAccuracy: 1,
        answerStatusAccuracy: 1,
        evidenceReferenceAccuracy: 1
      }
    });
    expect(report.fixtureResults.every((item) => item.errors.length === 0)).toBe(true);
  });
});
