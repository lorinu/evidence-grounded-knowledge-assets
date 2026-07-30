import { KnowledgeApi } from "./api.js";
import {
  appShell,
  escapeHtml,
  evidenceQuote,
  formatDate,
  icon,
  knowledgeCard,
  pageHeading,
  resultCard,
  skeletonCards,
  statePanel,
  statusBadge,
  withDemo
} from "./components.js";
import type { Card, Revision, Route, SearchResult } from "./model.js";

const app = document.querySelector<HTMLElement>("#app")!;
const demoMode = new URLSearchParams(window.location.search).has("demo");
const api = new KnowledgeApi(demoMode);
let cards: Card[] = [];
let libraryCategory = "全部";
let librarySort = "recent";

function parseRoute(): Route {
  const url = new URL(window.location.href);
  const path = url.pathname.replace(/\/+$/u, "") || "/";
  if (path === "/collect") return { name: "collect" };
  if (path === "/review") {
    const cardId = url.searchParams.get("card");
    return cardId ? { name: "review", cardId } : { name: "review" };
  }
  if (path === "/library") return { name: "library" };
  if (path === "/search") return { name: "search", query: url.searchParams.get("q") ?? "" };
  const cardMatch = path.match(/^\/cards\/([^/]+)$/u);
  if (cardMatch?.[1]) return { name: "card", cardId: decodeURIComponent(cardMatch[1]) };
  return { name: "dashboard" };
}

function href(path: string): string {
  return withDemo(path, demoMode);
}

function pendingCount() {
  return cards.filter((card) => card.status === "draft").length;
}

function renderShell(route: Route, content: string) {
  app.innerHTML = appShell({ route, content, demoMode, pendingCount: pendingCount() });
  document.title = `${routeTitle(route)} · 有据`;
  bindShell();
}

function routeTitle(route: Route): string {
  switch (route.name) {
    case "dashboard": return "总览";
    case "collect": return "添加收藏";
    case "review": return "待确认";
    case "library": return "知识库";
    case "card": return "知识资产";
    case "search": return "搜索";
  }
}

function bindShell() {
  document.querySelectorAll<HTMLAnchorElement>("a[data-link]").forEach((anchor) => {
    anchor.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || anchor.target === "_blank") return;
      event.preventDefault();
      navigate(anchor.href);
    });
  });
}

function navigate(target: string) {
  const url = new URL(target, window.location.origin);
  window.history.pushState({}, "", `${url.pathname}${url.search}`);
  void render();
}

