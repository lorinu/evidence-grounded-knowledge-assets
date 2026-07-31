# T-003：真实链接无法通过任务型知识卡生成校验

## 1. 问题状态

- **状态**：核心阻断已修复并部署，等待一次浏览器端重新提交确认完整闭环
- **严重程度**：高（知识入库主流程阻断）
- **影响版本**：`task-oriented-cards-v1` / `knowledge-cards-v5`
- **修复版本**：`task-oriented-cards-v2` / `knowledge-cards-v5`
- **发现方式**：真实小红书链接手工测试
- **记录日期**：2026-07-31（Asia/Shanghai）
- **当前建议**：修复前停止重复提交失败链接，避免重复 OCR 和大模型费用

## 1.1 2026-07-31 修复记录

受控诊断复用了链接 A 已保存的 80 段正文证据和 54 个图片 Evidence Block，没有重新访问小红书或执行 OCR。

诊断依次确认了两个真实错误：

1. DeepSeek 卡片引用了不存在的长哈希证据 ID；
2. 改用短证据别名后，DeepSeek 又返回了无效父卡引用。

已实施：

1. 提示词只向模型暴露 `E0001` 形式的短证据别名；
2. 模型返回后由系统确定性映射回真实证据 ID；
3. 未知别名仍严格拒绝，不放宽证据边界；
4. 对缺失的可空字段和可选数组进行安全默认值归一化；
5. 仅当恰好存在一个合法父卡时修正模型写错的父引用；
6. 缺失或重复的兄弟顺序按模型输出顺序确定性重建；
7. 将错误拆分为 provider、response、JSON、schema、evidence 和 structure 六类；
8. 工作流和数据库保留具体失败码与安全错误信息。

修复后的同一真实证据集成功返回：

```text
cards: 9
source_structure: guide
evidence_assessments: 54
card_types: 9 x guide
```

验证结果：

- Vitest：77/77；
- Playwright：27/27；
- typecheck、lint、build：通过；
- decomposition 与 retrieval 黄金评估：通过；
- 严格 OpenSpec 校验：5/5；
- `git diff --check`：通过；
- 修复构建已于 2026-07-31 11:47（Asia/Shanghai）重启到本地 3000 端口。

仍需完成一次浏览器端真实重新提交，确认“页面获取 → OCR → 知识生成 → 草稿持久化 → 待确认队列”完整闭环。失败后的 OCR 结果复用属于后续成本优化，不应被表述为已经完成。

2026-07-31 11:50 曾尝试使用数据库中已经去除查询参数的规范链接做端到端回放。小红书将该链接重定向离开帖子详情页，工作流以 `page_inaccessible` 结束，`processedImages=0`、`totalImages=0`，没有执行 OCR 或知识生成。该结果不属于 T-003 复发；最终闭环必须使用用户重新粘贴的、仍包含有效 `xsec_token` 的完整分享内容。

## 2. 问题摘要

小红书页面访问、轮播图片获取和 OCR 均成功后，DeepSeek 知识生成结果无法通过当前 `knowledge-cards-v5` 结构或语义校验。工作流最终统一记录：

```text
failure_code: knowledge_generation_invalid
failure_message: Knowledge generation did not return valid grounded knowledge_cards JSON.
```

该问题已经在两个不同链接上连续出现，不是单条内容异常，也不同于此前的轮播 DOM 校验失败或开发服务器重启。

当前实现会吞掉具体异常，未记录 JSON 解析错误、Zod 字段错误、层级校验错误、输出截断状态或模型原始响应摘要。因此已经能够确定失败阶段和回归范围，但尚不能从现有持久化数据确定具体违反了哪一条输出规则。

## 3. 用户影响

1. 用户等待约 51–78 秒后只能看到泛化的“暂时无法处理”提示。
2. 更换链接不能规避问题。
3. 点击重试会重新执行图片处理和模型调用，但大概率得到同一结果。
4. 用户无法判断失败发生在页面访问、OCR 还是知识生成阶段。
5. 相同内容可能产生多条失败工作流记录和重复调用费用。
6. 主流程无法进入待确认队列，知识不能入库。

