# TEMPLATE-GUIDE · 把这部影片换成你自己的数据

> 影片不包含任何写死的数字：所有展示值都在运行时从 `data/*.json` 计算（模型家族、项目展示名、账单、海报同样数据驱动）。
> 因此「换数据」= 换三份 JSON + 换旁白音频，**不需要改 `src/` 任何一行**（除非字段结构变了）。
>
> 还不清楚本机各家 AI 工具的 Token / 会话记录存在哪里？先看 [`docs/COLLECT-DATA-GUIDE.md`](COLLECT-DATA-GUIDE.md)（含 20+ 工具路径速查与可直接复制给 Agent 的采集 Prompt）。
>
> 仓内 `data/yearbook.json` / `data/billing.json` 是**编造的脱敏示例**，由 `tools/data-pipeline/make_example_data.py` 固定种子生成；
> 动手前先读一遍生成器，它就是最完整的字段示例。

---

## 1. 三份输入文件

### 1.1 `data/yearbook.json`

| 字段 | 类型 | 用途 |
|---|---|---|
| `summary.year` | int | 年份 |
| `summary.first_day` / `last_day` | `YYYY-MM-DD` | 统计区间（非完整 365 天，页头与海报必须注明） |
| `summary.active_days` | int | 活跃天（序幕三连撞击第 1 击） |
| `summary.total` | int | 年度总 Token（主数字，纪念碑与海报） |
| `summary.total_after_dedup` | int | 去重参考值（不上主视觉；字段名沿用历史命名） |
| `summary.calls` | int | 调用次数 |
| `summary.total_sessions` | int | 会话数（三连撞击第 2 击） |
| `summary.source_count` | int | 数据来源数（「N Agent 工具」） |
| `summary.detail_total` / `detail_source_count` | int | 有 Token 拆分来源的明细合计（不上主视觉） |
| `summary.cache_hit_rate` | float | 缓存命中率（**本片不展示**） |
| `months[]` | 12 项 | `month` / `label` / `total_all` / `total` / `calls` … |
| `activeDays[]` | N 项 | `day` / `total` / `calls` / `mac_total` / `win_total` |
| `calendar[]` | N 项 | `day` / `month` / `isActive` / `total`（星图与日历） |
| `hours[]` | 24 项 | `hour` / `total` / `calls` / `share_pct`（钟表 60 颗宝石映射） |
| `sources[]` | N 项 | `id` / `name` / `short` / `platform` / `color` / `total` / `calls` / `sessions` / `has_split`；`has_split:false` 时 `input/output/cache_read` 置 `null`（显示「未覆盖」） |
| `models[]` | N 项 | `model` / `vendor` / `family`（模型家族，黑洞章按它分组；缺省回退 `vendor`） / `total` / `calls` / `share_pct` / `cache_hit_rate` |
| `platforms.mac` / `.win` | object | `share_pct` 等（账单海报「Mac 70.9% / Win 29.1%」） |
| `projects[]` | N 项 | `name` / `zh` / `en`（可选展示名，缺省用 `name`） / `total` / `calls` / `sessions` / `origin`（星系三门取 Top3） |
| `skills[]` | N 项 | `name` / `total` / `calls` / `topModel` |
| `facts.streakDays` | int | 最长连续天数（海洋章核心数字） |
| `facts.peakDay` / `peakDayTotal` / `peakDayCalls` | str/int | 峰值日（海洋章唯一巨峰） |
| `facts.nightSharePct` / `peakHour` | float/int | 夜间占比与峰值小时（钟表章） |
| `facts.julyTotalAll` | int | 7 月总量（真实 0 时不要插值） |

### 1.2 `data/billing.json`

| 字段 | 用途 |
|---|---|
| `usdCny` | 汇率（币种切换按此换算） |
| `apiValue.totalCny` / `totalUsd` | 「API 官方标价折算」总额（AGI 章金额与账单海报） |
| `apiValue.detailCny` / `unsplitEstCny` / `freeNominalCny` | 明细 / 未拆分来源估算 / 免费额度名义价值（只进 `docs`，不上主视觉） |
| `recordedCost` / `subscriptionNote` / `estimateNote` | 订阅费用与轻注文案 |
| `byVendor` / `byModel` | 账单海报明细条 |

### 1.3 `data/subtitles.json`

