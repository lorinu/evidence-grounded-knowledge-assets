## Context

上一版本已经实现了 `OCR Region -> Evidence Block -> Knowledge Candidate`，但确认逻辑和审核界面仍要求用户逐条设置 OCR Region 的 `humanVerified` 状态。这使技术溯源粒度泄漏成了产品审核粒度：一张知识卡引用十几个 OCR Region 时，用户仍需点击十几次，无法把注意力集中在“知识点是否正确、整合后的文字是否完整”上。

本变更重新划分三个边界：

```text
OCR Region（机器溯源）
  -> Evidence Block（整合文字段落 + 语义可靠性）
  -> Knowledge Card（知识点 + evidence_ids）
  -> Card Review（确认 / 编辑 / 删除）
```

OCR 提供方置信度回答“识别器对字符/区域有多确定”，LLM 语义可靠性回答“这段文字结合正文和上下文是否连贯、完整、适合支撑知识提炼”。两者来源、含义和展示必须分离。

## Goals / Non-Goals

**Goals:**

- 让人工审核只面对知识点和它引用的整合文字段落，而不是 OCR Region 清单。
- 保留从知识点到 Evidence Block、OCR Region 和来源图片的完整可追溯链。
- 让 LLM 基于帖子正文、段落上下文和 Evidence Block 输出固定结构的知识候选及语义可靠性。
- 在不覆盖原始 OCR 数据的前提下，允许用户在卡片层面修订知识点或整合段落。
- 无论一个卡片引用多少 OCR Region，都只需要一次卡片级确认。

**Non-Goals:**

- 更换、训练或调优 OCR 模型。
- 用 LLM 语义可靠性替代或伪造 OCR 提供方置信度。
- 让纯文本 LLM 判断原图字符是否被精确识别。
- 删除 OCR Region、坐标、图片哈希或历史人工核验记录。
- 自动确认或自动入库知识卡片。
- 依赖用户长期手工合并模型生成的碎片卡片。

## Decisions

### 1. OCR Region 是不可变溯源对象，不是审核任务

OCR Region 继续保存原文、坐标、图片身份、提供方置信度及模型信息。历史 `human_verified` 数据继续可审计，但新生成卡片的确认服务不得要求所有关联 Region 均为 `human_verified=true`，审核 API 和默认界面也不得为每个 Region 创建待办或确认按钮。

这样可以保留定位识别问题所需的底层证据，同时避免底层技术切片决定用户工作量。备选方案是保留批量“全选确认 OCR”，但它仍把错误的审核对象暴露给用户，因此不采用。

### 2. Evidence Block 是人工可读的证据单位

Evidence Block 继续由确定性规则按图片顺序、纵坐标、距离、字号代理和标点合并，保存稳定 `evidence_id`、原始 `text`、来源图片和 contributing region IDs。

审核修订不覆盖 `text`，而是写入独立的 `reviewed_text`、修订人和修订时间。知识卡确认时使用可见的有效段落版本：

```text
effective_text = reviewed_text ?? text
```

原始 Region 和原始 Block 始终可回溯。相比直接修改 OCR 文本，这种方式能区分机器提取事实和用户审核决定。

### 3. 语义可靠性使用可解释的离散等级

LLM 接收帖子正文、按序 Evidence Blocks 及相邻上下文，针对每个 Block 返回：

```json
{
  "evidence_id": "string",
  "semantic_reliability": "high | medium | low | unknown",
  "reliability_reason": "string"
}
```

系统记录评估模型、提示词版本和时间。该值不使用百分比，避免把未经人工标签校准的模型自评误解为统计置信度；也不得写入 OCR provider confidence 字段。

`low` 或 `unknown` 会在相关卡片的整合段落旁显示警告，但不会生成逐 Region 审核任务。用户可查看来源图片、编辑整个段落或在一次卡片确认中明确接受当前证据。图片哈希、证据 ID 或引用解析失败属于证据完整性错误，仍会阻止确认。

