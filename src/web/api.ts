import { demoRevisions, demoSearch, initialDemoCards } from "./fixtures.js";
import type { Card, ReviewTask, Revision, SearchResult, TextOnlyRun } from "./model.js";

let demoCards = structuredClone(initialDemoCards);

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: { "content-type": "application/json", ...(options?.headers ?? {}) }
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "请求失败。" })) as { message?: string };
    throw new Error(error.message ?? `HTTP ${response.status}`);
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export class KnowledgeApi {
  constructor(readonly demoMode: boolean) {}

  async listCards(status?: Card["status"]): Promise<Card[]> {
    if (this.demoMode) {
      return structuredClone(status ? demoCards.filter((card) => card.status === status) : demoCards);
    }
    const suffix = status ? `?status=${encodeURIComponent(status)}` : "";
    return request<Card[]>(`/api/cards${suffix}`);
  }

  async getCard(id: string): Promise<Card> {
    if (this.demoMode) {
      const card = demoCards.find((item) => item.id === id);
      if (!card) throw new Error("知识卡片不存在。");
      return structuredClone(card);
    }
    return request<Card>(`/api/cards/${id}`);
  }

  async revisions(card: Card): Promise<Revision[]> {
    return this.demoMode
      ? demoRevisions(card)
      : request<Revision[]>(`/api/cards/${card.id}/revisions`);
  }

  async ingest(url: string): Promise<{ status: string; cardId?: string; failureMessage?: string }> {
    if (this.demoMode) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      const firstDraft = demoCards.find((card) => card.status === "draft")!;
      return { status: "awaiting_review", cardId: firstDraft.id };
    }
    const run = await request<{
      id: string;
      status: string;
      stage: string;
      cardId?: string;
      failureMessage?: string;
    }>("/api/ingestions", {
      method: "POST",
      body: JSON.stringify({ url, wait: false })
    });
    for (let attempt = 0; attempt < 180; attempt += 1) {
      if (["awaiting_review", "failed"].includes(run.status)) return run;
      await new Promise((resolve) => setTimeout(resolve, 500));
      Object.assign(run, await request(`/api/ingestions/${run.id}`));
    }
    throw new Error("内容处理超时，请通过任务状态稍后重试。");
  }

  async createTextCard(url: string, onUpdate?: (run: TextOnlyRun) => void): Promise<TextOnlyRun> {
    const run = await request<TextOnlyRun>("/api/text-card-runs", {
      method: "POST",
      body: JSON.stringify({ url, wait: false })
    });
    onUpdate?.(run);
    for (let attempt = 0; attempt < 240; attempt += 1) {
      if (["completed", "unsupported", "failed"].includes(run.status)) return run;
      await new Promise((resolve) => setTimeout(resolve, 500));
      Object.assign(run, await request<TextOnlyRun>(`/api/text-card-runs/${run.id}`));
      onUpdate?.(run);
    }
    throw new Error("纯文本知识卡片处理超时，请稍后通过任务状态重试。");
  }

  async save(card: Card, input: {
    title: string;
    knowledgePoints: Array<{ statement: string; evidenceIds: string[] }>;
    evidenceRevisions: Array<{ evidenceId: string; reviewedText: string }>;
    userNotes: string[];
  }): Promise<Card> {
    if (this.demoMode) {
      const index = demoCards.findIndex((item) => item.id === card.id);
      const updated: Card = {
        ...card,
        status: "confirmed",
        indexStatus: "indexed",
        title: input.title,
        knowledgePoints: input.knowledgePoints.map((point, pointIndex) => ({
          id: `${card.id}-confirmed-point-${pointIndex + 1}`,
          ...point
        })),
        evidence: card.evidence.map((item) => {
          const revision = input.evidenceRevisions.find((candidate) => candidate.evidenceId === item.id);
          return revision ? {
            ...item,
            originalQuote: item.originalQuote ?? item.quote,
            quote: revision.reviewedText,
            reviewedText: revision.reviewedText,
            reviewedBy: "user",
            reviewedAt: new Date().toISOString()
          } : item;
        }),
        userNotes: input.userNotes,
        reviewedAt: new Date().toISOString(),
        revision: card.revision + 1
      };
      demoCards[index] = updated;
      return structuredClone(updated);
    }
    const endpoint = card.status === "draft" ? `/api/cards/${card.id}/confirm` : `/api/cards/${card.id}`;
    return request<Card>(endpoint, {
      method: card.status === "draft" ? "POST" : "PUT",
      body: JSON.stringify(input)
    });
  }

  async reject(card: Card): Promise<Card> {
    if (this.demoMode) {
      const index = demoCards.findIndex((item) => item.id === card.id);
      const updated: Card = { ...card, status: "failed" };
      demoCards[index] = updated;
      return structuredClone(updated);
    }
    return request<Card>(`/api/cards/${card.id}/reject`, { method: "POST", body: "{}" });
  }

  async delete(card: Card, hierarchyAction?: "delete_set" | "detach_children"): Promise<void> {
    if (this.demoMode) {
      demoCards = demoCards.filter((item) => item.id !== card.id);
      return;
    }
    await request(`/api/cards/${card.id}`, {
      method: "DELETE",
      body: JSON.stringify({ confirm: true, ...(hierarchyAction ? { hierarchyAction } : {}) })
    });
  }

  async listReviewTasks(): Promise<ReviewTask[]> {
    if (this.demoMode) {
      return demoCards.filter((card) => card.status === "draft").map((card) => {
        const reasons = card.evidence.some((item) =>
          item.semanticReliability === "low" || item.semanticReliability === "unknown"
        ) ? ["evidence_reliability"] : [];
        return {
          id: `demo-task-${card.id}`,
          sourceId: card.id,
          generationSetId: card.id,
          status: "pending",
          version: 1,
          cards: [{
            cardId: card.id,
            decision: "pending",
            eligible: reasons.length === 0,
            exclusionReasons: reasons,
            cardRevision: card.revision,
            card: structuredClone(card),
            children: []
          }],
          createdAt: card.createdAt
        };
      });
    }
    return request<ReviewTask[]>("/api/review-tasks");
  }

  async confirmEligible(task: ReviewTask, cardIds?: string[]): Promise<ReviewTask> {
    if (this.demoMode) {
      const eligible = task.cards.filter((item) =>
        item.eligible && (!cardIds || cardIds.includes(item.cardId))
      );
      for (const item of eligible) {
        const card = demoCards.find((candidate) => candidate.id === item.cardId);
        if (card) {
          card.status = "confirmed";
          card.indexStatus = "indexed";
          card.reviewedAt = new Date().toISOString();
          card.revision += 1;
        }
      }
      return { ...task, version: task.version + 1, status: "completed" };
    }
    return request<ReviewTask>(`/api/review-tasks/${task.id}/confirm-eligible`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: task.version,
        ...(cardIds ? { cardIds } : {})
      })
    });
  }

  async search(
    query: string,
    intent?: "task_solving" | "practice" | "general"
  ): Promise<SearchResult[]> {
    return this.demoMode
      ? demoSearch(demoCards, query)
      : request<SearchResult[]>(
          `/api/search?q=${encodeURIComponent(query)}${intent ? `&intent=${intent}` : ""}`
        );
  }
}