## 4. 已确认的运行证据

### 4.1 链接 A

脱敏标识：`6a64f0f5…`

| 时间（Asia/Shanghai） | 图片处理 | 结果 | 失败码 |
|---|---:|---|---|
| 2026-07-30 13:31 | 5/5 | 成功，进入待确认 | 无 |
| 2026-07-30 15:41 | 5/5 | 失败 | `knowledge_generation_invalid` |
| 2026-07-30 15:43 | 5/5 | 失败 | `knowledge_generation_invalid` |
| 2026-07-31 10:35 | 5/5 | 失败 | `knowledge_generation_invalid` |
| 2026-07-31 10:40 | 5/5 | 失败 | `knowledge_generation_invalid` |

成功记录使用：

```text
promptVersion: integrated-evidence-review-v2
schemaVersion: knowledge-cards-v4
```

该次成功生成了 6 张卡片，来源包含 80 段正文证据和 54 个图片 Evidence Block。这些已确认卡片仍保存在知识库中，没有因后续失败丢失。

后续失败发生在代码升级为以下版本之后：

```text
promptVersion: task-oriented-cards-v1
schemaVersion: knowledge-cards-v5
```

### 4.2 链接 B

脱敏标识：`69627cce…`

| 时间（Asia/Shanghai） | 图片处理 | 耗时 | 结果 |
|---|---:|---:|---|
| 2026-07-31 10:53 | 2/2 | 约 52 秒 | `knowledge_generation_invalid` |
| 2026-07-31 10:54 | 2/2 | 约 56 秒 | `knowledge_generation_invalid` |
| 2026-07-31 10:59 | 2/2 | 约 51 秒 | `knowledge_generation_invalid` |
| 2026-07-31 11:03 | 2/2 | 约 52 秒 | `knowledge_generation_invalid` |

链接 B 的四次失败证明该问题不是由链接 A 的 5 张图片或特定内容单独导致。

### 4.3 当前环境

- 应用端口 `127.0.0.1:3000` 正常监听。
- 本地代理端口 `127.0.0.1:7897` 正常监听。
- 服务当前通过构建产物和 `npm start` 运行，不是 `node --watch` 引起的中途重启。
- 两个真实样本均完成全部图片 OCR。
- 当前工作流失败位置为 `knowledge_generation`，不是页面访问、图片顺序或 OCR。

## 5. 期望结果与实际结果

### 期望结果

1. DeepSeek 返回符合任务型知识卡契约的 JSON。
2. 系统对可安全归一化的缺省值进行确定性补全。
3. 系统严格验证证据 ID、问答来源和父子关系。
4. 有效卡片集合被持久化并进入待确认队列。
5. 无效响应给出可诊断、可审计且不泄露密钥或敏感内容的具体错误。

### 实际结果

1. 页面和 OCR 成功。
2. 模型调用结束。
3. JSON 解析、Zod 校验或后续知识结构校验中的某一步失败。
4. `understand_knowledge` 捕获所有异常并丢弃具体原因。
5. 数据库只保存统一的 `knowledge_generation_invalid`。
6. 前端只能展示泛化错误，用户重试后再次产生完整调用。

## 6. 最小复现步骤

> 修复前不建议继续使用真实付费调用重复复现；现有 8 条失败记录已经足够证明问题。

1. 使用真实 DeepSeek 与 Qwen OCR 配置启动构建产物：

   ```powershell
   npm run build
   npm start
   ```

2. 打开 `http://127.0.0.1:3000/collect`。
3. 提交任一已复现的小红书分享链接。
4. 等待页面和图片处理完成。
5. 观察工作流最终进入 `failed`。
6. 查询 `workflow_runs`，确认：

   ```text
   stage = failed
   processed_images = total_images
   failure_code = knowledge_generation_invalid
   ```

## 7. 回归边界

### 已确认

1. `knowledge-cards-v4` 曾对链接 A 成功生成真实卡片。
2. `knowledge-cards-v5` 部署后，链接 A 连续失败 4 次。
3. 一个不同的链接 B 在 `knowledge-cards-v5` 下连续失败 4 次。
4. 两个链接均完成全部图片 OCR。
5. 因此当前主要回归边界位于真实 DeepSeek 输出与 `knowledge-cards-v5` 解析/校验之间。

