import { describe, expect, it } from "vitest";
import { segmentEvidence } from "../src/domain/evidence.js";
import { DeepSeekKnowledgeGenerator } from "../src/infrastructure/deepseek-knowledge-generator.js";
import { sourceFixture, testConfig } from "./helpers.js";

describe("DeepSeek grounded generation provider", () => {
  it("sends typed evidence in a JSON-only request without placing its secret in the body", async () => {
    let requestBody = "";
    let authorization = "";
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek",
      llmModel: "deepseek-v4-flash",
      llmApiKey: "deepseek-test-secret"
    }), async (_url, init) => {
      requestBody = String(init?.body);
      authorization = new Headers(init?.headers).get("authorization") ?? "";
      return new Response(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              title: "Evidence-grounded evaluation",
              oneSentenceSummary: "Evaluation needs traceable evidence.",
              knowledgePoints: [{
                statement: "Evaluation combines metrics and reviewed bad cases.",
                evidenceIds: [evidence[0]!.id]
              }],
              category: "AI evaluation",
              tags: ["evaluation"],
              applicableScenarios: ["Evaluation planning"]
            })
          }
        }]
      }), { status: 200 });
    });
    const result = await generator.generate(source, evidence);
    const sent = JSON.parse(requestBody) as {
      messages: Array<{ content: string }>;
    };
    const prompt = sent.messages[1]?.content ?? "";
    expect(result.knowledgePoints[0]?.evidenceIds).toEqual([evidence[0]!.id]);
    expect(prompt).toContain(evidence[0]!.id);
    expect(prompt).toContain('"evidenceType":"text"');
    expect(requestBody).not.toContain("deepseek-test-secret");
    expect(authorization).toBe("Bearer deepseek-test-secret");
  });

  it("accepts the single knowledgeCard envelope returned by a real JSON-mode model", async () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek",
      llmModel: "deepseek-v4-flash",
      llmApiKey: "deepseek-test-secret"
    }), async () => new Response(JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            knowledgeCard: {
              title: "Evidence-grounded evaluation",
              oneSentenceSummary: "Evaluation needs traceable evidence.",
              knowledgePoints: [{
                statement: "Evaluation combines metrics and reviewed bad cases.",
                evidenceIds: [evidence[0]!.id]
              }],
              category: "AI evaluation",
              tags: ["evaluation"],
              applicableScenarios: ["Evaluation planning"]
            }
          })
        }
      }]
    }), { status: 200 }));

    const result = await generator.generate(source, evidence);

    expect(result.title).toBe("Evidence-grounded evaluation");
    expect(result.knowledgePoints[0]?.evidenceIds).toEqual([evidence[0]!.id]);
  });

  it("normalizes only the observed point alias before strict validation", async () => {
    const source = sourceFixture();
    const evidence = segmentEvidence(source);
    const generator = new DeepSeekKnowledgeGenerator(testConfig({
      llmProvider: "deepseek",
      llmModel: "deepseek-v4-flash",
      llmApiKey: "deepseek-test-secret"
    }), async () => new Response(JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            title: "Evidence-grounded evaluation",
            oneSentenceSummary: "Evaluation needs traceable evidence.",
            knowledgePoints: [{
              point: "Evaluation combines metrics and reviewed bad cases.",
              evidenceIds: [evidence[0]!.id]
            }],
            category: "AI evaluation",
            tags: ["evaluation"],
            applicableScenarios: ["Evaluation planning"]
          })
        }
      }]
    }), { status: 200 }));

    const result = await generator.generate(source, evidence);

    expect(result.knowledgePoints[0]?.statement)
      .toBe("Evaluation combines metrics and reviewed bad cases.");
  });
});