### 4. 知识聚合和可靠性通过固定 JSON 契约返回

模型输出包含 Evidence Block 可靠性和内容决定数量的知识卡片：

```json
{
  "evidence_assessments": [
    {
      "evidence_id": "ev-1",
      "semantic_reliability": "high",
      "reliability_reason": "与正文及相邻段落一致"
    }
  ],
  "knowledge_cards": [
    {
      "title": "string",
      "viewpoint": "string",
      "evidence_ids": ["ev-1"],
      "category": "string",
      "tags": ["string"],
      "applicable_scenarios": ["string"]
    }
  ]
}
```

提示词要求识别主题、合并支持同一观点的段落、把依赖上下文的句子并入完整观点，并禁止把例子与其结论拆成独立知识。服务端校验 JSON schema、引用 ID、空观点、重复卡片和无证据卡片；模型不得创建或改写 Evidence Block。

### 5. 卡片级审核是唯一的人工确认边界

每个审核单元展示：

- 提炼后的知识点；
- 引用的一个或多个整合文字段落；
- 段落的语义可靠性及理由；
- 可展开的来源图片；
- 确认、编辑、删除。

编辑知识点后重新验证其 Evidence Block 绑定；编辑段落时新增审核修订并保留原值。确认操作同时记录用户已审核当前知识点与全部可见整合段落，不再需要额外的 OCR Region 确认动作。删除只删除候选卡片，不删除共享来源、Evidence Block 或 OCR Region。

### 6. 保持两类失败边界

- 语义可靠性低：属于可由用户在卡片/段落层面判断的内容质量问题，显示警告并允许整体验证或修订。
- 证据完整性失败：例如 `evidence_id` 不存在、来源图片哈希不匹配或段落无法解析，阻止确认并显示明确错误。

这一划分避免用大量点击处理不确定性，同时不放松确定性的证据完整性约束。

## Risks / Trade-offs

- **[LLM 语义自评不等于真实准确率]** → 使用离散等级、展示理由和来源，并明确标注为“语义可靠性”而非 OCR 置信度。
- **[整合段落合并错误]** → 保留 contributing regions 和来源图片，允许段落级修订，不覆盖原始证据。
- **[一次确认可能弱化细粒度检查]** → 在同一卡片上下文展示所有引用段落和可靠性警告；证据完整性异常仍硬性阻断。
- **[历史草稿依赖 `humanVerified`]** → 迁移只改变新确认规则和界面；保留历史字段与记录，既有草稿按新卡片级规则重新解析其 Evidence Block。
- **[用户修订段落后改变证据含义]** → 保存原文和修订文双版本，记录审核人/时间，并重新验证相关知识点后才允许确认。
- **[模型再次逐句生成卡片]** → 同时使用提示词约束、固定 JSON、重复检测和代表性回归样例，而非依赖人工后续合并。

## Migration Plan

1. 扩展 Evidence Block 和模型调用记录，保存语义可靠性及段落审核修订；原有字段保持兼容。
2. 更新聚合提示词、JSON schema 和响应校验，先在测试夹具上验证。
3. 更新确认服务，移除关联 OCR Region 必须 `humanVerified` 的门槛，保留证据完整性和知识点绑定校验。
4. 更新审核 API/view model 和界面，移除逐 Region 控件，展示卡片、整合段落、可靠性和来源图片。
5. 对新旧待审草稿运行回归测试；不批量改写原始 OCR 数据。
6. 若需回滚，恢复旧确认策略和界面路由；新增可靠性与修订数据可保留且不影响旧读取路径。

## Open Questions

- 语义可靠性的初始提示词和 `high/medium/low/unknown` 判定示例需要通过真实帖子 Bad Case 校准，但在获得人工标签前不得宣称为准确率。
- 是否需要为高级诊断提供只读的 OCR Region 展开面板，可在后续依据排障需求决定；它不得重新成为确认门槛。