### 高概率但尚未被日志证明

模型响应可能出现以下一种或多种情况：

- 必填字段缺失；
- 应为 `null` 的字段被省略；
- `question`、`answer` 或 `answer_status` 组合不符合卡片类型；
- 根卡片或子卡片的 `sibling_order` 不符合约束；
- `temporary_id`、`parent_temporary_id` 或兄弟顺序重复；
- `structured_sections` 引用了不存在的证据 ID；
- 分类证据 ID 不存在；
- Evidence Block 评价不完整；
- 长响应被截断；
- JSON 合法，但未通过二次层级和证据语义验证。

### 当前无法确认

- 具体失败字段；
- DeepSeek `finish_reason`；
- 响应是否截断；
- 响应字符数和 token 使用量；
- DeepSeek 请求 ID；
- 首次解析失败还是二次语义校验失败。

无法确认的原因是当前实现没有持久化这些诊断信息。

## 8. 相关代码路径

1. `src/domain/knowledge-card-generation.ts`
   - `task-oriented-cards-v1` 提示词；
   - `knowledge-cards-v5` Zod 输出结构。
2. `src/infrastructure/deepseek-knowledge-generator.ts`
   - DeepSeek 请求；
   - JSON 解析；
   - Zod 校验；
   - Evidence Block 评价覆盖检查；
   - 证据 ID 检查。
3. `src/domain/knowledge-structure.ts`
   - 卡片类型；
   - 一层父子关系；
   - 问题与答案来源；
   - 兄弟顺序；
   - 结构化章节证据检查。
4. `src/workflows/ingestion.ts`
   - `understand_knowledge` 节点；
   - 当前 `catch` 丢弃具体异常并返回统一错误。
5. `src/infrastructure/database.ts`
   - `workflow_runs` 只保存统一失败码和消息；
   - 当前没有知识生成调用审计表。

## 9. 为什么现有测试没有发现

任务型知识结构实现曾通过：

- 73 项 Vitest；
- 27 项 Playwright UI 测试；
- 类型检查、lint 和构建；
- decomposition 与 retrieval 黄金评估；
- 严格 OpenSpec 校验。

这些验证证明理想的、预先构造的合法数据能够通过系统，但没有证明真实 DeepSeek 一定稳定返回完整的 `knowledge-cards-v5`。

当前测试缺口：

1. DeepSeek 适配器测试使用人工构造的标准响应。
2. 黄金评估主要验证确定性分解与检索逻辑。
3. 没有保存真实模型响应作为脱敏回归样例。
4. 没有覆盖 50 个以上 Evidence Block 的长输入/长输出。
5. 没有覆盖合法 JSON 但字段缺失、`null`/省略差异或输出截断。
6. 没有验证失败时是否保留足够的诊断信息。

## 10. 修复方案

### P0：先恢复可诊断性

知识生成失败时记录以下字段：

- 工作流 ID；
- provider、model、prompt version、schema version；
- 请求 ID；
- HTTP 状态；
- `finish_reason`；
- 输入证据数量；
-响应字符数；
- 输入/输出 token；
- 延迟；
- JSON 解析是否成功；
- Zod issue 路径和错误类型；
- 二次语义校验错误类型；
- 响应内容哈希。

原始模型输出如需保存，只能进入本地受限审计记录，并设置长度上限和敏感信息边界；不得记录 API Key。

前端至少区分：

- 模型接口失败；
- JSON 无法解析；
- 输出结构不完整；
- 证据引用错误；
- 卡片层级错误；
- 响应疑似截断。

### P0：阻止无意义的重复费用

1. 同一链接和相同内容指纹存在确定性结构失败时，提示用户不要重复提交。
2. 重试知识生成时复用已经获取的页面、图片和 OCR 结果。
3. 不得因知识生成 JSON 错误重新执行 OCR。
4. 不自动无限重试。
5. 对可修复的结构错误最多执行一次受控结构修复，并保留原始响应和修复记录。

