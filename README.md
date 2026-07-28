# 有据：Evidence-grounded Personal Knowledge Assets

一个面向 AI 产品学习者的个人知识资产 Demo：把小红书收藏内容转换为带原文证据的知识卡片草稿，并在用户确认后进入检索索引。

> 这是作品集与技术验证项目，不是生产级小红书采集服务。仓库不包含真实帖子数据、原图、访问令牌、API 密钥或用户知识库。

![知识资产总览](docs/assets/dashboard-demo.jpg)

## 产品目标

碎片化收藏往往停留在“保存过”，无法重新进入学习和项目工作。本项目重点验证三件事：

- **Evidence-grounded Knowledge Card**：每个核心知识点必须绑定正文片段或图片 OCR 区域。
- **Human-in-the-loop**：AI 输出始终是草稿；用户确认标题、知识点和证据关系后，卡片才成为正式知识资产。
- **可找回**：已确认卡片进入关键词与自然语言检索，并展示匹配原因、知识点、证据和来源。

## Demo 能力

- 接收小红书纯链接或包含编号、标题、表情和分享码的完整分享文案。
- 后端提取唯一的小红书 HTTPS 链接，并执行域名、重定向、帖子身份和 SSRF 校验。
- 提取正文与有序图片，使用 OCR 生成带区域坐标的图片证据。
- 使用结构化文本证据生成知识卡片草稿。
- 确定性校验每个知识点的证据绑定关系。
- 支持逐条 OCR 核验、卡片确认、全文检索、版本记录和软删除。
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
npm run test:ui
```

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
