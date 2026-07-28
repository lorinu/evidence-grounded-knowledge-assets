# UI Experience Blueprint

This document is the implementation reference for the route-oriented product experience. It complements the OpenSpec requirements; it does not replace them.

## Experience principles

1. Evidence is visually primary: every grounded point keeps its quote and source locator close.
2. AI output is visibly provisional until the user confirms it.
3. Collection is mobile-first and low-friction; knowledge management never blocks submission.
4. One route serves one user intent. Collection, review, library browsing and retrieval are not stacked into one long page.
5. Empty and failure states always provide a truthful next action.

## Route map

```text
App shell
├── /                 Dashboard
├── /collect          Collect a Xiaohongshu link
├── /review           Pending review queue
├── /review?card=:id  Evidence review workbench
├── /library          Confirmed knowledge library
├── /cards/:id        Knowledge asset detail
└── /search?q=...     Source-grounded search
```

## Low-fidelity wireframes

### Dashboard

```text
┌──────────────┬─────────────────────────────────────────────┐
│ 有据         │  早上好                                     │
│ Dashboard ●  │  把收藏变成未来可以调用的知识。             │
│ 添加收藏     │                                             │
│ 待确认  03   │  ┌────────┐ ┌────────┐ ┌────────┐          │
│ 知识库       │  │知识资产│ │待确认  │ │本周新增│          │
│ 搜索         │  │  24    │ │  03    │ │  07    │          │
│              │  └────────┘ └────────┘ └────────┘          │
│              │                                             │
│              │  下一步                                     │
│              │  ┌──────────────────────────────────────┐   │
│              │  │ 待确认卡片 · 原文证据已准备  [开始] │   │
│              │  └──────────────────────────────────────┘   │
└──────────────┴─────────────────────────────────────────────┘
```

### Collect

```text
┌──────────────────────────────────────┐
│  添加一条收藏                         │
│  先保存，再让知识进入可调用状态。     │
│                                      │
│  小红书分享链接                       │
│  ┌────────────────────────────────┐  │
│  │ https://xhslink.com/...        │  │
│  └────────────────────────────────┘  │
│  [  提取文字并生成知识卡片  ]         │
│                                      │
│  TEXT ONLY                            │
│  当前读取页面可提取文字，不读取图片。 │
└──────────────────────────────────────┘
```

### Review queue and workbench

```text
┌──────────────┬──────────────────────────┬───────────────────┐
│ 待确认 03    │ 知识点草稿               │ 原文证据          │
│              │                          │                   │
│ ● Card A     │ 标题 [可编辑]            │ block-0001        │
│   Card B     │                          │ “原文引用……”     │
│   Card C     │ 01 知识点 [可编辑]       │                   │
│              │ 证据 #0001               │ block-0002        │
│              │                          │ “原文引用……”     │
│              │ AI 建议（明确标记）      │                   │
│              │                          │                   │
│              │ [识别有误] [确认入库]    │                   │
└──────────────┴──────────────────────────┴───────────────────┘
```

At 375px the queue becomes a prior screen, each point is followed by its evidence, and the confirm region stays reachable without covering the final quote.

### Library

```text
┌────────────────────────────────────────────────────────────┐
│ 知识库                         [搜索] [分类] [最近确认 ▼]   │
│ 24 项已确认知识资产                                       │
│                                                            │
│ ┌──────────────────────┐ ┌──────────────────────┐          │
│ │ AI 产品评测方法       │ │ RAG Bad Case 复盘     │          │
│ │ 一句话摘要……          │ │ 一句话摘要……          │          │
│ │ #评测 #BadCase        │ │ #RAG #复盘            │          │
│ │ ✓ 原文证据已确认      │ │ ✓ 原文证据已确认      │          │
│ └──────────────────────┘ └──────────────────────┘          │
└────────────────────────────────────────────────────────────┘
```

### Card detail

```text
┌────────────────────────────────────────────────────────────┐
│ ← 知识库                                  [编辑] [原帖 ↗] │
│ AI 产品评测方法                                           │
│ ✓ 已确认 · Revision 2 · 2026-07-28                        │
│                                                            │
│ 核心知识点                  │ 证据与来源                   │
│ 01 观点……                   │ block-0001 “原文……”        │
│ 02 观点……                   │ block-0003 “原文……”        │
│                                                            │
│ AI 建议（橙色） · 用户笔记（紫色） · 修订历史             │
└────────────────────────────────────────────────────────────┘
```

### Search

```text
┌────────────────────────────────────────────────────────────┐
│ 搜索我的知识资产                                           │
│ ┌──────────────────────────────────────────────────────┐   │
│ │ AI 产品评测 Bad Case                              ⌕  │   │
│ └──────────────────────────────────────────────────────┘   │
│                                                            │
│ 3 个有依据的结果                                           │
│ ┌──────────────────────────────────────────────────────┐   │
│ │ 01 · AI 产品评测方法                                │   │
│ │ 语义 + 关键词匹配 · 摘要……                          │   │
│ │ 核心知识点……                          [展开证据]     │   │
│ └──────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────┘
```

## Acceptance matrix

| Route | Loading | Empty | Error | Populated |
|---|---|---|---|---|
| Dashboard | metric skeletons and disabled next action | explain first collection and link to Collect | scoped retry without hiding navigation | counts, recent cards and next pending review |
| Collect | disabled submit with explicit extraction/generation steps | clean focused form | preserve URL, show cause and retry | success receipt linking to the draft |
| Review | queue skeletons and workbench placeholders | explain that no draft needs review | preserve edits when safe and retry | queue, progress, point/evidence associations and confirm action |
| Library | card skeleton grid | explain how confirmed assets arrive | retry while filters remain visible | at least ten varied cards with filter and sort |
| Card Detail | title and evidence skeletons | not applicable; missing id becomes not-found | return-to-library and retry | confirmed content, evidence, provenance and revisions |
| Search | query preserved with result skeletons | before query: examples; after query: truthful no-result state | query preserved with retry | ranked cards with reasons and expandable evidence |

## Viewport acceptance

| Width | Navigation | Review | Library/Search |
|---|---|---|---|
| 375px | fixed bottom navigation; no horizontal overflow | stacked point then evidence; safe-area-aware confirmation region | one-column cards; wrapped evidence and preserved query |
| 768px | compact side rail or top navigation | wide single column or balanced split where evidence remains readable | two-column cards when content permits |
| 1440px | persistent 248px side navigation | review queue plus coordinated point/evidence panes | dense responsive grid and stable detail hierarchy |

## Visual acceptance evidence

- Deterministic fixtures: minimum ten varied cards.
- Required screenshots: six core routes × three viewports, plus error and empty variants.
- Automated checks: no horizontal overflow, visible focus, labelled controls, route deep links, query persistence and reachable primary actions.
- Manual review: hierarchy, evidence association, clipping, spacing rhythm, provenance distinction and truthful empty/error language.