function dashboardView(): string {
  const confirmed = cards.filter((card) => card.status === "confirmed");
  const drafts = cards.filter((card) => card.status === "draft");
  const failed = cards.filter((card) => card.status === "failed");
  const recent = [...confirmed].sort((left, right) =>
    Date.parse(right.reviewedAt ?? right.createdAt) - Date.parse(left.reviewedAt ?? left.createdAt)
  ).slice(0, 4);
  const next = drafts[0];
  return `
    <div class="page dashboard-page">
      <section class="dashboard-hero">
        <div class="hero-copy">
          <p class="eyebrow">PERSONAL KNOWLEDGE ASSETS</p>
          <h1>让过去的收藏，<br /><em>在未来重新出现。</em></h1>
          <p>有据把碎片化内容转化为绑定原文、经过你确认的知识资产。需要时，你不必记得标题，只要描述问题。</p>
          <div class="hero-actions">
            <a class="button primary" href="${href("/collect")}" data-link>${icon("collect")} 添加一条收藏</a>
            <a class="button quiet" href="${href("/search")}" data-link>${icon("search")} 搜索知识库</a>
          </div>
        </div>
        <div class="hero-manifesto" aria-label="产品原则">
          <span class="manifesto-number">01</span>
          <p>Evidence before confidence.</p>
          <strong>每个知识点<br />必须回到原文。</strong>
          <div class="manifesto-rule"></div>
          <small>AI 生成草稿<br />你决定什么成为资产</small>
        </div>
      </section>

      <section class="metric-grid" aria-label="知识库概览">
        <article class="metric-card primary-metric">
          <span>已确认知识资产</span>
          <strong>${confirmed.length.toString().padStart(2, "0")}</strong>
          <p>每一项都保留原文证据</p>
        </article>
        <article class="metric-card">
          <span>等待你确认</span>
          <strong>${drafts.length.toString().padStart(2, "0")}</strong>
          <p>${drafts.length ? "草稿已准备，可以开始核对" : "目前没有待处理草稿"}</p>
        </article>
        <article class="metric-card">
          <span>需要处理</span>
          <strong>${failed.length.toString().padStart(2, "0")}</strong>
          <p>失败内容不会进入知识库</p>
        </article>
      </section>

      <section class="dashboard-grid">
        <div class="next-action panel-surface">
          <div class="section-label"><span>下一步</span><small>NEXT ACTION</small></div>
          ${next ? `
            <div class="next-card">
              <div>
                ${statusBadge(next)}
                <h2>${escapeHtml(next.title)}</h2>
                <p>${escapeHtml(next.oneSentenceSummary)}</p>
              </div>
              <a class="round-action" href="${href(`/review?card=${next.id}`)}" data-link aria-label="开始确认">
                ${icon("arrow")}
              </a>
            </div>
            <div class="next-meta"><span>${next.knowledgePoints.length} 个核心知识点</span><span>${next.evidence.length} 段原文证据</span></div>
          ` : statePanel({
            kind: "empty",
            title: "没有等待确认的草稿",
            description: "添加一条新的收藏，AI 会先生成有据草稿。",
            action: `<a class="text-link" href="${href("/collect")}" data-link>添加收藏 ${icon("arrow")}</a>`
          })}
        </div>
        <div class="quick-search panel-surface">
          <div class="section-label"><span>快速找回</span><small>SEMANTIC SEARCH</small></div>
          <h2>你正在寻找什么？</h2>
          <p>不需要记得原帖标题，用你现在的问题描述它。</p>
          <form id="dashboard-search" class="search-box">
            ${icon("search")}
            <input name="q" type="search" placeholder="例如：AI 产品如何做 Bad Case 复盘？" aria-label="搜索知识资产" required />
            <button type="submit" aria-label="开始搜索">${icon("arrow")}</button>
          </form>
          <div class="query-examples"><span>试着搜索</span><button data-query="AI 产品评测">AI 产品评测</button><button data-query="RAG 失败体验">RAG 失败体验</button></div>
        </div>
      </section>

      <section class="recent-section">
        <div class="section-title-row">
          <div><p class="eyebrow">RECENTLY CONFIRMED</p><h2>最近进入知识库</h2></div>
          <a class="text-link" href="${href("/library")}" data-link>查看全部 ${icon("arrow")}</a>
        </div>
        ${recent.length
          ? `<div class="card-grid">${recent.map((card) => knowledgeCard(card, demoMode)).join("")}</div>`
          : statePanel({
              kind: "empty",
              title: "知识库还是空的",
              description: "确认第一张有据卡片后，它会出现在这里。",
              action: `<a class="button primary" href="${href("/collect")}" data-link>从一条收藏开始</a>`
            })}
      </section>
    </div>
  `;
}

function bindDashboard() {
  const form = document.querySelector<HTMLFormElement>("#dashboard-search");
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = new FormData(form).get("q")?.toString().trim();
    if (query) navigate(href(`/search?q=${encodeURIComponent(query)}`));
  });
  document.querySelectorAll<HTMLButtonElement>("[data-query]").forEach((button) => {
    button.addEventListener("click", () => navigate(href(`/search?q=${encodeURIComponent(button.dataset.query ?? "")}`)));
  });
}

