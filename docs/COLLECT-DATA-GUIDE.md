# COLLECT-DATA-GUIDE · 如何从本机 Agent 工具采集 Token 数据

> 这份指引解决的是「第一公里」问题：**我的各家 AI 工具 Token / 会话记录到底存在本机哪里，怎么安全、准确地整理成 `data/yearbook.json` 与 `data/billing.json`？**
>
> - 本仓**不内置**各家私有解析脚本或数据库解密密钥（不同工具版本 schema 变动快，且容易带出个人路径）。
> - 所有读取操作都应坚持：**只读打开、本地处理、不上传任何原始记录**。
> - 拿到汇总数据后，字段契约与单位规范见 [`docs/TEMPLATE-GUIDE.md`](TEMPLATE-GUIDE.md)。

---

## 1. 常见 AI 工具本地数据位置速查

> 路径均以常见默认目录为例；不同系统或自定义环境变量（如 `XDG_DATA_HOME`、`*_HOME`）下可能略有差异。
> 表格按**存储形态**分组，方便你快速判断解析难度。

### 1.1 JSONL / 压缩日志目录（最容易解析）

| 工具 / Agent | 默认路径（macOS / Linux） | 存储形态与解析要点 |
|---|---|---|
| **Claude Code** | `~/.claude/projects/**/*.jsonl`（及 `~/.claude/history.jsonl`） | 逐行 JSONL；注意按消息 `id` / `uuid` 去重，避免流式多条记录重复统计。 |
| **OpenAI Codex CLI** | `~/.codex/`（`sessions/`、`archived_sessions/`，`rollout-*.jsonl[.zst]`） | 日期分区 JSONL / zstd 压缩；子 Agent 为独立线程文件，通过 `session_meta` 关联父会话。 |
| **DeepSeek Harness (`dsh`)** | `$DSH_HOME/sessions/`（默认 `~/.dsh/sessions/`） | zstd-framed JSONL 进程日志；**按 `message.id` 去重**，常见多版本格式。 |
| **Kimi Code** | `$KIMI_CODE_HOME/sessions/`（默认 `~/.kimi-code/sessions/`） | 一个 session 目录为一个单元（`state.json` + 主/子 `wire.jsonl`）；发生 undo/clear 时需按单元重放。 |
| **Gemini CLI** | `~/.gemini/tmp/**/chats/session-*.json*` | 会话 JSON / JSONL；注意折叠重复事件行。 |
| **Qwen CLI** | `~/.qwen/projects/**/chats/*.jsonl` | 重点看 `ui_telemetry` / `api_response` 事件，区分是否包含内部调用。 |
| **Pi** | `~/.pi/agent/sessions/` | 树形 JSONL；session ID 常按规范化工作目录区分。 |
| **OMP** | `~/.omp/agent/sessions/` | 会话 JSONL 目录。 |
| **DS Bot** | `~/.ds-bot/sessions/` | 会话目录结构。 |
| **WorkBuddy / CodeBuddy CLI** | `~/.workbuddy/projects/**/*.jsonl`、`~/.codebuddy/projects/**/*.jsonl`（含 `subagents/`） | 注意匹配 `rawUsage` 字段，并按 `id.split(':')[0]` 折叠同一次请求的 `reasoning` 与 `message` 双写。 |
| **OpenClaw / AutoClaw** | `~/.openclaw/agents/*/sessions/*.jsonl`、`~/.openclaw-autoclaw/agents/*/sessions/*.jsonl` | 迁移或归档目录可能与活跃目录重叠，务必按事件/消息 ID 去重；注意跳过 `aborted`/`failed` 与 summary 占位行。 |

### 1.2 SQLite / 本地数据库（用只读模式打开：`file:<path>?mode=ro`）

