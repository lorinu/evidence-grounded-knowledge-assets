import fs from "node:fs";
import { createHash } from "node:crypto";
import { segmentEvidence } from "../domain/evidence.js";
import { validateGeneratedKnowledgeSet } from "../domain/knowledge-structure.js";
import type { ExtractedContent } from "../domain/types.js";
import { FakeKnowledgeGenerator } from "../infrastructure/providers.js";

interface ExpectedCard {
  temporaryId: string;
  cardType: string;
  parentTemporaryId: string | null;
  siblingOrder: number | null;
  answerStatus: string | null;
}

interface GoldenManifest {
  version: string;
  labelAuthority: string;
  scope: string;
  fixtures: Array<{
    id: string;
    title: string;
    blocks: string[];
    expected: ExpectedCard[];
  }>;
}

export interface DecompositionReport {
  manifestVersion: string;
  promptVersion: string;
  schemaVersion: string;
  fixtureResults: Array<{ id: string; exact: boolean; errors: string[] }>;
  metrics: {
    exactFixtures: number;
    totalFixtures: number;
    typeAccuracy: number;
    parentLinkAccuracy: number;
    siblingOrderAccuracy: number;
    answerStatusAccuracy: number;
    evidenceReferenceAccuracy: number;
  };
}

export async function evaluateDecomposition(
  manifestPath = "evaluation/decomposition-golden.v1.json"
): Promise<DecompositionReport> {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as GoldenManifest;
  const generator = new FakeKnowledgeGenerator();
  let totalCards = 0;
  let typeCorrect = 0;
  let parentCorrect = 0;
  let orderCorrect = 0;
  let answerCorrect = 0;
  let evidenceCorrect = 0;
  const fixtureResults = [];
  for (const fixture of manifest.fixtures) {
    const source: ExtractedContent = {
      sourceUrl: `https://www.xiaohongshu.com/explore/${fixture.id}`,
      canonicalUrl: `https://www.xiaohongshu.com/explore/${fixture.id}`,
      title: fixture.title,
      blocks: fixture.blocks.map((text, index) => ({
        locator: `block-${String(index + 1).padStart(4, "0")}`,
        order: index,
        text
      })),
      rawText: fixture.blocks.join("\n\n"),
      contentFingerprint: createHash("sha256").update(fixture.blocks.join("\n")).digest("hex"),
      extractedAt: "2026-07-30T00:00:00.000Z"
    };
    const evidence = segmentEvidence(source);
    const generated = validateGeneratedKnowledgeSet(
      await generator.generate(source, evidence),
      evidence
    );
    const errors: string[] = [];
    if (generated.knowledgeCards.length !== fixture.expected.length) {
      errors.push(`card_count:${generated.knowledgeCards.length}/${fixture.expected.length}`);
    }
    for (const expected of fixture.expected) {
      totalCards += 1;
      const actual = generated.knowledgeCards.find((card) => card.temporaryId === expected.temporaryId);
      if (!actual) {
        errors.push(`missing:${expected.temporaryId}`);
        continue;
      }
      if (actual.cardType === expected.cardType) typeCorrect += 1;
      else errors.push(`type:${expected.temporaryId}`);
      if ((actual.parentTemporaryId ?? null) === expected.parentTemporaryId) parentCorrect += 1;
      else errors.push(`parent:${expected.temporaryId}`);
      if ((actual.siblingOrder ?? null) === expected.siblingOrder) orderCorrect += 1;
      else errors.push(`order:${expected.temporaryId}`);
      if ((actual.answerStatus ?? null) === expected.answerStatus) answerCorrect += 1;
      else errors.push(`answer_status:${expected.temporaryId}`);
      const cited = [
        ...actual.evidenceIds,
        ...(actual.questionEvidenceIds ?? []),
        ...(actual.answerEvidenceIds ?? []),
        ...(actual.structuredSections ?? []).flatMap((section) => section.evidenceIds)
      ];
      const supplied = new Set(evidence.map((item) => item.id));
      const traceable = cited.length > 0 && cited.every((id) => supplied.has(id));
      const answerBoundary = actual.cardType !== "question" || !actual.answer;
      const qaBoundary = actual.cardType !== "qa"
        || Boolean(actual.questionEvidenceIds?.length && actual.answerEvidenceIds?.length);
      if (traceable && answerBoundary && qaBoundary) evidenceCorrect += 1;
      else errors.push(`evidence:${expected.temporaryId}`);
    }
    fixtureResults.push({ id: fixture.id, exact: errors.length === 0, errors });
  }
  const ratio = (value: number) => totalCards === 0 ? 0 : value / totalCards;
  return {
    manifestVersion: manifest.version,
    promptVersion: "task-oriented-cards-v1",
    schemaVersion: "knowledge-cards-v5",
    fixtureResults,
    metrics: {
      exactFixtures: fixtureResults.filter((item) => item.exact).length,
      totalFixtures: fixtureResults.length,
      typeAccuracy: ratio(typeCorrect),
      parentLinkAccuracy: ratio(parentCorrect),
      siblingOrderAccuracy: ratio(orderCorrect),
      answerStatusAccuracy: ratio(answerCorrect),
      evidenceReferenceAccuracy: ratio(evidenceCorrect)
    }
  };
}