function collectView(): string {
  return `
    <div class="page narrow-page collect-page">
      ${pageHeading({
        eyebrow: "COLLECT · TEXT + IMAGE OCR",
        title: "先把它保存下来。",
        description: "直接粘贴从小红书复制的完整分享内容，也可以粘贴纯链接。有据会自动找到其中的帖子链接。"
      })}
      <section class="collect-card">
        <div class="collect-index">01</div>
        <form id="collect-form">
          <label for="source-url">小红书分享内容或链接</label>
          <div class="url-field">
            <span>分享</span>
            <textarea id="source-url" name="url" maxlength="10000" rows="4" placeholder="粘贴包含标题、表情和链接的完整分享内容，或直接粘贴小红书链接" required></textarea>
          </div>
          <p class="field-hint">系统只会保存去除访问参数后的帖子地址，不保存整段分享文案。</p>
          <button class="button primary full" type="submit">${icon("spark")} 提取正文与图片文字</button>
        </form>
        <div id="collect-feedback" aria-live="polite"></div>
      </section>
      <section class="boundary-card">
        <div class="boundary-mark">OCR</div>
        <div>
          <p class="eyebrow">CURRENT SUPPORT BOUNDARY</p>
          <h2>识别正文与图片中的文字</h2>
          <p>通用视觉理解、图表推理、视频和音频仍不在 MVP。图片不可访问或 OCR 文字不足时会明确停止，不会猜测。</p>
        </div>
      </section>
      <div class="flow-line" aria-label="处理步骤">
        <span><strong>01</strong>读取页面与图片</span><i></i>
        <span><strong>02</strong>OCR 并绑定区域</span><i></i>
        <span><strong>03</strong>等待你确认</span>
      </div>
    </div>
  `;
}

function bindCollect() {
  const form = document.querySelector<HTMLFormElement>("#collect-form");
  const feedback = document.querySelector<HTMLElement>("#collect-feedback")!;
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector<HTMLButtonElement>("button[type='submit']")!;
    const input = form.querySelector<HTMLTextAreaElement>("#source-url")!;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.innerHTML = `${icon("spark")} 正在生成有据草稿…`;
    feedback.innerHTML = `
      <div class="processing-steps" role="status">
        <span class="done">解析分享内容中的小红书链接</span>
        <span class="active">安全读取页面与有序图片</span>
        <span>OCR 并构建原图区域证据</span>
        <span>生成结构化知识草稿</span>
      </div>
    `;
    try {
      const result = await api.ingest(input.value);
      if (result.status === "failed") throw new Error(result.failureMessage ?? "内容处理失败。");
      feedback.innerHTML = statePanel({
        kind: "success",
        title: "有据草稿已经准备好",
        description: "下一步只需要核对标题、知识点和原文证据。",
        action: result.cardId
          ? `<a class="button primary" href="${href(`/review?card=${result.cardId}`)}" data-link>开始确认 ${icon("arrow")}</a>`
          : `<a class="button primary" href="${href("/review")}" data-link>查看待确认队列</a>`
      });
      bindShell();
      cards = await api.listCards();
    } catch (error) {
      feedback.innerHTML = statePanel({
        kind: "error",
        title: "这条收藏暂时无法处理",
        description: error instanceof Error ? error.message : "处理失败，请稍后重试。",
        action: '<button class="button quiet" type="button" id="retry-collect">保留链接并重试</button>'
      });
      document.querySelector("#retry-collect")?.addEventListener("click", () => form.requestSubmit());
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.innerHTML = `${icon("spark")} 提取正文与图片文字`;
    }
  });
}