```json
{
  "id": "s00",
  "chapter": "prologue",
  "start": 1.4,
  "end": 5.8,
  "zh": "一个人一年消耗的 AI 算力，画成短片是什么样？",
  "en": "What if one person's AI year became a short film?",
  "zh_slot": "assets/audio/voice/zh/s00.mp3"
}
```

- 12 条 cue，`id` 必须与 `assets/audio/voice/{zh,en}/{id}.mp3` 文件名一致。
- `start` / `end` 必须落在对应章节时间窗内（章节边界见 `src/core/timeline.js`）。
- 这是**字幕与音频的唯一真相源**：改时间窗只改这里。

---

## 2. 改造三步

### 第 1 步：生成三份 JSON

最省事的做法是直接改 `tools/data-pipeline/make_example_data.py` 顶部的几张表（来源 / 模型 / 项目 / 权重），重跑即可：

```bash
python3 tools/data-pipeline/make_example_data.py   # 重写 data/yearbook.json + data/billing.json
```

它会把逐日 × 逐来源的用量一路汇总成月 / 年 / 平台 / 小时 / 模型 / 账单，并断言关键恒等式，保证「数据对得上」。

如果你已有自己的年度汇总，也可以直接手写 JSON：字段表见上，缺的字段用 `null`（界面会显示「未覆盖」，不会崩）。
两条硬约束：

- `models[]` 每个模型给出 `family`（如 `Claude` / `GPT` / `Gemini`），黑洞章的光谱环、3D 词标与图例按家族份额自动取 Top 6 / Top 3；
- 7 月总量保持真实 `0`（海洋章有一整段「真实 0 不插值」的设计）。

### 第 2 步：换旁白音频

```bash
# 需要你自己的 TTS Key，写在仓库根目录 .env（已在 .gitignore 中，永不提交）
# .env 内容示例：TTS_API_KEY=xxx
python3.12 tools/gen_voice_v2.py
```

或直接放现成 mp3，只要命名是 `{cue_id}.mp3`（注意：必须是 `.mp3`）。

### 第 3 步：跑自检

```bash
python3.12 tools/qa_static.py    # 静态契约：禁用词 / 单位 / 硬编码 / 非确定性 API
node tools/serve.mjs             # 打开 http://localhost:4188/ 目测
```

---

## 3. 常见坑（都是本项目真实踩过的）

| 坑 | 现象 | 解法 |
|---|---|---|
| `file://` 直接双击 | ES Modules / CORS 报错，白屏 | 必须走静态服务器（`tools/serve.mjs`） |
| 自动播放策略 | 打开后没声音 | 启动时优先尝试直接 `AudioContext.resume()` 有声播放；若被浏览器拦截，监听首次 `pointerdown` / `keydown`（屏幕任意位置）自动解锁开启声音，并保留轻量提示 |
| 相对路径写成 `/assets/...` | 子路径部署后 404 | 全部用 `./assets/...` |
| 数字写死 | 换数据后画面与文件不一致 | 所有数字运行时从 `data/` 算，禁止字面量 |
| 中文字体 | 首帧文字不显示 | 用系统字体栈，不等待 `document.fonts.ready` |
| 非确定性 | 同一 T 两次渲染不同 | `src/` 禁 `Math.random` / `Date.now`；随机用固定种子 |
| GLSL `pow` | 黑斑 / NaN | 底数可能 ≤0 时写 `pow(max(x, 1e-4), y)` |
| 亮度失控 | 白爆 / 死黑 | 见 `tools/qa_capture.mjs` 的亮度采样；本片已知边界见 README |

---

## 4. 章节与时间轴（改数据不改时间轴）

| # | 章节 | 区间 | 旁白 cue |
|---|---|---|---|
| 0 | prologue | 0 – 17.25s | s00 / s02 |
| 1 | blackhole | 17.25 – 30.35s | bh0 / bh1 |
| 2 | galaxy | 30.35 – 50.41s | gx1 / s07 |
| 3 | ocean | 50.41 – 67.25s | s11 / s13 |
| 4 | clockwork | 67.25 – 79.38s | s15 / s17 |
| 5 | agi | 79.38 – 94.85s | s18 / s19 |

> 时间轴与 BGM 卡点绑定（107.67 BPM）。换 BGM 必须同步改 `src/core/timeline.js` 与全部 cue 时间窗。
