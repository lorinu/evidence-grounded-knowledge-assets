import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import type { KnowledgeGenerator } from "../src/domain/ports.js";
import { segmentEvidence } from "../src/domain/evidence.js";
import {
  validateGeneratedKnowledgeSet,
  validatePersistedCardSet
} from "../src/domain/knowledge-structure.js";
import type { GeneratedKnowledgeCards, KnowledgeCard, ReviewTask } from "../src/domain/types.js";
import { createHarness, sourceFixture } from "./helpers.js";

function frameworkGenerator(): KnowledgeGenerator {
  return {
    provider: "fake",
    model: "typed-framework-v1",
    async generate(_content, evidence) {
      const first = evidence[0]!.id;
      const second = evidence[1]!.id;
      return {
        sourceStructure: "framework",
        classificationEvidenceIds: [first],
        evidenceAssessments: [],
        knowledgeCards: [
          {
            temporaryId: "framework",
            cardType: "framework",
            title: "Agent evaluation framework",
            viewpoint: "Agent evaluation follows an evidence-backed workflow.",
            evidenceIds: [first],
            structuredSections: [{ heading: "Overview", content: "Evaluate in ordered stages.", evidenceIds: [first] }],
            questionEvidenceIds: [],
            answerEvidenceIds: [],
            category: "Agent evaluation",
            tags: ["evaluation"],
            applicableScenarios: []
          },
          {
            temporaryId: "position",
            cardType: "step",
            parentTemporaryId: "framework",
            siblingOrder: 0,
            title: "Define the evaluation target",
            viewpoint: "Start by defining the target and success boundary.",
            evidenceIds: [first],
            structuredSections: [{ heading: "Action", content: "Define the target.", evidenceIds: [first] }],
            questionEvidenceIds: [],
            answerEvidenceIds: [],
            category: "Agent evaluation",
            tags: ["positioning"],
            applicableScenarios: []
          },
          {
            temporaryId: "regression",
            cardType: "step",
            parentTemporaryId: "framework",
            siblingOrder: 1,
            title: "Build a regression set",
            viewpoint: "Retain attributed failures as regression cases.",
            evidenceIds: [second],
            structuredSections: [{ heading: "Action", content: "Build regression cases.", evidenceIds: [second] }],
            questionEvidenceIds: [],
            answerEvidenceIds: [],
            category: "Agent evaluation",
            tags: ["regression"],
            applicableScenarios: []
          }
        ]
      };
    }
  };
}

