import type { Card, Evidence, Revision, SearchResult } from "./model.js";

const fixtureDefinitions = [
  {
    title: "AI 产品评测：从离线指标走向真实任务",
    summary: "可靠评测需要把离线指标、人工复核的 Bad Case 与真实任务结果放在同一证据链中。",
    category: "AI 产品评测",
    tags: ["评测体系", "Bad Case", "Human Review"],
    status: "confirmed" as const,
    points: [
      "离线指标只能描述局部性能，不能替代真实任务中的用户结果。",
      "Bad Case 必须保留输入、模型版本、提示词版本和人工判断。"
    ]
  },
  {
    title: "RAG 产品为什么需要先设计失败体验",
    summary: "RAG 的产品价值不仅来自召回率，也来自系统如何诚实地表达“没有足够依据”。",
    category: "RAG",
    tags: ["RAG", "失败体验", "可信 AI"],
    status: "confirmed" as const,
    points: [
      "无相关证据时应返回明确的无结果状态，而不是生成看似完整的答案。",
      "检索结果需要同时展示匹配原因和来源入口。"
    ]
  },
  {
    title: "Human-in-the-loop 不是审核按钮，而是一条责任边界",
    summary: "人工确认必须发生在模型草稿成为正式资产之前，并保留修改前后的版本。",
    category: "AI 工作流",
    tags: ["HITL", "责任边界", "审计"],
    status: "draft" as const,
    points: [
      "AI 输出应被标记为草稿，不能默认拥有正式知识状态。",
      "人工确认需要保存模型草稿和用户修订之间的差异。"
    ]
  },
  {
    title: "从收藏夹到知识资产：语义结构比自动摘要更重要",
    summary: "摘要解决阅读速度，语义结构和原文证据才决定知识能否在未来任务中被调用。",
    category: "知识管理",
    tags: ["知识资产", "语义结构", "证据"],
    status: "confirmed" as const,
    points: [
      "知识卡片需要区分原文事实、AI 推断和用户自己的理解。",
      "每个核心知识点都应能够返回对应原文。"
    ]
  },
  {
    title: "面向 AI 产品经理的 Prompt 版本管理",
    summary: "提示词是产品逻辑的一部分，评测、上线和复盘都必须记录其版本。",
    category: "Prompt Engineering",
    tags: ["Prompt", "版本管理", "可复现"],
    status: "confirmed" as const,
    points: [
      "仅记录模型名称无法复现实验或线上结果。",
      "提示词版本应与模型调用记录和评测结果关联。"
    ]
  },
  {
    title: "为什么用户的修改比“满意/不满意”更有学习价值",
    summary: "用户对标题和知识点的具体修订，比单一反馈按钮包含更丰富的偏好证据。",
    category: "反馈系统",
    tags: ["反馈", "Revision", "偏好学习"],
    status: "draft" as const,
    points: [
      "修改前后的内容差异可以帮助识别提炼偏差。",
      "行为证据不能被直接解释成用户的收藏动机。"
    ]
  },
  {
    title: "Task-aware Retrieval：让知识在项目现场重新出现",
    summary: "未来检索不只接收关键词，还需要理解项目目标、阶段和交付物。",
    category: "知识检索",
    tags: ["Task-aware", "Retrieval", "项目上下文"],
    status: "confirmed" as const,
    points: [
      "任务上下文应与用户知识库分开存储并明确授权边界。",
      "调用结果需要说明知识为什么适用于当前任务。"
    ]
  },
  {
    title: "AI 功能立项前必须回答的五个问题：用户决策、失败成本、证据来源、人工边界与评测闭环",
    summary: "在讨论模型能力之前，先明确用户在哪个决策点需要帮助以及错误输出由谁承担。",
    category: "AI 产品策略",
    tags: ["立项", "产品判断", "风险"],
    status: "confirmed" as const,
    points: [
      "模型能力不能替代对用户问题和业务决策点的定义。",
      "失败成本决定是否需要人工确认以及确认发生的位置。"
    ]
  },
  {
    title: "知识卡片提取失败：页面仅包含图片",
    summary: "该帖子没有足够的可提取文字，当前 text-only MVP 不生成知识卡片。",
    category: "处理失败",
    tags: ["Text Only", "提取失败"],
    status: "failed" as const,
    points: ["多模态内容不在当前 MVP 范围内。"]
  },
  {
    title: "如何设计一个可解释的语义搜索结果",
    summary: "相关性分数不是解释；用户需要看到匹配的知识点、原文和来源。",
    category: "搜索体验",
    tags: ["语义搜索", "可解释", "UX"],
    status: "draft" as const,
    points: [
      "搜索结果应优先展示用户能理解的匹配原因。",
      "展开证据时不能丢失原始查询和结果上下文。"
    ]
  }
];