function reviewView(selected?: Card): string {
  const drafts = cards.filter((card) => card.status === "draft");
  const active = selected ?? drafts[0];
  const queue = drafts.map((card, index) => `
    <a class="queue-item ${active?.id === card.id ? "active" : ""}" href="${href(`/review?card=${card.id}`)}" data-link>
      <span>${String(index + 1).padStart(2, "0")}</span>
        <div><strong>${escapeHtml(card.title)}</strong><small>1 张知识卡片 · ${card.knowledgePoints[0]?.evidenceIds.length ?? 0} 个证据块</small></div>
      ${icon("arrow")}
    </a>
  `).join("");
  return `
    <div class="page review-page">
      ${pageHeading({
        eyebrow: "HUMAN-IN-THE-LOOP",
        title: "决定什么成为知识资产。",
        description: "AI 只生成草稿。你确认标题、知识点和原文关系后，它才会进入正式知识库。",
        action: `<div class="pending-chip"><strong>${drafts.length}</strong><span>等待确认</span></div>`
      })}
      ${!active ? statePanel({
        kind: "empty",
        title: "没有等待确认的草稿",
        description: "当前队列已经处理完成。添加一条收藏后，新的有据草稿会出现在这里。",
        action: `<a class="button primary" href="${href("/collect")}" data-link>添加收藏</a>`
      }) : `
        <div class="review-layout">
          <aside class="review-queue" aria-label="待确认队列">
            <div class="queue-heading"><span>待确认队列</span><strong>${drafts.length}</strong></div>
            ${queue}
          </aside>
          ${reviewWorkbench(active)}
        </div>
      `}
    </div>
  `;
}

function reviewWorkbench(card: Card): string {
  const evidenceMap = new Map(card.evidence.map((item) => [item.id, item]));
  const boundEvidenceIds = new Set(card.knowledgePoints.flatMap((point) => point.evidenceIds));
  const boundEvidence = card.evidence.filter((item) => boundEvidenceIds.has(item.id));
  const contributingRegionIds = new Set(boundEvidence.flatMap((item) => item.regionIds ?? []));
  const contributingRegions = card.evidence.filter((item) => contributingRegionIds.has(item.id));
  return `
    <section class="review-workbench" data-card-id="${card.id}">
      <div class="review-toolbar">
        <div>${statusBadge(card)}<span>Revision ${card.revision}</span></div>
        <a href="${escapeHtml(card.source.canonicalUrl)}" target="_blank" rel="noreferrer">查看原帖 ${icon("external")}</a>
      </div>
      <div class="review-columns">
        <form id="review-form" class="review-editor">
          <div class="field-group">
            <label for="review-title">知识卡片标题</label>
            <input id="review-title" class="title-field" value="${escapeHtml(card.title)}" required />
          </div>
          <div class="review-section-heading">
            <div><span>KNOWLEDGE CARD</span><h2>提炼后的完整观点</h2></div>
            <small>1 张卡片</small>
          </div>
          <div id="point-editors">
            ${card.knowledgePoints.map((point, index) => `
              <article class="point-editor" data-point-index="${index}">
                <div class="point-number">${String(index + 1).padStart(2, "0")}</div>
                <div>
                  <label for="point-${index}">知识点 ${index + 1}</label>
                  <textarea id="point-${index}" class="point-statement" required>${escapeHtml(point.statement)}</textarea>
                  <input class="point-evidence" type="hidden" value="${escapeHtml(point.evidenceIds.join(","))}" />
                  <button class="evidence-jump" type="button" data-evidence-target="${point.evidenceIds[0] ?? ""}">
                    ${icon("evidence")} ${point.evidenceIds.length} 段原文证据
                  </button>
                  <div class="mobile-evidence">
                    ${point.evidenceIds.map((id) => evidenceMap.get(id)).filter(Boolean).map((item) => evidenceQuote(item!, { review: Boolean(item!.regionIds), instance: "-mobile" })).join("")}
                  </div>
                </div>
              </article>
            `).join("")}
          </div>
          <div class="provenance-section ai">
            <div class="provenance-label">${icon("spark")} AI 建议 · 非作者原文</div>
            ${card.aiSuggestions.length
              ? card.aiSuggestions.map((item) => `<p>${escapeHtml(item)}</p>`).join("")
              : "<p>没有额外 AI 建议。</p>"}
          </div>
          <div class="field-group">
            <label for="review-notes">我的笔记 <span>与原文知识分开保存</span></label>
            <textarea id="review-notes" class="user-note-field" placeholder="可选：记录你自己的理解">${escapeHtml(card.userNotes.join("\n"))}</textarea>
          </div>
          <div id="review-feedback" aria-live="polite"></div>
        </form>
        <aside class="evidence-rail" aria-label="原文证据">
          <div class="evidence-rail-heading">
            <div><span>SOURCE EVIDENCE</span><h2>原文证据</h2></div>
            <span>${card.evidence.length} 段</span>
          </div>
          <p class="evidence-intro">请确认知识点与整合文字段落是否完整一致。OCR Region 仅保留为只读溯源，不需要逐条点击。</p>
          ${boundEvidence.map((item) => evidenceQuote(item, { review: Boolean(item.regionIds) })).join("")}
          ${contributingRegions.length ? `
            <details class="raw-source">
              <summary>诊断信息：查看构成段落的 ${contributingRegions.length} 个 OCR Region</summary>
              ${contributingRegions.map((item) => evidenceQuote(item)).join("")}
            </details>
          ` : ""}
          <details class="raw-source">
            <summary>查看完整提取文本</summary>
            <p>${escapeHtml(card.source.rawText)}</p>
          </details>
        </aside>
      </div>
      <div class="review-actions">
        <button class="button subtle danger-text" type="button" id="reject-card">删除这张知识候选</button>
        <div><span>一次确认当前知识点及全部整合段落</span><button class="button primary" form="review-form" type="submit">确认并入库 ${icon("arrow")}</button></div>
      </div>
    </section>
  `;
}

