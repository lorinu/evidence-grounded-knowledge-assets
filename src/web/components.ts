import type { Card, Evidence, Route, SearchResult } from "./model.js";

export const escapeHtml = (value: string) => value.replace(/[&<>"']/gu, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#039;"
})[character]!);

export function formatDate(value?: string): string {
  if (!value) return "尚未确认";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(new Date(value));
}

const icons: Record<string, string> = {
  dashboard: '<path d="M4 13h6V4H4v9Zm0 7h6v-4H4v4Zm10 0h6v-9h-6v9Zm0-16v4h6V4h-6Z"/>',
  collect: '<path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="9"/>',
  review: '<path d="m5 12 4 4L19 6"/><path d="M21 12a9 9 0 1 1-5.3-8.2"/>',
  library: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  arrow: '<path d="m9 18 6-6-6-6"/>',
  external: '<path d="M14 3h7v7M10 14 21 3"/><path d="M21 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6"/>',
  evidence: '<path d="M6 4h12v16H6z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  spark: '<path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z"/><path d="m19 15 .7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7L19 15Z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="m15 18-6-6 6-6"/>'
};

export function icon(name: keyof typeof icons, className = ""): string {
  return `<svg class="icon ${className}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

const navigation = [
  { route: "textCards", label: "纯文本卡片", path: "/text-cards", icon: "spark" as const },
  { route: "dashboard", label: "总览", path: "/", icon: "dashboard" as const },
  { route: "collect", label: "添加收藏", path: "/collect", icon: "collect" as const },
  { route: "review", label: "待确认", path: "/review", icon: "review" as const },
  { route: "library", label: "知识库", path: "/library", icon: "library" as const },
  { route: "search", label: "搜索", path: "/search", icon: "search" as const }
];

export function routeName(route: Route): string {
  return route.name === "card" ? "library" : route.name;
}

export function withDemo(path: string, demoMode: boolean): string {
  if (!demoMode) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set("demo", "populated");
  return `${url.pathname}${url.search}`;
}

export function appShell(options: {
  route: Route;
  content: string;
  demoMode: boolean;
  pendingCount: number;
}): string {
  const active = routeName(options.route);
  const nav = navigation.map((item) => `
    <a class="nav-item ${active === item.route ? "active" : ""}" href="${withDemo(item.path, options.demoMode)}" data-link>
      ${icon(item.icon)}
      <span>${item.label}</span>
      ${item.route === "review" && options.pendingCount > 0
        ? `<strong class="nav-count">${options.pendingCount}</strong>`
        : ""}
    </a>
  `).join("");
  return `
    <div class="app-layout">
      <aside class="sidebar" aria-label="主导航">
        <a class="brand" href="${withDemo("/", options.demoMode)}" data-link aria-label="有据首页">
          <span class="brand-mark">据</span>
          <span><strong>有据</strong><small>EVIDENCE FIRST</small></span>
        </a>
        <nav class="side-nav">${nav}</nav>
        <div class="sidebar-note">
          <span class="live-dot"></span>
          <p><strong>Text + OCR MVP</strong><br />知识点必须绑定原文</p>
        </div>
      </aside>
      <header class="mobile-header">
        <a class="brand compact" href="${withDemo("/", options.demoMode)}" data-link>
          <span class="brand-mark">据</span><strong>有据</strong>
        </a>
        <a class="quick-collect" href="${withDemo("/collect", options.demoMode)}" data-link>
          ${icon("collect")} 添加
        </a>
      </header>
      <main class="app-main" id="main-content" tabindex="-1">${options.content}</main>
      <nav class="bottom-nav" aria-label="移动端主导航">${nav}</nav>
    </div>
  `;
}

export function pageHeading(options: {
  eyebrow: string;
  title: string;
  description: string;
  action?: string;
}): string {
  return `
    <header class="page-heading">
      <div>
        <p class="eyebrow">${escapeHtml(options.eyebrow)}</p>
        <h1>${escapeHtml(options.title)}</h1>
        <p class="page-description">${escapeHtml(options.description)}</p>
      </div>
      ${options.action ?? ""}
    </header>
  `;
}

export function statusBadge(card: Card): string {
  const label = card.status === "confirmed"
    ? "证据已确认"
    : card.status === "draft"
      ? "等待确认"
      : "处理失败";
  return `<span class="status-badge ${card.status}"><span></span>${label}</span>`;
}

export function cardTypeLabel(type: Card["cardType"]): string {
  return ({
    legacy: "历史卡片",
    framework: "框架",
    step: "步骤",
    guide: "指南",
    collection: "题集",
    question: "练习题",
    qa: "题目与原答案"
  } as const)[type ?? "legacy"];
}

export function knowledgeCard(card: Card, demoMode: boolean): string {
  return `
    <article class="knowledge-card ${card.status}" data-card-id="${card.id}">
      <div class="card-topline">
        <div>${statusBadge(card)}<span class="type-badge">${cardTypeLabel(card.cardType)}</span></div>
        <time>${formatDate(card.reviewedAt ?? card.createdAt)}</time>
      </div>
      <a class="card-link" href="${withDemo(`/cards/${card.id}`, demoMode)}" data-link>
        <h3>${escapeHtml(card.title)}</h3>
        ${card.parentCardId ? '<small class="parent-context">来自上级知识卡片</small>' : ""}
      </a>
      <p>${escapeHtml(card.oneSentenceSummary)}</p>
      <div class="tag-row">${card.tags.slice(0, 4).map((tag) => `<span>#${escapeHtml(tag)}</span>`).join("")}</div>
      <div class="card-footer">
        <span>${escapeHtml(card.category)}</span>
        <a href="${withDemo(`/cards/${card.id}`, demoMode)}" data-link aria-label="打开 ${escapeHtml(card.title)}">
          查看资产 ${icon("arrow")}
        </a>
      </div>
    </article>
  `;
}

export function evidenceQuote(
  evidence: Evidence,
  options: { review?: boolean; instance?: string } = {}
): string {
  const elementId = `${evidence.id}${options.instance ?? ""}`;
  if (evidence.evidenceType === "image" && evidence.imageId && evidence.boundingBox) {
    const box = evidence.boundingBox;
    const isIntegratedBlock = Boolean(evidence.regionIds?.length);
    const confidence = evidence.confidence === null || evidence.confidence === undefined
      ? "服务商未提供置信度"
      : `${Math.round(evidence.confidence * 100)}%（${evidence.confidenceSource}）`;
    const reliabilityLabels = {
      high: "高",
      medium: "中",
      low: "低",
      unknown: "未知"
    } as const;
    const reliability = evidence.semanticReliability
      ? reliabilityLabels[evidence.semanticReliability]
      : "未评估";
    const reliabilityWarning = ["low", "unknown"].includes(evidence.semanticReliability ?? "")
      ? " reliability-warning"
      : "";
    return `
      <figure class="evidence-quote image-evidence${reliabilityWarning}" id="${escapeHtml(elementId)}">
        <div class="image-evidence-frame">
          <img src="${escapeHtml(evidence.imageUrl ?? `/api/images/${encodeURIComponent(evidence.imageId)}`)}" alt="第 ${(evidence.imageOrder ?? 0) + 1} 张来源图片，已标出证据范围" loading="lazy" />
          <span class="ocr-region-box" style="left:${box.x / 10}%;top:${box.y / 10}%;width:${box.width / 10}%;height:${box.height / 10}%"></span>
        </div>
        <figcaption>
          <div class="quote-meta">${icon("evidence")} <span>图片 ${(evidence.imageOrder ?? 0) + 1}</span><strong>${isIntegratedBlock ? "整合文字段落" : "OCR Region（只读溯源）"}</strong></div>
          <p>${escapeHtml(evidence.quote)}</p>
          ${isIntegratedBlock ? `
            <dl class="ocr-provenance">
              <div><dt>语义可靠性</dt><dd>${escapeHtml(reliability)}</dd></div>
              <div><dt>判断理由</dt><dd>${escapeHtml(evidence.reliabilityReason ?? "暂无评估理由")}</dd></div>
              <div><dt>评估模型</dt><dd>${escapeHtml(`${evidence.assessmentProvider ?? "unknown"} / ${evidence.assessmentModel ?? "unknown"}`)}</dd></div>
            </dl>
            ${evidence.reviewedText && evidence.originalQuote !== evidence.reviewedText ? `
              <details class="raw-source"><summary>查看机器整合原文</summary><p>${escapeHtml(evidence.originalQuote ?? "")}</p></details>
            ` : ""}
          ` : `
            <dl class="ocr-provenance">
              <div><dt>OCR 提供方置信度</dt><dd>${escapeHtml(confidence)}</dd></div>
              <div><dt>OCR 模型</dt><dd>${escapeHtml(`${evidence.ocrProvider ?? "unknown"} / ${evidence.ocrModelVersion ?? evidence.ocrModel ?? "unknown"}`)}</dd></div>
              <div><dt>历史人工核验</dt><dd>${evidence.humanVerified ? "有记录" : "无记录"}</dd></div>
            </dl>
          `}
          ${options.review && isIntegratedBlock ? `
            <label class="ocr-correction-label">
              审核或修订整合文字段落
              <textarea class="evidence-block-review" data-evidence-id="${escapeHtml(evidence.id)}" data-current-text="${escapeHtml(evidence.quote)}">${escapeHtml(evidence.quote)}</textarea>
            </label>
          ` : ""}
        </figcaption>
      </figure>
    `;
  }
  return `
    <blockquote class="evidence-quote" id="${escapeHtml(elementId)}">
      <div class="quote-meta">${icon("evidence")} <span>${escapeHtml(evidence.locator)}</span><strong>正文原文证据</strong></div>
      <p>${escapeHtml(evidence.quote)}</p>
    </blockquote>
  `;
}

export function statePanel(options: {
  kind: "empty" | "error" | "loading" | "success";
  title: string;
  description: string;
  action?: string;
}): string {
  return `
    <section class="state-panel ${options.kind}" role="${options.kind === "error" ? "alert" : "status"}">
      <span class="state-symbol">${options.kind === "error" ? "!" : options.kind === "success" ? "✓" : "·"}</span>
      <h2>${escapeHtml(options.title)}</h2>
      <p>${escapeHtml(options.description)}</p>
      ${options.action ?? ""}
    </section>
  `;
}

export function skeletonCards(count = 4): string {
  return `<div class="card-grid" aria-label="正在加载">${Array.from({ length: count }, () => `
    <div class="skeleton-card">
      <span></span><strong></strong><p></p><p></p><footer></footer>
    </div>
  `).join("")}</div>`;
}

export function resultCard(result: SearchResult, index = 0): string {
  return `
    <article class="search-result">
      <div class="result-index" aria-label="第 ${index + 1} 个结果">${String(index + 1).padStart(2, "0")}</div>
      <div class="result-body">
        <h2>${escapeHtml(result.title)}</h2>
        <div class="result-type-row"><span class="type-badge">${cardTypeLabel(result.cardType)}</span>
          ${result.parentTitle ? `<span>归属：${escapeHtml(result.parentTitle)}</span>` : ""}
          ${result.answerStatus === "not_provided" ? "<span>原帖未提供答案</span>" : ""}
          ${result.answerStatus === "source_provided" ? "<span>含原帖答案</span>" : ""}
        </div>
        <p class="result-summary">${escapeHtml(result.oneSentenceSummary)}</p>
        <div class="match-reason">${icon("spark")} ${escapeHtml(result.matchReason)}</div>
        ${result.orderedChildren?.length ? `
          <ol class="result-children">
            ${result.orderedChildren.map((child) => `<li><span>${child.siblingOrder + 1}</span>${escapeHtml(child.title)}</li>`).join("")}
          </ol>
        ` : ""}
        <div class="result-points">
          ${result.knowledgePoints.map((point, pointIndex) => `
            <details ${pointIndex === 0 ? "open" : ""}>
              <summary><span>${String(pointIndex + 1).padStart(2, "0")}</span>${escapeHtml(point.statement)}</summary>
              ${point.evidence.map((item) => evidenceQuote(item)).join("")}
            </details>
          `).join("")}
        </div>
        <a class="source-link" href="${escapeHtml(result.sourceUrl)}" target="_blank" rel="noreferrer">
          回到原帖 ${icon("external")}
        </a>
      </div>
    </article>
  `;
}
