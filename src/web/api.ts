import { demoRevisions, demoSearch, initialDemoCards } from "./fixtures.js";
import type { Card, Revision, SearchResult } from "./model.js";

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

  async reviewOcrEvidence(
    card: Card,
    regionId: string,
    correctedText: string
  ): Promise<Card> {
    if (this.demoMode) {
      const index = demoCards.findIndex((item) => item.id === card.id);
      const updated = {
        ...card,
        evidence: card.evidence.map((item) => item.id === regionId
          ? { ...item, quote: correctedText || item.quote, humanVerified: true }
          : item)
      };
      demoCards[index] = updated;
      return structuredClone(updated);
    }
    return request<Card>(`/api/cards/${card.id}/evidence/${regionId}`, {
      method: "PATCH",
      body: JSON.stringify({
        humanVerified: true,
        ...(correctedText.trim() ? { correctedText: correctedText.trim() } : {})
      })
    });
  }

  async save(card: Card, input: {
    title: string;
    knowledgePoints: Array<{ statement: string; evidenceIds: string[] }>;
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

  async delete(card: Card): Promise<void> {
    if (this.demoMode) {
      demoCards = demoCards.filter((item) => item.id !== card.id);
      return;
    }
    await request(`/api/cards/${card.id}`, {
      method: "DELETE",
      body: JSON.stringify({ confirm: true })
    });
  }

  async search(query: string): Promise<SearchResult[]> {
    return this.demoMode
      ? demoSearch(demoCards, query)
      : request<SearchResult[]>(`/api/search?q=${encodeURIComponent(query)}`);
  }
}
