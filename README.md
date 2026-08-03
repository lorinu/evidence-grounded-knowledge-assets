# 有据：Evidence-grounded Personal Knowledge Assets

一个面向 AI 产品学习者的个人知识资产 Demo：把小红书收藏内容转换为带原文证据的知识卡片草稿，并在用户确认后进入检索索引。

> 这是作品集与技术验证项目，不是生产级小红书采集服务。仓库不包含真实帖子数据、原图、访问令牌、API 密钥或用户知识库。

![知识资产总览](docs/assets/dashboard-demo.jpg)

## 产品目标

碎片化收藏往往停留在“保存过”，无法重新进入学习和项目工作。本项目重点验证三件事：

- **Evidence-grounded Knowledge Card**：框架、步骤、指南、题集、练习题和原帖问答都必须绑定正文或图片 OCR 证据。
- **Human-in-the-loop**：同源卡片组是一次审核任务，单张卡片仍是最终信任、修订和审计单位；OCR Region 只作诊断溯源。
- **按任务找回**：检索区分解决任务、面试练习和一般查找，直接返回可独立使用的步骤、问题或问答，同时保留父卡与来源上下文。

## Demo 能力

- 接收小红书纯链接或包含编号、标题、表情和分享码的完整分享文案。
- 后端提取唯一的小红书 HTTPS 链接，并执行域名、重定向、帖子身份和 SSRF 校验。
- 提取正文与有序图片，使用 OCR 生成带区域坐标的图片证据。
- 先判断来源属于框架、指南、无答案题集或原帖问答集，再生成最多一层父子关系的类型化卡片。
- 确定性校验每个知识点的证据绑定关系。
- 支持卡片组审核、单卡确认/拒绝、合格卡片批量确认、全文检索、版本记录和显式层级删除。
- 默认使用 fake provider，可在没有云端密钥的情况下演示完整交互和运行测试。

![人工核验证据](docs/assets/review-demo.jpg)

## 技术架构

- Node.js 24、TypeScript、Fastify
- LangGraph 导入与检索工作流
- SQLite、FTS5 与可替换的 embedding provider
- Playwright 浏览器采集和端到端测试
- 可选 Qwen OCR API 与 DeepSeek 结构化生成

导入流程：

```text
分享内容规范化
  -> 安全访问帖子
  -> 正文与有序图片提取
  -> 图片 OCR
  -> 文本去重与排序
  -> 混合证据目录
  -> 知识卡片草稿
  -> 确定性证据校验
  -> 用户确认
```

## 本地运行

要求 Node.js 24 或更高版本。

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

打开 <http://127.0.0.1:3000>。

默认配置使用 fake provider。可以直接访问以下地址预览已填充的演示数据，不会写入数据库：

```text
http://127.0.0.1:3000/?demo=populated
```

主要路由：

- `/collect`：粘贴完整分享内容或纯链接
- `/review`：待确认卡片与证据核验
- `/library`：已确认知识资产
- `/search?q=...`：关键词或自然语言检索

![知识检索](docs/assets/search-demo.jpg)

## 可选真实 Provider

复制 `.env.example` 后自行配置：

```dotenv
LLM_PROVIDER=deepseek
LLM_MODEL=your-supported-model
DEEPSEEK_API_KEY=

OCR_PROVIDER=qwen
OCR_MODEL=qwen-vl-ocr-2025-11-20
DASHSCOPE_API_KEY=

BROWSER_ACQUISITION_PROXY_URL=http://127.0.0.1:7897
```

真实采集取决于用户授权、网络环境、源站页面结构和访问策略。不要提交 `.env`，也不要把包含访问参数的分享链接写进 issue、测试 fixture 或日志。

## 验证

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run evaluate
npm run evaluate:ocr
npm run evaluate:text-only-live
npm run test:ui
```

The independent text-only workflow is available at `/text-cards`. It extracts DOM title/body text,
classifies the primary purpose, and routes to one frozen card template. It never falls back to OCR.
The opt-in live audit reads ephemeral inputs from `TEXT_ONLY_SOURCE_INPUTS_JSON` and prints only
query-free source identities and aggregate outcomes; it does not write source HTML, images, or cards.
It defaults to acquisition-only verification. Set `TEXT_ONLY_LIVE_ACQUISITION_ONLY=false` only when
an explicit live classifier/generator compatibility check is also intended.

### Optional local text-only browser session

Anonymous Playwright access may receive Xiaohongshu `300012`/`300031`, login-only or verification
pages even when the same link is visible in an already logged-in interactive browser. No general
public note-body reading API was found in the reviewed official documentation, and the public
`robots.txt` disallows generic automated crawling. This project therefore supports only
user-initiated, one-link-at-a-time personal extraction. It does not solve CAPTCHA, retry through a
challenge, spoof browser fingerprints or perform bulk crawling.

To opt into a dedicated local Playwright session, configure:

```dotenv
TEXT_ONLY_BROWSER_CHANNEL=msedge
TEXT_ONLY_BROWSER_PROFILE_DIR=./data/text-only-edge-profile
TEXT_ONLY_BROWSER_HEADLESS=false
```

`TEXT_ONLY_BROWSER_CHANNEL` accepts `chromium` (default) or `msedge`. The `msedge` option launches
the locally installed Microsoft Edge executable through Playwright. Keep the profile under ignored
`data/`; it contains sensitive local session cookies. Use a new dedicated directory for each browser
channel and never point the setting at your normal Chrome or Edge profile. Initialize it explicitly:

```powershell
npm run text-only:session-init
```

Complete ordinary login or verification yourself in the visible browser, return to the terminal and
press Enter, then start or restart `npm run dev`. The application does not request or store the
password and does not copy cookies into SQLite. A session can improve compatibility but cannot
guarantee access; any remaining challenge stops before classification, generation and OCR.

See `docs/text-only-source-access-investigation.md` for the observed access boundary,
`docs/text-only-workflow-verification.md` for test evidence, and
`docs/text-only-release-candidate.md` for the GitHub release boundary.

## 数据与隐私边界

- `.env`、数据库、原图、日志、测试输出和依赖目录均被 Git 忽略。
- 原始分享文案及访问参数只用于当前采集流程；持久化 URL 会移除 query 和 fragment。
- API 不返回本地图片存储路径。
- Qwen OCR 未提供文档化置信度时，`confidence` 保持 `null`，不得伪造数值。
- 只有 confirmed 卡片进入搜索索引。

## 当前不支持

- 视频、音频和通用视觉理解
- 自动同步小红书收藏夹
- 每日推荐和间隔复习
- Task-aware Retrieval
- 多用户协作与生产级权限体系

## 仓库说明

这是经过脱敏的 Demo 候选仓库。真实端到端验证结论与 fake/fixture 测试严格区分。详见 [PUBLIC_DEMO.md](PUBLIC_DEMO.md) 与 [SECURITY.md](SECURITY.md)。

本仓库当前未附开源许可证；公开可见不等于授予复制、修改或再分发许可。
