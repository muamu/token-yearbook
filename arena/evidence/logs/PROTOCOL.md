# 生成协议与会话元数据

> 本文件由 `tools/protocol_md.py` 从 `evidence/logs/PROTOCOL.json` 与磁盘实际文件生成，**不含手抄数字**。

## 1. 任务包（磁盘实测）

| 项 | 值 |
|---|---|
| 提示词 `task/PROMPT.md` | 36,369 字节 |
| 原始提示词 `sha256` | `06ee4ac6de67df6ff2e80d45bc482d08fe4395ad3c1286a033af75cbb955cb69` |
| 公开版 `sha256` | `8a4087e6a167681cd1a6d5372b0606084b773abda88bbc9657d1cb08ccdc516e` |
| 两版差异 | **仅第 3 行**：原版写死作者本机绝对工作目录，公开版改为「任务包根目录（即本文件所在目录）」；其余逐字节相同 |
| 三份副本一致性 | `task/PROMPT.md` 与两个一次性产物目录内的 `PROMPT.md` 均为此哈希（8 轮迭代产物早于提示词存在，目录内无该文件） |
| 音频 | BGM 94.854s / 107.67 BPM；音效文件 24 个（`manifest.sfx` 登记 23 个，`odo_lock.mp3` 未登记）；中英旁白各 12 / 12 条 |
| Three.js | r188，本地内置（`task/vendor/three/`） |

## 2. 生成协议元数据（原始日志直读）

| 项 | DeepSeek 一次性 | Model B（匿名）一次性 |
|---|---|---|
| 主模型 `requestModelName` | `DeepSeek-V4.1-Flash`（266 次） + 辅助 `Hy4.1 flash`（16 次） | `step-canvas-internal`（194 次） + 辅助 `Hy4.1 flash`（11 次） |
| API 调用次数 | 282 | 205 |
| 输出 token | 296,373 | 60,302 |
| 推理 token | 119,761 | 16,314 |
| 输入 token 合计 | 43,487,289 | 36,078,365 |
| 最大单次 prompt | 285,875 | 242,978 |
| `finish_reason` 分布 | 278 `tool_calls` / 4 `stop` | 203 `tool_calls` / 2 `stop` |
| 是否被 `length` 截断 | **否** | **否** |
| 会话墙钟跨度（含空档） | 18.1 h | 11.3 h |
| 会话开始 / 结束（UTC） | 2026-12-26T21:58:06.491000+00:00 → 2026-12-27T16:05:37.076000+00:00 | 2026-12-26T21:57:40.733000+00:00 → 2026-12-27T09:16:19.717000+00:00 |
| 会话文件数 | 3 | 2 |

**关键结论**：两份一次性产物都**没有** `finish_reason=length`，即输出没有被 token 预算截断；Model B 的输出 token 只有 DeepSeek 的 20%。所以「密度不足」不是「写不完」，而是「没写那么多」。

## 3. 已知缺口（诚实声明）

| 缺口 | 影响 |
|---|---|
| `temperature` / `top_p` / `max_tokens` | 该 harness 的日志未落盘采样参数，无法确认两次生成是否同参数；只能确认同提示词、同数据、同日期 |
| 模型构建号 / checkpoint | 日志只给到 `requestModelName`（如 `step-canvas-internal`），无法确认具体构建 |
| 纯推理时长 | 墙钟跨度含等待与人工空档，不能当作推理耗时 |
| 8 轮迭代的过程元数据 | 多会话人工迭代，同目录只保留最后一轮 26 次调用，与一次性产物不可比 |
| git 历史 | 两个仓库已 `git init` 并完成一次初始提交；**只有一个 commit**，改动过程无法逐步对账 |

## 4. 复算方式

```bash
# 需要本机存在原始会话日志目录（不随仓库分发）
python3 tools/protocol.py <日志目录> [...]   # 生成 evidence/logs/PROTOCOL.json
python3 tools/protocol_md.py                 # 由 JSON + 磁盘文件生成本文
```

原始 `.jsonl` 不复制进仓库：其中包含工作区绝对路径与个人上下文。上表所有计数均来自日志的 `providerData.rawUsage` 与 `providerData.model_calls[].finish_reason` 字段。