function buildCard(index: number, definition: typeof fixtureDefinitions[number]): Card {
  const id = `demo-card-${String(index + 1).padStart(2, "0")}`;
  const evidence: Evidence[] = definition.points.map((point, pointIndex) => {
    if (index === 2 && pointIndex === 0) {
      return {
        id: `${id}-evidence-${pointIndex + 1}`,
        evidenceType: "image",
        locator: "image-0001:block-0001",
        quote: point,
        originalQuote: point,
        imageId: "demo-ocr-image-1",
        imageOrder: 0,
        imageHash: "d".repeat(64),
        boundingBox: {
          x: 90,
          y: 235,
          width: 820,
          height: 150,
          rotation: 0,
          coordinateSpace: "normalized_1000"
        },
        confidence: null,
        confidenceSource: "unavailable",
        humanVerified: false,
        ocrProvider: "alibaba-cloud-model-studio",
        ocrModel: "qwen-vl-ocr-2025-11-20",
        ocrModelVersion: "qwen-vl-ocr-2025-11-20",
        imageUrl: "/demo-ocr-evidence.svg",
        regionIds: [`${id}-ocr-region-01`, `${id}-ocr-region-02`],
        semanticReliability: "low",
        reliabilityReason: "段落语义基本连贯，但与帖子正文缺少可交叉验证的文字。",
        assessmentProvider: "fake",
        assessmentModel: "fake-grounded-v1",
        assessmentPromptVersion: "integrated-evidence-review-v2",
        assessedAt: "2026-07-29T02:30:00.000Z"
      };
    }
    return {
      id: `${id}-evidence-${pointIndex + 1}`,
      evidenceType: "text",
      locator: `block-${String(pointIndex + 1).padStart(4, "0")}`,
      quote: `${point} 这段原文用于验证知识点与来源之间的关系，并展示较长文字在不同视口下的换行表现。`
    };
  });
  if (index === 2) {
    evidence.push({
      id: `${id}-ocr-region-01`,
      evidenceType: "image",
      locator: "image-0001:region-0001",
      quote: definition.points[0]!,
      imageId: "demo-ocr-image-1",
      imageOrder: 0,
      imageHash: "d".repeat(64),
      boundingBox: {
        x: 90, y: 235, width: 820, height: 70,
        rotation: 0, coordinateSpace: "normalized_1000"
      },
      confidence: null,
      confidenceSource: "unavailable",
      humanVerified: false,
      ocrProvider: "alibaba-cloud-model-studio",
      ocrModel: "qwen-vl-ocr-2025-11-20",
      ocrModelVersion: "qwen-vl-ocr-2025-11-20",
      imageUrl: "/demo-ocr-evidence.svg"
    });
  }
  const createdAt = new Date(Date.UTC(2026, 6, 18 + index, 2 + index, 30)).toISOString();
  return {
    id,
    status: definition.status,
    indexStatus: definition.status === "confirmed" ? "indexed" : "not_indexed",
    title: definition.title,
    oneSentenceSummary: definition.summary,
    category: definition.category,
    tags: definition.tags,
    knowledgePoints: definition.points.map((statement, pointIndex) => ({
      id: `${id}-point-${pointIndex + 1}`,
      statement,
      evidenceIds: [evidence[pointIndex]!.id]
    })),
    evidence,
    aiSuggestions: definition.status === "failed"
      ? []
      : ["可以在下一次 AI 产品方案评审中，把这条知识作为检查清单的依据。"],
    userNotes: index % 3 === 0
      ? ["这条内容与我正在整理的 AI 产品评测框架有关。"]
      : [],
    source: {
      rawText: evidence.map((item) => item.quote).join("\n\n"),
      canonicalUrl: `https://www.xiaohongshu.com/explore/${id}`,
      author: `学习作者 ${index + 1}`
    },
    generation: {
      model: "fake-grounded-v1",
      promptVersion: "grounded-card-v1"
    },
    revision: definition.status === "confirmed" ? 2 : 1,
    createdAt,
    ...(definition.status === "confirmed"
      ? { reviewedAt: new Date(Date.parse(createdAt) + 3_600_000).toISOString() }
      : {})
  };
}

export const initialDemoCards: Card[] = fixtureDefinitions.map((definition, index) =>
  buildCard(index, definition)
);

export function demoRevisions(card: Card): Revision[] {
  const revisions: Revision[] = [
    {
      revision: 1,
      title: card.title,
      createdBy: "ai",
      createdAt: card.createdAt
    }
  ];
  if (card.revision > 1) {
    revisions.unshift({
      revision: card.revision,
      title: card.title,
      createdBy: "user",
      createdAt: card.reviewedAt ?? card.createdAt
    });
  }
  return revisions;
}

export function demoSearch(cards: Card[], query: string): SearchResult[] {
  const terms = query.toLowerCase().split(/\s+/u).filter(Boolean);
  return cards
    .filter((card) => card.status === "confirmed")
    .map((card) => {
      const haystack = [
        card.title,
        card.oneSentenceSummary,
        card.category,
        ...card.tags,
        ...card.knowledgePoints.map((point) => point.statement)
      ].join(" ").toLowerCase();
      const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
      const semanticFallback = query.length > 1 && (
        card.title.includes("评测") ||
        card.title.includes("知识") ||
        card.title.includes("搜索")
      );
      return { card, score: score || (semanticFallback ? 0.25 : 0) };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 6)
    .map(({ card, score }) => ({
      cardId: card.id,
      title: card.title,
      oneSentenceSummary: card.oneSentenceSummary,
      matchReason: score >= 1
        ? "关键词与已确认知识点匹配；结果仅来自你的知识资产。"
        : "语义相近；结果仅来自你的已确认知识资产。",
      sourceUrl: card.source.canonicalUrl,
      knowledgePoints: card.knowledgePoints.map((point) => ({
        statement: point.statement,
        evidence: point.evidenceIds.flatMap((id) => {
          const found = card.evidence.find((item) => item.id === id);
          return found ? [found] : [];
        })
      }))
    }));
}
