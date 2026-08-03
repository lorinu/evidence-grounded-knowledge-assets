import type { KnowledgeApi } from "./api.js";
import { escapeHtml, icon, pageHeading, statePanel } from "./components.js";
import type { TextOnlyCard, TextOnlyRun } from "./model.js";

const stageLabels: Record<TextOnlyRun["stage"], string> = {
  queued: "解析分享链接",
  extracting: "提取标题与正文纯文本",
  classifying: "判断内容主要类型",
  generating: "调用对应冻结模板",
  completed: "生成完成",
  unsupported: "当前内容不支持",
  failed: "处理失败"
};

function quote(value: string): string {
  return `<blockquote class="text-source-quote"><small>对应原文</small><p>${escapeHtml(value)}</p></blockquote>`;
}

function renderCard(card: TextOnlyCard): string {
  if (card.cardType === "interview_question_set") return `
    <article class="text-generated-card">
      <span class="type-badge">岗位面试问题集</span><h3>${escapeHtml(card.title)}</h3>
      <dl class="text-card-meta"><div><dt>公司</dt><dd>${escapeHtml(card.company ?? "原文未说明")}</dd></div><div><dt>岗位</dt><dd>${escapeHtml(card.role ?? "原文未说明")}</dd></div></dl>
      <ol class="text-card-list">${card.questions.map((item) => `<li class="interview-question"><p><strong>问题：</strong>${escapeHtml(item.normalizedQuestion)}</p><p class="assessment-focus"><strong>考察方向：</strong>${escapeHtml(item.assessmentFocus)}</p></li>`).join("")}</ol>
    </article>`;
  if (card.cardType === "knowledge_framework") return `
    <article class="text-generated-card framework-card"><span class="type-badge">知识框架总卡</span><h3>${escapeHtml(card.title)}</h3><p>${escapeHtml(card.coreSummary)}</p>
      <ul class="text-card-list">${card.knowledgeStructure.map((item) => `<li><strong>${escapeHtml(item.title)}</strong>${quote(item.sourceQuote)}</li>`).join("")}</ul>${quote(card.sourceQuote)}
    </article>`;
  if (card.cardType === "knowledge_point") return `
    <article class="text-generated-card"><span class="type-badge">知识点分卡</span><h3>${escapeHtml(card.title)}</h3><p>${escapeHtml(card.coreContent)}</p><small>所属总卡：${escapeHtml(card.parentId)}</small>${quote(card.sourceQuote)}</article>`;
  if (card.cardType === "single_knowledge") return `
    <article class="text-generated-card"><span class="type-badge">单一知识卡</span><h3>${escapeHtml(card.title)}</h3><p>${escapeHtml(card.coreContent)}</p>${quote(card.sourceQuote)}</article>`;
  return `
    <article class="text-generated-card"><span class="type-badge">经验学习</span><h3>${escapeHtml(card.title)}</h3>
      <dl class="text-card-meta"><div><dt>作者背景</dt><dd>${escapeHtml(card.authorBackground ?? "原文未说明")}</dd></div><div><dt>经验场景</dt><dd>${escapeHtml(card.experienceContext)}</dd></div><div><dt>内容属性</dt><dd>${card.contentAttribute === "personal_experience" ? "个人经验" : "作者观点"}</dd></div></dl>
      <ol class="text-card-list">${card.conclusions.map((item) => `<li><strong>${escapeHtml(item.conclusion)}</strong>${quote(item.sourceQuote)}</li>`).join("")}</ol><p><strong>适用场景：</strong>${escapeHtml(card.applicableScenario)}</p>
    </article>`;
}