function bindReview(active?: Card) {
  if (!active) return;
  document.querySelectorAll<HTMLButtonElement>(".evidence-jump").forEach((button) => {
    button.addEventListener("click", () => {
      const target = document.querySelector<HTMLElement>(`#${CSS.escape(button.dataset.evidenceTarget ?? "")}`);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.classList.add("highlight");
      window.setTimeout(() => target?.classList.remove("highlight"), 1_200);
    });
  });
  const form = document.querySelector<HTMLFormElement>("#review-form");
  const feedback = document.querySelector<HTMLElement>("#review-feedback")!;
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = document.querySelector<HTMLButtonElement>(".review-actions button[type='submit']")!;
    submit.disabled = true;
    submit.textContent = "正在验证证据…";
    try {
      const knowledgePoints = Array.from(form.querySelectorAll<HTMLElement>(".point-editor")).map((element) => ({
        statement: element.querySelector<HTMLTextAreaElement>(".point-statement")!.value.trim(),
        evidenceIds: element.querySelector<HTMLInputElement>(".point-evidence")!.value.split(",").filter(Boolean)
      }));
      const evidenceRevisions = Array.from(
        form.closest(".review-workbench")!.querySelectorAll<HTMLTextAreaElement>(".evidence-block-review")
      ).flatMap((element) => {
        const reviewedText = element.value.trim();
        return reviewedText && reviewedText !== element.dataset.currentText
          ? [{ evidenceId: element.dataset.evidenceId ?? "", reviewedText }]
          : [];
      });
      const updated = await api.save(active, {
        title: form.querySelector<HTMLInputElement>("#review-title")!.value.trim(),
        knowledgePoints,
        evidenceRevisions,
        userNotes: form.querySelector<HTMLTextAreaElement>("#review-notes")!.value
          .split("\n").map((item) => item.trim()).filter(Boolean)
      });
      cards = await api.listCards();
      feedback.innerHTML = statePanel({
        kind: "success",
        title: "已经成为正式知识资产",
        description: "证据关系已验证，卡片已经进入可搜索知识库。",
        action: `<a class="button primary" href="${href(`/cards/${updated.id}`)}" data-link>查看知识资产</a>`
      });
      bindShell();
    } catch (error) {
      feedback.innerHTML = statePanel({
        kind: "error",
        title: "还不能确认这张卡片",
        description: error instanceof Error ? error.message : "请检查知识点与证据关系。"
      });
      feedback.scrollIntoView({ behavior: "smooth", block: "center" });
    } finally {
      submit.disabled = false;
      submit.innerHTML = `确认并入库 ${icon("arrow")}`;
    }
  });
  document.querySelector("#reject-card")?.addEventListener("click", async () => {
    if (!window.confirm("确认删除这张知识候选吗？来源图片、OCR Region 和 Evidence Block 会继续保留。")) return;
    await api.delete(active);
    cards = await api.listCards();
    navigate(href("/review"));
  });
}

