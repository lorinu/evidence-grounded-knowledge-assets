import type {
  EvidenceSpan,
  GeneratedKnowledgeCandidate,
  GeneratedKnowledgeCards,
  GeneratedCardType,
  KnowledgeCard
} from "./types.js";

const parentTypes = new Set<GeneratedCardType>(["framework", "collection"]);
const childTypes = new Set<GeneratedCardType>(["step", "question", "qa"]);

export function validateGeneratedKnowledgeSet(
  generated: GeneratedKnowledgeCards,
  evidence: EvidenceSpan[]
): GeneratedKnowledgeCards {
  const supplied = new Set(evidence.map((item) => item.id));
  const ids = new Set<string>();
  const duplicateContent = new Set<string>();
  const cards = generated.knowledgeCards.map((candidate, index): GeneratedKnowledgeCandidate => ({
    ...candidate,
    temporaryId: candidate.temporaryId ?? `card-${index + 1}`,
    cardType: candidate.cardType ?? "guide",
    structuredSections: candidate.structuredSections ?? [],
    questionEvidenceIds: candidate.questionEvidenceIds ?? [],
    answerEvidenceIds: candidate.answerEvidenceIds ?? []
  }));
  for (const card of cards) {
    if (ids.has(card.temporaryId!)) throw new Error("Duplicate generated temporary card id.");
    ids.add(card.temporaryId!);
    const contentKey = `${card.cardType}|${card.viewpoint.normalize("NFKC").trim().toLowerCase()}|${[
      ...card.evidenceIds
    ].sort().join(",")}`;
    if (duplicateContent.has(contentKey)) throw new Error("Duplicate generated knowledge card.");
    duplicateContent.add(contentKey);
    const cited = [
      ...card.evidenceIds,
      ...(card.questionEvidenceIds ?? []),
      ...(card.answerEvidenceIds ?? []),
      ...(card.structuredSections ?? []).flatMap((section) => section.evidenceIds)
    ];
    if (cited.length === 0 || cited.some((id) => !supplied.has(id))) {
      throw new Error("Generated card cites missing evidence.");
    }
    if (card.cardType === "question") {
      if (!card.question?.trim() || card.answer || card.answerStatus !== "not_provided") {
        throw new Error("Question cards must contain a question and no answer.");
      }
    }
    if (card.cardType === "qa") {
      if (
        !card.question?.trim() || !card.answer?.trim()
        || card.answerStatus !== "source_provided"
        || !(card.questionEvidenceIds?.length)
        || !(card.answerEvidenceIds?.length)
      ) throw new Error("Q&A cards require separately grounded question and answer.");
    }
    if (card.parentTemporaryId) {
      if (!childTypes.has(card.cardType!)) throw new Error("Only leaf cards may have a parent.");
      if (!Number.isInteger(card.siblingOrder) || card.siblingOrder! < 0) {
        throw new Error("Child cards require a non-negative sibling order.");
      }
    } else if (card.siblingOrder !== undefined) {
      throw new Error("Root cards cannot have a sibling order.");
    } else if (childTypes.has(card.cardType!)) {
      throw new Error("Leaf card types require a parent.");
    }
  }
  const siblingKeys = new Set<string>();
  for (const card of cards) {
    if (!card.parentTemporaryId) continue;
    const parent = cards.find((item) => item.temporaryId === card.parentTemporaryId);
    if (!parent || !parentTypes.has(parent.cardType!)) throw new Error("Generated card has an invalid parent.");
    if (parent.cardType === "framework" && card.cardType !== "step") {
      throw new Error("Frameworks may contain only step cards.");
    }
    if (parent.cardType === "collection" && !["question", "qa"].includes(card.cardType!)) {
      throw new Error("Collections may contain only question or Q&A cards.");
    }
    if (parent.parentTemporaryId) throw new Error("Generated hierarchy exceeds one parent level.");
    const key = `${parent.temporaryId}:${card.siblingOrder}`;
    if (siblingKeys.has(key)) throw new Error("Generated siblings have duplicate order.");
    siblingKeys.add(key);
  }
  const classificationEvidenceIds = generated.classificationEvidenceIds
    ?? cards.flatMap((card) => card.evidenceIds).slice(0, 1);
  if (
    classificationEvidenceIds.length === 0
    || classificationEvidenceIds.some((id) => !supplied.has(id))
  ) throw new Error("Source classification cites missing evidence.");
  return {
    ...generated,
    sourceStructure: generated.sourceStructure ?? "guide",
    classificationEvidenceIds,
    knowledgeCards: cards
  };
}

export function validatePersistedCardSet(cards: KnowledgeCard[]): void {
  if (cards.length === 0) throw new Error("A related card set cannot be empty.");
  const ids = new Set(cards.map((card) => card.id));
  if (ids.size !== cards.length) throw new Error("A related card set contains duplicate card IDs.");
  const sourceIds = new Set(cards.map((card) => card.sourceId));
  if (sourceIds.size !== 1) throw new Error("A related card set must share one source.");
  const siblingKeys = new Set<string>();
  for (const card of cards) {
    const evidenceIds = new Set(card.evidence.map((item) => item.id));
    const cited = [
      ...card.knowledgePoints.flatMap((point) => point.evidenceIds),
      ...card.structuredSections.flatMap((section) => section.evidenceIds),
      ...card.questionEvidenceIds,
      ...card.answerEvidenceIds
    ];
    if (cited.some((id) => !evidenceIds.has(id))) {
      throw new Error("A card contains an invalid evidence reference.");
    }
    if (card.cardType === "question" && (
      !card.question?.trim() || card.answer || card.answerStatus !== "not_provided"
    )) throw new Error("Question cards must contain no answer.");
    if (card.cardType === "qa" && (
      !card.question?.trim() || !card.answer?.trim()
      || card.answerStatus !== "source_provided"
      || card.questionEvidenceIds.length === 0
      || card.answerEvidenceIds.length === 0
    )) throw new Error("Q&A cards require source-grounded question and answer content.");
    if (!card.parentCardId) {
      if (card.siblingOrder !== undefined) throw new Error("Root cards cannot have sibling order.");
      if (["step", "question", "qa"].includes(card.cardType)) {
        throw new Error("Leaf card types require a parent.");
      }
      continue;
    }
    if (!ids.has(card.parentCardId)) throw new Error("A related card set contains an orphan.");
    const parent = cards.find((candidate) => candidate.id === card.parentCardId)!;
    if (parent.parentCardId) throw new Error("Card hierarchy exceeds one parent level.");
    if (parent.sourceId !== card.sourceId) throw new Error("Card parent must share its source.");
    if (parent.cardType === "framework" && card.cardType !== "step") {
      throw new Error("Frameworks may contain only steps.");
    }
    if (parent.cardType === "collection" && !["question", "qa"].includes(card.cardType)) {
      throw new Error("Collections may contain only question or Q&A cards.");
    }
    if (!Number.isInteger(card.siblingOrder) || card.siblingOrder! < 0) {
      throw new Error("Child cards require a non-negative sibling order.");
    }
    const siblingKey = `${card.parentCardId}:${card.siblingOrder}`;
    if (siblingKeys.has(siblingKey)) throw new Error("Sibling order must be unique.");
    siblingKeys.add(siblingKey);
  }
}