export function textOnlyView(): string {
  return `<div class="page narrow-page text-only-page">
    ${pageHeading({
      eyebrow: "TEXT-ONLY WORKFLOW",
      title: "从正文生成知识卡片",
      description: "这是一条独立的纯文本流程：只提取页面标题与正文，先分类，再按对应冻结模板生成。不会读取图片，也不会回退 OCR。"
    })}
    <section class="collect-card">
      <div class="collect-index">TXT</div>
      <form id="text-only-form">
        <label for="text-only-url">小红书分享内容或链接</label>
        <div class="url-field"><span>链接</span><textarea id="text-only-url" maxlength="10000" rows="4" required placeholder="粘贴完整分享文本或 HTTPS 链接"></textarea></div>
        <p class="field-hint">只保存去掉查询参数后的安全来源地址。正文不足时明确返回 unsupported，不调用图片识别。</p>
        <button class="button primary full" type="submit">${icon("spark")} 生成纯文本知识卡片</button>
      </form>
    </section>
    <section id="text-only-result" class="text-only-result" aria-live="polite"></section>
  </div>`;
}

export function renderTextOnlyRun(run: TextOnlyRun): string {
  const progress = `<section class="processing-steps text-stage" role="status"><strong>当前阶段：${escapeHtml(stageLabels[run.stage])}</strong>${["解析分享链接", "提取标题与正文纯文本", "分类并保存结果", "按分类生成卡片"].map((label) => `<span>${escapeHtml(label)}</span>`).join("")}</section>`;
  const extraction = run.extraction ? `<section class="text-debug-panel"><p class="eyebrow">CLEANED SOURCE SNAPSHOT</p><h2>${escapeHtml(run.extraction.title || "原文未提供可靠标题")}</h2><p class="text-source-body">${escapeHtml(run.extraction.body)}</p><dl class="text-card-meta"><div><dt>正文字符</dt><dd>${run.extraction.diagnostics.cleanedBodyChars}</dd></div><div><dt>阻断图片/媒体请求</dt><dd>${run.extraction.diagnostics.blockedImageMediaRequests}</dd></div></dl></section>` : "";
  const classification = run.classification ? `<section class="text-classification"><p class="eyebrow">CLASSIFICATION COMMITTED</p><div><strong>${escapeHtml(run.classification.type)}</strong><span>${Math.round(run.classification.confidence * 100)}%</span></div><p>${escapeHtml(run.classification.reason)}</p><small>决策来源：${escapeHtml(run.classification.source)}</small></section>` : "";
  if (run.status === "unsupported") return `${progress}${extraction}${classification}${statePanel({ kind: "empty", title: "当前内容不支持生成", description: run.failureReason ?? "当前版本只支持能够直接提取正文文本的帖子，不支持图片文字识别" })}`;
  if (run.status === "failed") return `${progress}${extraction}${classification}${statePanel({ kind: "error", title: "纯文本卡片生成失败", description: run.failureReason ?? "处理失败，请稍后重试。" })}`;
  const result = run.result ? `<section class="text-generated-result"><header><div><p class="eyebrow">GENERATED RESULT</p><h2>生成结果（尚未审核、确认或入库）</h2></div><span>${escapeHtml(run.result.templateType)} · ${escapeHtml(run.result.templateVersion)}</span></header><div class="text-card-grid">${run.result.cards.map(renderCard).join("")}</div></section>` : "";
  return `${progress}${extraction}${classification}${result}`;
}

export function bindTextOnly(api: KnowledgeApi): void {
  const form = document.querySelector<HTMLFormElement>("#text-only-form");
  const output = document.querySelector<HTMLElement>("#text-only-result");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!output) return;
    const button = form.querySelector<HTMLButtonElement>("button[type='submit']")!;
    const input = form.querySelector<HTMLTextAreaElement>("#text-only-url")!;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    output.innerHTML = statePanel({ kind: "loading", title: "正在解析分享链接", description: "随后只会读取标题和正文纯文本。" });
    try {
      await api.createTextCard(input.value, (run) => { output.innerHTML = renderTextOnlyRun(run); });
    } catch (error) {
      output.innerHTML = statePanel({ kind: "error", title: "请求失败", description: error instanceof Error ? error.message : "处理失败，请稍后重试。" });
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  });
}