function libraryView(): string {
  const categories = ["全部", ...new Set(cards.filter((card) => card.status === "confirmed").map((card) => card.category))];
  return `
    <div class="page library-page">
      ${pageHeading({
        eyebrow: "CONFIRMED KNOWLEDGE",
        title: "你的知识库。",
        description: "这里的每张卡片都经过人工确认，并且可以回到原文证据。",
        action: `<a class="button primary" href="${href("/collect")}" data-link>${icon("collect")} 添加收藏</a>`
      })}
      <section class="library-controls" aria-label="知识库筛选">
        <label class="library-search">${icon("search")}<input id="library-query" type="search" placeholder="筛选标题、摘要或标签" /></label>
        <label>分类<select id="library-category">${categories.map((category) => `<option ${category === libraryCategory ? "selected" : ""}>${escapeHtml(category)}</option>`).join("")}</select></label>
        <label>排序<select id="library-sort"><option value="recent">最近确认</option><option value="title">标题 A–Z</option><option value="category">分类</option></select></label>
      </section>
      <div class="library-summary"><strong id="library-count">0</strong><span>项已确认知识资产</span><i></i><span>Evidence-grounded</span></div>
      <div id="library-results"></div>
    </div>
  `;
}

function renderLibraryResults(query = "") {
  const container = document.querySelector<HTMLElement>("#library-results");
  if (!container) return;
  const normalized = query.trim().toLowerCase();
  const filtered = cards
    .filter((card) => card.status === "confirmed")
    .filter((card) => libraryCategory === "全部" || card.category === libraryCategory)
    .filter((card) => !normalized || [
      card.title, card.oneSentenceSummary, card.category, ...card.tags
    ].join(" ").toLowerCase().includes(normalized))
    .sort((left, right) => {
      if (librarySort === "title") return left.title.localeCompare(right.title, "zh-CN");
      if (librarySort === "category") return left.category.localeCompare(right.category, "zh-CN");
      return Date.parse(right.reviewedAt ?? right.createdAt) - Date.parse(left.reviewedAt ?? left.createdAt);
    });
  document.querySelector<HTMLElement>("#library-count")!.textContent = String(filtered.length).padStart(2, "0");
  container.innerHTML = filtered.length
    ? `<div class="card-grid library-grid">${filtered.map((card) => knowledgeCard(card, demoMode)).join("")}</div>`
    : statePanel({
        kind: "empty",
        title: normalized || libraryCategory !== "全部" ? "没有匹配的知识资产" : "知识库还是空的",
        description: normalized || libraryCategory !== "全部"
          ? "调整关键词或分类，已确认资产不会被删除。"
          : "确认第一张有据卡片后，它会出现在这里。",
        action: normalized || libraryCategory !== "全部"
          ? '<button class="button quiet" id="clear-library-filter">清除筛选</button>'
          : `<a class="button primary" href="${href("/collect")}" data-link>添加收藏</a>`
      });
  bindShell();
  document.querySelector("#clear-library-filter")?.addEventListener("click", () => {
    libraryCategory = "全部";
    const category = document.querySelector<HTMLSelectElement>("#library-category");
    const input = document.querySelector<HTMLInputElement>("#library-query");
    if (category) category.value = "全部";
    if (input) input.value = "";
    renderLibraryResults();
  });
}

function bindLibrary() {
  const query = document.querySelector<HTMLInputElement>("#library-query")!;
  const category = document.querySelector<HTMLSelectElement>("#library-category")!;
  const sort = document.querySelector<HTMLSelectElement>("#library-sort")!;
  sort.value = librarySort;
  const update = () => renderLibraryResults(query.value);
  query.addEventListener("input", update);
  category.addEventListener("change", () => { libraryCategory = category.value; update(); });
  sort.addEventListener("change", () => { librarySort = sort.value; update(); });
  renderLibraryResults();
}

