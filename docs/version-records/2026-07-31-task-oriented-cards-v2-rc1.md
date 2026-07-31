# 当前版本记录：task-oriented-cards-v2 RC1

## 记录身份

- **内部记录号**：`local-rc-2026-07-31.1`
- **记录时间**：2026-07-31 12:37（Asia/Shanghai）
- **Git 分支**：`codex/integrated-evidence-review`
- **基线提交**：`3a31086`
- **提示词版本**：`task-oriented-cards-v2`
- **知识卡结构版本**：`knowledge-cards-v5`
- **运行方式**：`npm start`
- **本地地址**：`http://127.0.0.1:3000`
- **运行构建启动时间**：2026-07-31 11:47:58（Asia/Shanghai）
- **记录性质**：本地修复候选版本，不是 Git 提交、Tag 或正式发布

## 工作区边界

记录时工作区不是干净状态：

- 已修改跟踪文件：23 个；
- 未跟踪文件：26 个；
- 已暂存文件：0 个；
- 本记录没有执行 `git add`、commit、push 或 PR 操作。

当前工作区同时包含任务型知识卡实现、评审界面、持久化、检索、评估及 T-003 修复。未经单独审计，不应把整个工作区描述为仅包含 T-003。

## 本版本解决的问题

问题编号：`T-003`

旧版本在真实 DeepSeek 调用中连续出现：

```text
knowledge_generation_invalid
Knowledge generation did not return valid grounded knowledge_cards JSON.
```

两个不同小红书来源共留下 8 次相同阶段失败，页面和 OCR 已成功，失败位于知识生成。

受控诊断确认两个具体根因：

1. 模型复制长哈希证据 ID 时产生不存在的 ID；
2. 改用短证据别名后，模型可能返回无效父卡引用。

## 本版本实现

1. 发送给模型的证据编号改为 `E0001`、`E0002` 等短别名。
2. 模型返回后由程序确定性映射回内部真实证据 ID。
3. 不存在的别名继续严格拒绝。
4. 可空字段缺失时安全补为 `null`。
5. 可选数组缺失时安全补为 `[]`。
6. 仅在恰好存在一个合法父卡时修正错误父引用。
7. 缺失或重复的兄弟顺序按模型输出顺序确定性重建。
8. 错误拆分为以下类型：

   - `knowledge_generation_provider_error`
   - `knowledge_generation_response_invalid`
   - `knowledge_generation_json_invalid`
   - `knowledge_generation_schema_invalid`
   - `knowledge_generation_evidence_invalid`
   - `knowledge_generation_structure_invalid`

9. 工作流不再把上述错误统一压缩成 `knowledge_generation_invalid`。

## 明确保留的可信边界

本版本没有放宽以下规则：

- 未知证据别名不能入库；
- 不存在的内部证据 ID 不能入库；
- 问题型原文不能被补写为来源提供的答案；
- Q&A 的问题与答案必须分别绑定来源证据；
- 子卡片必须具有唯一合法父卡；
- 层级不能超过一层；
- Evidence Block 评价必须完整；
- 历史 `legacy` 卡片不被虚假重分类。

## 验证记录

### 自动化验证

| 检查 | 结果 |
|---|---|
| `npm test` | 77/77 通过 |
| `npm run test:ui` | 27/27 通过 |
| `npm run typecheck` | 通过 |
| `npm run lint` | 通过 |
| `npm run build` | 通过 |
| `npm run evaluate:decomposition` | 4/4 精确通过 |
| `npm run evaluate:retrieval` | 全部指标通过 |
| `openspec validate --all --strict --no-interactive` | 5/5 通过 |
| `git diff --check` | 通过 |

### 真实模型验证

复用了此前真实来源已经保存的：

- 80 段正文证据；
- 54 个图片 Evidence Block；
- 已保存 OCR 结果。

没有重新访问小红书，也没有重新执行 OCR。

修复后的 DeepSeek 结果：

```text
ok: true
source_structure: guide
cards: 9
evidence_assessments: 54
card_types: 9 x guide
```

### 端到端回放边界

尝试使用数据库中的脱参规范链接回放时，小红书没有停留在帖子详情页：

```text
failureCode: page_inaccessible
processedImages: 0
totalImages: 0
```

该次回放没有产生 OCR 或知识生成调用，不属于 T-003 复发。完整端到端确认仍需要用户重新粘贴带有效 `xsec_token` 的完整分享内容。

## 关键文件指纹

以下 SHA-256 用于确认当前记录对应的精确文件内容：

| 文件 | SHA-256 |
|---|---|
| `src/domain/knowledge-card-generation.ts` | `FADF79A40CDA2784BB6880D0C57287A3208964958C116AA82B98AE6D66ED1A3A` |
| `src/infrastructure/deepseek-knowledge-generator.ts` | `700616BB0CF5036107DE64CAD3F0A4FD92A267C010E26BE2B5EAFB1D0F07C03C` |
| `src/workflows/ingestion.ts` | `9C8E33CEB0AA30F0D96A79FC4B55D2DBFB4F0D965977FA65A7EFBDEEBD2C549E` |
| `dist/domain/knowledge-card-generation.js` | `AC573D669D72C17F925916B2C020DF23DE98CD28D1D651FFFE16A382976FDC7D` |
| `dist/infrastructure/deepseek-knowledge-generator.js` | `1AF4A5F4A99C69003BA694DD582B32547C9B0281642A86365076282D5E49A37E` |
| `dist/workflows/ingestion.js` | `EFA5AE541FA133406CA53C915EE398E2DE33D94D8DD4670FE7E1CBB50602B0A6` |
| `package-lock.json` | `9F8FBDEB1B49BAC116694A9F778BE7C0E018EF8E055B2480B397195AEAFE176C` |

## 当前未完成项

1. 使用新的完整小红书分享内容完成一次浏览器端闭环。
2. 确认成功进入待确认队列，并检查卡片数量、类型和证据绑定。
3. 失败后的 OCR 结果跨任务复用尚未实现。
4. 当前工作区尚未进行提交范围审计、暂存或 Git 提交。

## 后续手工测试记录格式

从本版本开始，每次真实网页测试按以下格式追加：

```text
测试时间：
版本记录号：local-rc-2026-07-31.1
来源标识：仅记录脱敏 item ID，不记录 xsec_token
首次提交/重试：
页面获取：
图片数量：
OCR 结果：
知识生成结果：
卡片数量与类型：
是否进入待确认：
错误码：
实际现象：
预期现象：
截图或日志位置：
结论：通过 / 失败 / 待确认
```

不得在版本记录中保存 API Key、完整 `xsec_token` 或其他访问凭据。