describe("task-oriented knowledge structures", () => {
  it("enforces question-only and source-provided Q&A invariants", () => {
    const evidence = segmentEvidence(sourceFixture());
    const base: GeneratedKnowledgeCards = {
      sourceStructure: "question_collection",
      classificationEvidenceIds: [evidence[0]!.id],
      evidenceAssessments: [],
      knowledgeCards: [
        {
          temporaryId: "collection",
          cardType: "collection",
          title: "Interview questions",
          viewpoint: "Questions for interview practice.",
          evidenceIds: [evidence[0]!.id],
          structuredSections: [],
          questionEvidenceIds: [],
          answerEvidenceIds: [],
          category: "Interview",
          tags: [],
          applicableScenarios: []
        },
        {
          temporaryId: "question",
          cardType: "question",
          parentTemporaryId: "collection",
          siblingOrder: 0,
          title: "Evaluation question",
          viewpoint: "How should an Agent be evaluated?",
          question: "How should an Agent be evaluated?",
          answerStatus: "not_provided",
          evidenceIds: [evidence[0]!.id],
          structuredSections: [],
          questionEvidenceIds: [evidence[0]!.id],
          answerEvidenceIds: [],
          category: "Interview",
          tags: [],
          applicableScenarios: []
        }
      ]
    };
    expect(validateGeneratedKnowledgeSet(base, evidence).knowledgeCards).toHaveLength(2);
    expect(() => validateGeneratedKnowledgeSet({
      ...base,
      knowledgeCards: base.knowledgeCards.map((card) =>
        card.temporaryId === "question" ? { ...card, answer: "Invented" } : card
      )
    }, evidence)).toThrow("no answer");
    expect(() => validateGeneratedKnowledgeSet({
      ...base,
      sourceStructure: "qa_collection",
      knowledgeCards: base.knowledgeCards.map((card) =>
        card.temporaryId === "question"
          ? { ...card, cardType: "qa", answer: "Answer", answerStatus: "source_provided", answerEvidenceIds: [] }
          : card
      )
    }, evidence)).toThrow("separately grounded");
  });

  it("rejects duplicate order, orphan, excessive depth and duplicate content as a complete set", () => {
    const evidence = segmentEvidence(sourceFixture());
    const generated = frameworkGenerator().generate(sourceFixture(), evidence);
    return generated.then((valid) => {
      expect(validateGeneratedKnowledgeSet(valid, evidence).knowledgeCards).toHaveLength(3);
      const duplicateOrder = structuredClone(valid);
      duplicateOrder.knowledgeCards[2]!.siblingOrder = 0;
      expect(() => validateGeneratedKnowledgeSet(duplicateOrder, evidence)).toThrow("duplicate order");
      const orphan = structuredClone(valid);
      orphan.knowledgeCards[1]!.parentTemporaryId = "missing";
      expect(() => validateGeneratedKnowledgeSet(orphan, evidence)).toThrow("invalid parent");
      const duplicate = structuredClone(valid);
      duplicate.knowledgeCards[2] = {
        ...duplicate.knowledgeCards[1]!,
        temporaryId: "duplicate",
        siblingOrder: 1
      };
      expect(() => validateGeneratedKnowledgeSet(duplicate, evidence)).toThrow("Duplicate");
    });
  });

  it("persists one grouped review task while preserving card-level decisions and audit", async () => {
    const harness = createHarness({ generator: frameworkGenerator() });
    try {
      const run = await harness.service.ingest(sourceFixture().sourceUrl);
      expect(run.cardIds).toHaveLength(3);
      expect(run.reviewTaskId).toBeTruthy();
      const task = harness.service.getReviewTask(run.reviewTaskId!)!;
      expect(task.cards).toHaveLength(3);
      const child = harness.service.listCards("draft").find((card) => card.cardType === "step")!;
      await harness.service.confirm(child.id, {
        title: child.title,
        knowledgePoints: child.knowledgePoints
      });
      const partial = harness.service.getReviewTask(task.id)!;
      expect(partial.status).toBe("in_progress");
      expect(partial.cards.find((item) => item.cardId === child.id)?.decision).toBe("confirmed");
      expect(harness.service.listCards("draft")).toHaveLength(2);
      const completed = await harness.service.confirmEligibleCards(partial.id, partial.version);
      expect(completed.status).toBe("completed");
      const events = run.cardIds!.flatMap((id) => harness.service.getCardReviewEvents(id));
      expect(events).toHaveLength(3);
      expect(events.filter((event) => event.method === "batch")).toHaveLength(2);
      expect(new Set(events.filter((event) => event.method === "batch").map((event) => event.batchActionId)).size)
        .toBe(1);
      await expect(harness.service.confirmEligibleCards(task.id, task.version)).rejects
        .toThrow("stale_review_task");
    } finally {
      harness.repository.close();
    }
  });

  it("excludes low-reliability evidence from a batch without requiring OCR-region approval", () => {
    const harness = createHarness();
    try {
      const evidence = segmentEvidence(sourceFixture()).map((item) => ({
        ...item,
        semanticReliability: "low" as const
      }));
      const base = harness.service.listCards();
      expect(base).toHaveLength(0);
      const source = sourceFixture();
      const cardId = randomUUID();
      const card: KnowledgeCard = {
        id: cardId,
        sourceId: randomUUID(),
        status: "draft",
        indexStatus: "not_indexed",
        cardType: "guide",
        title: "Low reliability guide",
        oneSentenceSummary: "Requires focused review.",
        category: "Test",
        tags: [],
        structuredSections: [],
        questionEvidenceIds: [],
        answerEvidenceIds: [],
        knowledgePoints: [{
          id: randomUUID(),
          statement: "A low-reliability point.",
          evidenceIds: [evidence[0]!.id],
          groundingStatus: "valid"
        }],
        aiSuggestions: [],
        userNotes: [],
        evidence,
        source,
        generation: {
          provider: "fake",
          model: "fixture",
          promptVersion: "task-oriented-cards-v1",
          schemaVersion: "knowledge-cards-v5",
          latencyMs: 0,
          generatedAt: source.extractedAt
        },
        createdAt: source.extractedAt,
        revision: 1
      };
      const task: ReviewTask = {
        id: randomUUID(),
        sourceId: card.sourceId,
        generationSetId: randomUUID(),
        status: "pending",
        version: 1,
        cards: [{ cardId, decision: "pending", eligible: true, exclusionReasons: [], cardRevision: 1 }],
        createdAt: source.extractedAt
      };
      harness.repository.saveDraftSet([card], task);
      const stored = harness.repository.getReviewTask(task.id)!;
      expect(stored.cards[0]).toMatchObject({
        eligible: false,
        exclusionReasons: [`evidence_reliability:${evidence[0]!.id}`]
      });
    } finally {
      harness.repository.close();
    }
  });

  it("requires an explicit parent lifecycle choice and supports delete-set or detach", async () => {
    const first = createHarness({ generator: frameworkGenerator() });
    try {
      const run = await first.service.ingest(sourceFixture().sourceUrl);
      const parent = first.service.listCards("draft").find((card) => card.cardType === "framework")!;
      expect(() => first.service.delete(parent.id)).toThrow("parent_has_active_children");
      first.service.delete(parent.id, "detach_children");
      expect(first.service.getCard(parent.id)).toBeUndefined();
      expect(run.cardIds!.filter((id) => id !== parent.id).map((id) => first.service.getCard(id)?.parentCardId))
        .toEqual([undefined, undefined]);
    } finally {
      first.repository.close();
    }

    const second = createHarness({ generator: frameworkGenerator() });
    try {
      await second.service.ingest(sourceFixture().sourceUrl);
      const parent = second.service.listCards("draft").find((card) => card.cardType === "framework")!;
      second.service.delete(parent.id, "delete_set");
      expect(second.service.listCards()).toHaveLength(0);
    } finally {
      second.repository.close();
    }
  });

  it("rejects invalid persisted hierarchies before any database write", () => {
    const harness = createHarness();
    try {
      const evidence = segmentEvidence(sourceFixture());
      const card = {
        id: randomUUID(),
        sourceId: randomUUID(),
        status: "draft",
        indexStatus: "not_indexed",
        cardType: "step",
        parentCardId: "missing",
        siblingOrder: 0,
        title: "Orphan",
        oneSentenceSummary: "Invalid",
        category: "Test",
        tags: [],
        structuredSections: [],
        questionEvidenceIds: [],
        answerEvidenceIds: [],
        knowledgePoints: [],
        aiSuggestions: [],
        userNotes: [],
        evidence,
        source: sourceFixture(),
        generation: {
          provider: "fake", model: "fixture", promptVersion: "v1",
          schemaVersion: "v1", latencyMs: 0, generatedAt: sourceFixture().extractedAt
        },
        createdAt: sourceFixture().extractedAt,
        revision: 1
      } satisfies KnowledgeCard;
      expect(() => validatePersistedCardSet([card])).toThrow("orphan");
    } finally {
      harness.repository.close();
    }
  });

  it("handles a large question collection as one resumable task with one flagged card", async () => {
    const fixture = JSON.parse(
      fs.readFileSync("evaluation/review-large.v1.json", "utf8")
    ) as {
      questionCount: number;
      flaggedQuestionIndex: number;
      expectedEligibleCount: number;
      expectedExcludedCount: number;
    };
    const harness = createHarness();
    try {
      const blocks = [
        "AI 产品岗位面试题集。",
        ...Array.from({ length: fixture.questionCount }, (_, index) =>
          `问题 ${index + 1}：请说明第 ${index + 1} 个产品判断。`
        )
      ];
      const source = {
        ...sourceFixture(),
        blocks: blocks.map((text, index) => ({
          locator: `block-${String(index + 1).padStart(4, "0")}`,
          order: index,
          text
        })),
        rawText: blocks.join("\n\n"),
        contentFingerprint: "large-review-v1"
      };
      const evidence = segmentEvidence(source).map((item, index) =>
        index === fixture.flaggedQuestionIndex + 1
          ? { ...item, semanticReliability: "low" as const, reliabilityReason: "Synthetic flagged paragraph." }
          : item
      );
      const sourceId = randomUUID();
      const parentId = randomUUID();
      const generatedAt = source.extractedAt;
      const generation = {
        provider: "fake",
        model: "large-question-fixture",
        promptVersion: "task-oriented-cards-v1",
        schemaVersion: "knowledge-cards-v5",
        latencyMs: 0,
        generatedAt
      };
      const parent: KnowledgeCard = {
        id: parentId,
        sourceId,
        status: "draft",
        indexStatus: "not_indexed",
        cardType: "collection",
        title: "AI 产品岗位面试题集",
        oneSentenceSummary: "A large synthetic question collection.",
        category: "Interview",
        tags: ["interview"],
        structuredSections: [],
        questionEvidenceIds: [],
        answerEvidenceIds: [],
        knowledgePoints: [{
          id: randomUUID(),
          statement: "AI 产品岗位面试题集。",
          evidenceIds: [evidence[0]!.id],
          groundingStatus: "valid"
        }],
        aiSuggestions: [],
        userNotes: [],
        evidence,
        source,
        generation,
        createdAt: generatedAt,
        revision: 1
      };
      const questions: KnowledgeCard[] = Array.from({ length: fixture.questionCount }, (_, index) => ({
        ...parent,
        id: randomUUID(),
        cardType: "question",
        parentCardId: parentId,
        siblingOrder: index,
        title: `问题 ${index + 1}`,
        oneSentenceSummary: blocks[index + 1]!,
        question: blocks[index + 1]!,
        answerStatus: "not_provided",
        questionEvidenceIds: [evidence[index + 1]!.id],
        knowledgePoints: [{
          id: randomUUID(),
          statement: blocks[index + 1]!,
          evidenceIds: [evidence[index + 1]!.id],
          groundingStatus: "valid"
        }]
      }));
      const cards = [parent, ...questions];
      const task: ReviewTask = {
        id: randomUUID(),
        sourceId,
        generationSetId: randomUUID(),
        status: "pending",
        version: 1,
        cards: cards.map((card) => ({
          cardId: card.id,
          decision: "pending",
          eligible: true,
          exclusionReasons: [],
          cardRevision: 1
        })),
        createdAt: generatedAt
      };
      harness.repository.saveDraftSet(cards, task);
      const stored = harness.service.getReviewTask(task.id)!;
      expect(stored.cards.filter((item) => item.eligible)).toHaveLength(fixture.expectedEligibleCount);
      expect(stored.cards.filter((item) => !item.eligible)).toHaveLength(fixture.expectedExcludedCount);
      const partial = await harness.service.confirmEligibleCards(stored.id, stored.version);
      expect(partial.status).toBe("in_progress");
      const flagged = partial.cards.find((item) => item.decision === "pending")!;
      expect(flagged.exclusionReasons[0]).toContain("evidence_reliability");
      harness.service.reject(flagged.cardId);
      expect(harness.service.getReviewTask(task.id)?.status).toBe("completed");
    } finally {
      harness.repository.close();
    }
  });
});