| 工具 / Agent | 默认路径（macOS / Linux） | 存储形态与解析要点 |
|---|---|---|
| **Antigravity / `agy` CLI** | `~/.gemini/antigravity/conversations/*.db`（CLI 为 `~/.gemini/antigravity-cli/`）；另附 `brain/<id>/.system_generated/logs/transcript.jsonl` | 单会话 `.db` + `conversation_summaries.db` 索引；可优先读精简版 `transcript.jsonl` 或只读查 SQLite。 |
| **OpenCode** | `${XDG_DATA_HOME:-~/.local/share}/opencode/opencode.db` | SQLite 单库，只读打开。 |
| **Hermes Agent** | `$HERMES_HOME/state.db`（默认 `~/.hermes/state.db`） | SQLite 会话级汇总表。 |
| **MiniMax / Mavis** | `$MINIMAX_DATA_DIR` / `$MAVIS_DATA_DIR` / `~/.minimax/`（含 `runtime-state.sqlite` 与 `messages.jsonl`） | 留意是否混有后台记忆提取调用，按需标注。 |
| **Kiro CLI** | macOS：`~/Library/Application Support/kiro-cli/data.sqlite3`；Linux：`${XDG_DATA_HOME:-~/.local/share}/kiro-cli/data.sqlite3` | SQLite 单库，只读打开。 |
| **Devin CLI** | macOS/Linux：`${XDG_DATA_HOME:-~/.local/share}/devin/cli/sessions.db`；Win：`%APPDATA%\devin\cli\sessions.db` | SQLite 单库，只读打开。 |
| **ZCode CLI** | `~/.zcode/cli/db.sqlite` | SQLite 单库，只读打开。 |
| **GitHub Copilot** | macOS：`~/Library/Application Support/`；Linux：`${XDG_CONFIG_HOME:-~/.config}/`；Win：`%APPDATA%\`（含 `session-store.db` / `workspace.json`） | 多为 SQLite 或 JSONL 混合，按插件/版本目录定位。 |

### 1.3 桌面 IDE / 特殊格式

| 工具 / Agent | 默认路径与特点 | 注意事项 |
|---|---|---|
| **CodeBuddy IDE** | macOS：`~/Library/Application Support/CodeBuddyExtension/Data/<uid>/CodeBuddyIDE/<uid>/history/` | 可能与 `~/.codebuddy/projects/` 存在相同 `conversation_id`；保留字段更全（带 `reasoning`/逐次模型）的那一侧，跳过另一侧避免双计。 |
| **Trae CN** | macOS：`~/Library/Application Support/Trae CN/ModularData/ai-agent/database.db` | 数据库常为 **SQLCipher 加密**；且主表往往只有总 token 整数而缺少完整 `input/output/cache` 拆分。**缺失拆分必须保持 `null`（界面显示「未覆盖」），不要当 `0` 填。** |
| **多端数据（Mac + Windows）** | 各端分别只读导出后合并 | 若两台设备登录同一账号或同步过会话，按会话/消息指纹标记去重参考值（如 `total_after_dedup`）。 |

> 以上多工具路径参考自开源会话索引架构实践（如 Obelisk 的 provider discovery 设计）及实际桌面统计经验。Windows 下上述 `~/.xxx` 通常对应 `%USERPROFILE%\.xxx`。

---

## 2. 一键采集：直接复制给你的本地 Agent

与其手动维护十几套容易过时的解析脚本，更推荐把下面这段 Prompt 直接交给你的本地 Coding Agent（如 Claude Code、Codex、Antigravity、Trae 等），让它**只读扫描**并生成本仓所需的 JSON：

```text
请帮我只读统计本机 2026 年的 AI 工具 Token 使用数据，并生成本仓库所需的 data/yearbook.json 与 data/billing.json（先阅读 docs/TEMPLATE-GUIDE.md 确认字段契约）。

硬性要求：
1. 严禁修改、删除或上传任何原始日志/数据库；SQLite 一律使用只读模式打开（mode=ro / immutable）。
2. 先列出本机实际存在的 AI 工具数据目录（参考 docs/COLLECT-DATA-GUIDE.md），向我确认要纳入哪些来源、以及统计时区（默认 UTC+8）。
3. 编写一个临时只读统计脚本（Python 3.12+ 优先，零第三方依赖），逐源完成：
   - 去重（按消息 id / uuid / base_id 折叠流式或双写记录）；
   - 跳过 0 用量、aborted/failed、summary 占位行；
   - 跨账本重叠会话（如 IDE history 与 CLI projects）只保留信息更全的一侧；
   - 汇总口径严格核对恒等式：input + output + cache_read == total（若某源无拆分，has_split=false，将 input/output/cache_read 置为 null，绝不当 0）。
4. reasoning / thinking tokens 若已包含在 output 内，单独记录但不要再次加到 total 里。
5. 真实没有使用的月份（例如 0 用量）保留真实 0，不要插值或平滑。
6. 统计完成后输出一份审计摘要：每个来源的日期范围、活跃天数、会话数、调用数、总 Token、去重条数、parse_errors、formula_mismatches（必须为 0）。
7. 如果要提交到公开仓库，提醒我脱敏：隐藏或替换项目名、本机绝对路径、账号 ID，且不要提交任何 .db / 原始日志 / .env。
```

---

## 3. 统计口径与 7 个常见坑

1. **流式双写导致虚高**：很多 Agent 会在同一请求上同时写 `reasoning` 和 `message` 两条记录，或者在会话重置/迁移时保留旧副本。务必按 `message.id` / `uuid` 折叠去重。
2. **时区不统一**：原始日志多为 UTC，若混入本地时间戳，会导致跨天、峰值日和深夜占比全错。统一转为你的目标时区（如 `UTC+8`）后再按天聚合。
3. **推理 Token 重复相加**：多数厂商接口的 `output_tokens` **已经包含** `reasoning_tokens / thinking_tokens`。不要做 `input + output + reasoning + cache_read`。
4. **缺失当成 0 会拉低命中率**：像部分 IDE 台账只记录总 token 或缺失 `cache_read`，必须置 `null`（`has_split: false`），计算缓存命中率时仅对实际回传拆分字段的调用行求分母。
5. **跨端 / 跨账本重叠**：同一台机器的 IDE 扩展与 CLI、或两台设备的云同步会话可能重复落库。合并时打印重叠会话清单，保留字段更全的版本。
6. **真实 `0` 不要插值**：如果某个月完全没用 AI 工具，保持 `0`，不要为了曲线好看去补值。
7. **API 刊例价 ≠ 实际花销**：若用官方 API 单价折算年度价值，请在账单与海报中明确注明「刊例价折算（估算），订阅制计划费用另计」。

---

## 4. 公开分享前的脱敏自检

如果你准备把基于自己数据生成的影片或报告开源，推送前逐项核对：

- [ ] `data/yearbook.json` 中的 `projects[].name` 已替换或脱敏，不含私有仓库名或客户名
- [ ] 所有文档与脚本中不含本机绝对路径（如 `/Users/<yourname>/...`、`C:\Users\<yourname>\...`）
- [ ] 不含任何 API Key、`.env`、数据库解密密钥、原始 `.db` / `.jsonl` 日志文件
- [ ] 若包含 `assets/audio/voice/` 本人旁白音频，确认是否愿意公开你的声音与真实数字（不需要可切回 `generic` 通用轨）
- [ ] 运行 `python3.12 tools/qa_static.py`，确认密钥扫描与数据契约零报错