function cardDetailView(card: Card, revisions: Revision[]): string {
  const evidenceMap = new Map(card.evidence.map((item) => [item.id, item]));
  return `
    <div class="page detail-page">
      <a class="back-link" href="${href("/library")}" data-link>${icon("back")} 返回知识库</a>
      <header class="asset-header">
        <div>
          <div class="asset-kicker">${statusBadge(card)}<span>${escapeHtml(card.category)}</span></div>
          <h1>${escapeHtml(card.title)}</h1>
          <p>${escapeHtml(card.oneSentenceSummary)}</p>
          <div class="tag-row">${card.tags.map((tag) => `<span>#${escapeHtml(tag)}</span>`).join("")}</div>
        </div>
        <div class="asset-actions">
          <a class="button quiet" href="${escapeHtml(card.source.canonicalUrl)}" target="_blank" rel="noreferrer">原帖 ${icon("external")}</a>
          <a class="button primary" href="${href(`/review?card=${card.id}`)}" data-link>编辑资产</a>
        </div>
      </header>
      <div class="asset-meta-strip">
        <span><small>确认时间</small><strong>${formatDate(card.reviewedAt)}</strong></span>
        <span><small>当前版本</small><strong>Revision ${card.revision}</strong></span>
        <span><small>生成模型</small><strong>${escapeHtml(card.generation.model)}</strong></span>
        <span><small>原文证据</small><strong>${card.evidence.length} 段</strong></span>
      </div>
      <section class="asset-content-grid">
        <div class="asset-knowledge">
          <div class="section-title-row"><div><p class="eyebrow">CORE KNOWLEDGE</p><h2>核心知识点</h2></div><span>${card.knowledgePoints.length} 项</span></div>
          ${card.knowledgePoints.map((point, index) => `
            <article class="asset-point">
              <span>${String(index + 1).padStart(2, "0")}</span>
              <div>
                <h3>${escapeHtml(point.statement)}</h3>
                ${point.evidenceIds.map((id) => evidenceMap.get(id)).filter(Boolean).map((item) => evidenceQuote(item!)).join("")}
              </div>
            </article>
          `).join("")}
        </div>
        <aside class="asset-sidebar">
          <section class="provenance-section ai">
            <div class="provenance-label">${icon("spark")} AI 建议</div>
            ${card.aiSuggestions.map((item) => `<p>${escapeHtml(item)}</p>`).join("") || "<p>无</p>"}
          </section>
          <section class="provenance-section user">
            <div class="provenance-label">我的笔记</div>
            ${card.userNotes.map((item) => `<p>${escapeHtml(item)}</p>`).join("") || "<p>暂未添加个人笔记。</p>"}
          </section>
          <section class="revision-list">
            <p class="eyebrow">REVISION HISTORY</p>
            <h2>修订历史</h2>
            ${revisions.map((revision) => `
              <div><strong>R${revision.revision}</strong><span>${revision.createdBy === "ai" ? "AI 草稿" : "人工确认"}</span><time>${formatDate(revision.createdAt)}</time></div>
            `).join("")}
          </section>
          <button class="delete-link" id="delete-card" type="button">从知识库删除</button>
        </aside>
      </section>
    </div>
  `;
}

function bindCardDetail(card: Card) {
  document.querySelector("#delete-card")?.addEventListener("click", async () => {
    if (!window.confirm("确定删除这张知识资产吗？它将从搜索索引中移除。")) return;
    await api.delete(card);
    cards = await api.listCards();
    navigate(href("/library"));
  });
}

function searchView(query: string, results?: SearchResult[]): string {
  const hasQuery = Boolean(query.trim());
  return `
    <div class="page search-page">
      ${pageHeading({
        eyebrow: "SOURCE-GROUNDED RETRIEVAL",
        title: "描述你现在的问题。",
        description: "不必记得收藏标题。搜索只调用你已经确认的知识资产，并把答案带回原文。"
      })}
      <form id="search-form" class="search-hero">
        ${icon("search")}
        <input id="search-query" name="q" type="search" value="${escapeHtml(query)}" placeholder="例如：AI 产品评测应该如何处理 Bad Case？" aria-label="搜索已确认知识资产" required />
        <button type="submit">搜索知识</button>
      </form>
      <div class="search-trust"><span>${icon("evidence")} 只搜索已确认资产</span><span>不使用外部知识补写答案</span></div>
      <div id="search-output">
        ${!hasQuery ? `
          <section class="search-start">
            <p class="eyebrow">SEARCH EXAMPLES</p>
            <h2>可以从一个模糊印象开始</h2>
            <div>
              <button data-query="AI 产品评测">哪些收藏讨论过 AI 产品评测？</button>
              <button data-query="RAG 失败体验">找一下 RAG 失败体验相关内容</button>
              <button data-query="知识证据">知识点为什么必须绑定原文？</button>
            </div>
          </section>
        ` : results === undefined ? skeletonCards(3) : results.length ? `
          <div class="search-result-heading"><div><p class="eyebrow">GROUNDED RESULTS</p><h2>${results.length} 个有依据的结果</h2></div><span>查询：${escapeHtml(query)}</span></div>
          <div class="search-results">${results.map(resultCard).join("")}</div>
        ` : statePanel({
          kind: "empty",
          title: "没有足够相关的知识资产",
          description: "我们没有使用外部知识生成一个看似完整的答案。可以换一种描述，或先添加新的收藏。",
          action: `<a class="button quiet" href="${href("/collect")}" data-link>添加一条收藏</a>`
        })}
      </div>
    </div>
  `;
}

function bindSearch() {
  const form = document.querySelector<HTMLFormElement>("#search-form");
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = new FormData(form).get("q")?.toString().trim();
    if (query) navigate(href(`/search?q=${encodeURIComponent(query)}`));
  });
  document.querySelectorAll<HTMLButtonElement>("[data-query]").forEach((button) => {
    button.addEventListener("click", () => navigate(href(`/search?q=${encodeURIComponent(button.dataset.query ?? "")}`)));
  });
}

async function render() {
  const route = parseRoute();
  renderShell(route, `<div class="page">${pageHeading({
    eyebrow: "LOADING",
    title: "正在整理你的知识资产…",
    description: "读取卡片、证据和状态。"
  })}${skeletonCards()}</div>`);
  try {
    cards = await api.listCards();
    switch (route.name) {
      case "dashboard":
        renderShell(route, dashboardView());
        bindDashboard();
        break;
      case "collect":
        renderShell(route, collectView());
        bindCollect();
        break;
      case "review": {
        const active = route.cardId ? await api.getCard(route.cardId) : undefined;
        renderShell(route, reviewView(active));
        bindReview(active ?? cards.find((card) => card.status === "draft"));
        break;
      }
      case "library":
        renderShell(route, libraryView());
        bindLibrary();
        break;
      case "card": {
        const card = await api.getCard(route.cardId);
        const revisions = await api.revisions(card);
        renderShell(route, cardDetailView(card, revisions));
        bindCardDetail(card);
        break;
      }
      case "search": {
        const results = route.query.trim() ? await api.search(route.query) : undefined;
        renderShell(route, searchView(route.query, results));
        bindSearch();
        break;
      }
    }
    window.scrollTo({ top: 0 });
    document.querySelector<HTMLElement>("#main-content")?.focus({ preventScroll: true });
  } catch (error) {
    renderShell(route, `<div class="page">${statePanel({
      kind: "error",
      title: "这个页面暂时没有准备好",
      description: error instanceof Error ? error.message : "读取失败，请稍后重试。",
      action: '<button class="button quiet" id="retry-page">重新读取</button>'
    })}</div>`);
    document.querySelector("#retry-page")?.addEventListener("click", () => void render());
  }
}

window.addEventListener("popstate", () => void render());
void render();