### P1：拆分解析和语义校验

将失败阶段拆分为：

1. DeepSeek HTTP/响应协议；
2. JSON 解析；
3. 宽容输入归一化；
4. Zod 结构校验；
5. 证据 ID 校验；
6. 卡片类型与父子关系校验；
7. 持久化前集合校验。

只对以下情况进行确定性归一化：

- 可选数组缺失时补 `[]`；
- 明确允许为空的字段缺失时补 `null`；
- `null` 的 `sibling_order` 转为内部未设置状态；
-重复证据 ID 去重但保留顺序。

以下规则不得放宽：

- 不存在的证据 ID；
- 凭空生成答案；
- `question` 与 `qa` 来源混淆；
- 孤立子卡片；
- 超过一层的层级；
- 重复兄弟顺序；
- 未覆盖的必要 Evidence Block 评价。

### P1：降低单次模型输出复杂度

对于大量 Evidence Block，不要求一次响应同时完成全部任务。建议拆为：

1. 来源结构分类；
2. Evidence Block 语义可靠性评价；
3. 卡片分解与层级生成；
4. 确定性证据和层级验证。

需要设置明确的最大输入证据数、最大输出卡片数和输出 token 预算。超出边界时应分批处理或提示“内容过长”，不能让响应静默截断后统一报 JSON 错误。

### P1：补充真实回归测试

至少增加以下脱敏固定样例：

1. 当前链接 A 的长证据目录；
2. 当前链接 B 的短图片集合；
3. 缺失可空字段；
4. `null` 与字段省略差异；
5. 非法证据 ID；
6. 不完整 Evidence Block 评价；
7. 非法父子关系；
8. 重复兄弟顺序；
9. 截断 JSON；
10. 合法 JSON 但语义校验失败。

测试必须断言具体错误类型，不能只断言统一的 `knowledge_generation_invalid`。

## 11. 验收标准

### 功能

- [ ] 链接 A 在新协议下首次生成成功。
- [ ] 链接 B 在新协议下首次生成成功。
- [ ] 生成结果符合内容结构，不退化为“一句一卡”。
- [ ] 问题型内容不生成来源未提供的答案。
- [ ] 所有卡片证据 ID 均可验证。
- [ ] 父子关系和兄弟顺序有效。
- [ ] 成功结果进入待确认队列。

### 失败可观测性

- [ ] JSON、结构、证据和层级错误具有不同错误码。
- [ ] 日志能够定位到具体字段或语义规则。
- [ ] 记录请求 ID、`finish_reason`、响应长度、token、延迟和响应哈希。
- [ ] 不记录 API Key。
- [ ] 前端展示用户可理解且可采取行动的提示。

### 成本和重试

- [ ] 知识生成失败后的重试不会重新执行 OCR。
- [ ] 同一内容不会并发创建重复生成任务。
- [ ] 确定性结构失败不会无限自动重试。
- [ ] 每一次额外模型调用都有审计记录和明确原因。

### 回归

- [ ] 历史 `legacy` 卡片仍可读取和检索。
- [ ] `npm test`、UI 测试、typecheck、lint、build 全部通过。
- [ ] decomposition 与 retrieval 黄金评估继续通过。
- [ ] 至少完成两个已失败真实来源的受控首次成功验证。

## 12. 非目标

本问题不授权以下做法：

- 为了提高成功率而接受不存在的证据 ID；
- 将问题型原文自动补写成来源提供的答案；
- 删除父子关系和任务型卡片能力；
- 恢复逐个 OCR Region 的人工点击门槛；
- 通过无限重试掩盖模型协议不稳定；
- 将页面轮播失败或服务重启混入本问题根因。

## 13. 修复完成前的测试说明

在修复完成并部署前：

1. 不再重复提交两个已复现链接。
2. 新链接如果出现相同失败码，只记录一次，不连续重试。
3. 保留现有失败工作流记录作为回归证据。
4. 不删除此前已经成功并确认的知识卡片。
5. 修复后优先使用已经失败的两个来源进行受控验证。
