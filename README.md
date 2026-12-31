# token-yearbook

**Turn a year of AI usage into a 95-second interactive 3D film — and benchmark how well AI models turn code into video.**

**把一年的 AI 使用数据变成 95 秒的 3D 交互影片——同时作为评测 AI 模型 Code2Video 能力的开放基准。**

This repository serves **two goals**: (1) **Build your own AI annual report film** from 20+ coding agent logs with zero build step and zero backend; (2) **Compare Code2Video quality across models** under the same prompt, data, and audio (`iterative` vs `oneshot-deepseek` vs `oneshot-model-b`).

本仓库服务于**两个核心目标**：（1）**制作你自己的 AI 年度报告影片**，零构建、零后端，支持 20+ Agent 工具日志采集；（2）**对比不同模型的 Code2Video 能力**，在同一份提示词、数据与音频下横评三个案例（`iterative` / `oneshot-deepseek` / `oneshot-model-b`）。

> All `data/*.json` files in this repository are **fabricated, sanitized sample data** (example projects, example usage, flagship model families) tied to no real person or account. They are generated deterministically by `tools/data-pipeline/make_example_data.py` and can be replaced as a whole.
>
> 仓内 `data/*.json` 均为**编造的脱敏示例数据**（示例项目、示例用量、旗舰模型家族），不对应任何真实个人或账号；由 `tools/data-pipeline/make_example_data.py` 以固定种子生成，可复现、可整体替换。

| Key Facts / 关键事实 | Value / 数值 |
|---|---|
| Runtime / 片长 | **94.85s** (uncut, locked to BGM master · 107.67 BPM, 2.2292s/bar / 零剪辑对齐 BGM 母带) |
| Canvas / 画幅 | 1920×1080 logical stage, 16:9, targeting 60fps / 16:9 逻辑舞台，目标 60fps |
| Chapters / 章节 | Prologue → Black Hole → Galaxy Gate → Mirror Ocean & Whale → Clockwork → AGI Dawn & Posters<br>序幕 → 引力黑洞 → 星门星系 → 镜面海巨鲸 → 机械钟表 → AGI 黎明与双海报 |
| Narration / 旁白 | 12 cues, bilingual EN/ZH (`data/subtitles.json` as single source of truth / 唯一真相源) |
| Sample Data / 示例数据 | 12 Agent sources, 12.68B tokens / 12 个 Agent 来源，年度总量 126.8亿 Token |
| Posters / 海报 | Two 1600×2200 PNGs with live CNY/USD and EN/ZH switching / 两张 PNG，币种与中英实时适配 |
| Codebase / 工程 | 36,358 LOC, 97 `ShaderMaterial`s, zero external requests / 零外部请求 |

> **Single-Repo + GitHub Release Model**: This repository (`main`) holds the finalized 8-round build, documentation, and benchmark conclusions. The **clean blank challenge kit** is distributed separately as a GitHub Release zip so coding agents running a oneshot challenge are physically isolated from the reference source code.
>
> **单仓 + GitHub Release 附件模式**：主仓 `main` 只放「人机迭代 8 轮」的封板成品、文档与评测结论；**空白挑战包**作为 Release `.zip` 附件单独分发，物理隔离成品源码，避免 Agent 做一次性重建测试时被上下文污染。

---

## Quick Start (30 Seconds) / 30 秒开始

### Path A · Watch the Finished Film / 路线 A · 体验成品

Clone the repository and launch a local static server. The player tries to autoplay with sound first; if blocked by your browser, **click anywhere on the screen (or press any key)** to unlock audio automatically.

克隆主仓并启动本地静态服务。播放器会优先尝试**有声自动播放**；若被浏览器拦截，**点击屏幕任意位置（或按任意键）**即可自动解锁开启声音。

```bash
git clone <REPO_URL> token-yearbook && cd token-yearbook

# Option A (macOS) / 方式 A（macOS）：double-click / 双击 start.command
# Option B / 方式 B：
node tools/serve.mjs          # → http://localhost:4188/
```

Shortcuts: `Space` Play/Pause · `L` EN/ZH · `C` USD/CNY · `V`/`B` Voice/BGM · `H` Clean Capture Mode · `→` +5s.

快捷键：`Space` 播放/暂停 · `L` 中英 · `C` 币种 · `V`/`B` 旁白/背景音 · `H` 纯净录屏 · `→` 快进 5s。

### Path B · Clean Oneshot Challenge for Agents / 路线 B · 零污染 Oneshot 挑战（推荐给 Agent）

Download the **blank challenge kit** from GitHub Releases. It contains only `PROMPT.md`, read-only sample `data/`, `assets/`, `vendor/three/`, and `docs/` — **zero reference `src/` files**.

从 GitHub Release 下载**空白挑战包**（只含 `PROMPT.md` + 只读示例 `data/`、`assets/`、`vendor/three/`、`docs/`，**不含任何成品源码**）：

```bash
# Replace <REPO_URL> and <TAG> (e.g. TAG=v8.0.0) / 替换为实际仓库地址与版本标签
curl -L -O <REPO_URL>/releases/download/<TAG>/token-yearbook-oneshot-v8.zip
curl -L -O <REPO_URL>/releases/download/<TAG>/SHA256SUMS.txt
shasum -a 256 -c SHA256SUMS.txt
unzip token-yearbook-oneshot-v8.zip && cd token-yearbook-oneshot-v8
# Read PROMPT.md and build from scratch inside this directory
```

> **Important**: For an uncontaminated oneshot evaluation, **always use the Release zip** rather than cloning `main` — the main branch includes the finished `src/`, which would contaminate the agent's context.
>
> **重要**：做独立 oneshot 评测时**必须使用该 Release 压缩包**，**不要直接 `git clone` 主仓 `main` 分支**——主仓包含成品 `src/`，会导致被测 Agent 看到参考实现、结果失效。

---

## Code2Video Arena (3 Cases) / Code2Video 模型对比（3 个案例）

Under the exact same prompt, data, and audio, three builds are included and compared side by side inside this repository. Shared `data/`, `assets/`, and `vendor/` live once at the repo root and are mounted automatically when serving any variant (zero duplication, cross-platform).

在同一份提示词、数据与音频约束下，本仓直接收录并横评了 **3 个案例**。共享资源 `data/`、`assets/`、`vendor/` 仅在根目录存一份，启动任意案例时由 `tools/serve.mjs` 自动映射（跨平台、零重复文件）。

| Case / 案例 | Type / 类型 | Location / 位置 | Run Command / 启动命令 | Highlights / 关键观测 |
|---|---|---|---|---|
| **`iterative`** | 8-round human-AI iteration / 多轮迭代参考版 | Repo root (`index.html`, `src/`) / 仓库根目录 | `node tools/serve.mjs` | Seek delta `0.00`, `0%` near-black at 79.5–82.5s, 97 `ShaderMaterial`s |
| **`oneshot-deepseek`** | One-shot · DeepSeek / 一次性 · DeepSeek | [`arena/variants/oneshot-deepseek/`](arena/variants/oneshot-deepseek/) | `node tools/serve.mjs --variant oneshot-deepseek` | Mean luminance `0.2501`, 37 `ShaderMaterial`s, seek delta `14.27` |
| **`oneshot-model-b`** | One-shot · Model B (Anonymous) / 一次性 · 匿名模型 B | [`arena/variants/oneshot-model-b/`](arena/variants/oneshot-model-b/) | `node tools/serve.mjs --variant oneshot-model-b` | Mean luminance `0.0869`, `44.7–48.6%` near-black window, 5 `ShaderMaterial`s |

Read the full findings in [`arena/REPORT.md`](arena/REPORT.md) and quantitative matrix in [`arena/MATRIX.md`](arena/MATRIX.md). Use `--port <PORT>` to open multiple builds side by side.

完整诊断与数据见 [`arena/REPORT.md`](arena/REPORT.md) 与 [`arena/MATRIX.md`](arena/MATRIX.md)；加上 `--port <PORT>` 可同时打开多个案例并排对比。

---

## Architecture / 项目结构

| Layer / 层 | Directory / 目录 | Description / 说明 |
|---|---|---|
| Core / 播放器 | `src/core/` | Timeline state machine, deterministic `setTime(T)` renderer (seek delta 0.0016/255), audio ducking, i18n, 5 Match Cuts<br>时间轴状态机、时间驱动渲染、音频闪避、国际化、五组 Match Cut |
| Scenes / 六章 | `src/scenes/` | `prologue` / `blackhole` / `galaxy` / `ocean` / `clockwork` / `agi` |
| Shared / 共享件 | `src/shared/` | Pelican & bike rig, 3D hero numerals, brand palette, typography, billing fallback<br>鹈鹕与单车、3D 立体数字、品牌色、排版、账单回退 |
| UI / 界面 | `src/ui/` | HUD, subtitles, poster gallery, interactive puzzles / 字幕、海报画廊、互动谜题 |
| Data / 数据 | `data/` | `yearbook.json` / `billing.json` / `subtitles.json` (read-only / 只读) |
| Audio / 音频 | `assets/audio/` | BGM master + 12×2 narration cues + 24 SFX / 母带 + 双语旁白 + 音效 |
| Vendor / 本地库 | `vendor/three/` | Bundled Three.js r188 (MIT) / 本地内置 |
| Tools / 工具 | `tools/` | Static server, static & functional QA, video recorder, sample data generator<br>静态服务器、静态/功能 QA、视频录制、示例数据管线 |
| Docs / 文档 | `docs/` | Full spec, V8 decisions, audio analysis, data guides / 规格书、V8 决策、声学实测、采集与契约指引 |
| Arena / 评测 | `arena/` | Benchmark report, matrix & read-only evidence (`iterative` / `oneshot-deepseek` / `oneshot-model-b`)<br>评测报告、对照矩阵与轻量只读证据 |

---

## Use Your Own Data / 换成你自己的数据

First, locate and collect your local AI tool usage logs safely (read-only, no uploads). Our guide covers **20+ Agent tools** with default paths and a copy-paste prompt you can hand directly to your local coding agent.

先安全地从本机采集各家 AI 工具的用量记录（只读、不上传）。指引覆盖 **20+ 主流 Agent 工具**的默认路径，并附一段可直接复制给本地 Agent 的一键采集 Prompt：

- **Collect from scratch / 从零采集**：[`docs/COLLECT-DATA-GUIDE.md`](docs/COLLECT-DATA-GUIDE.md)
- **JSON schema & rules / 数据契约**：[`docs/TEMPLATE-GUIDE.md`](docs/TEMPLATE-GUIDE.md)
- **Full film spec / 完整规格书**：[`docs/SPEC-V8-ONESHOT.md`](docs/SPEC-V8-ONESHOT.md) (same text as `PROMPT.md` in the Release zip / 即挑战包中的 `PROMPT.md`)

```bash
# 0. Run the sample generator to inspect exact schemas / 先跑示例生成器确认结构
python3 tools/data-pipeline/make_example_data.py

# 1. Replace the three JSON files / 替换三份只读 JSON
#    data/yearbook.json · data/billing.json · data/subtitles.json

# 2. Replace narration audio matching cue IDs / 替换与 cue id 一致的旁白音频
#    assets/audio/voice/zh/s00.mp3 …   assets/audio/voice/en/s00.mp3 …

# 3. Verify locally / 本地自检
python3.12 tools/qa_static.py      # Static contract / 静态契约
node tools/v8_verify.mjs           # Headless smoke test / 单浏览器冒烟
```

---

## Hard Data Rules / 硬性数据规则

1. **Token units / Token 单位**: English uses `B` / `M`; Chinese uses `亿` / `M`. / 英文用 `B` / `M`，中文用 `亿` / `M`。
2. **Call counts / 调用次数**: English uses `K` / `M` (`170K`); Chinese uses `万` (`17.0万`). / 英文用 `K` / `M`，中文用 `万`。
3. **Missing ≠ 0 / 缺失即缺失**: `null` fields always render as `Uncovered` / `未覆盖`, never `0`. / `null` 一律显示「未覆盖」，绝不当 0。
4. **Keep true zeros / 真实 0 不插值**: A zero-usage month (July in the sample) stays `0` without smoothing. / 真实为 0 的月份不补、不平滑。
5. **Never mix totals / 三总量不混用**: Total across all sources, deduplicated reference, and split-capable subset remain separate. / 全部合计、去重参考、明细拆分严格区分。
6. **List-price value ≠ subscription cost / 费用双概念**: API list-price estimates are labeled clearly and separated from subscription plans. / 「API 刊例价折算」与「订阅费用」分开并注明估算。
7. **Deterministic rendering / 确定性渲染**: No `Math.random()`, `Date.now()`, or `performance.now()` inside `src/`. / `src/` 禁用非确定性 API，随机统一固定种子。
8. **Data-driven labels / 数据驱动**: Model families read `models[].family` (fallback `vendor`); project labels read `projects[].zh/en` (fallback `name`). / 换数据无需改 `src/`。

---

## Verification & Tooling / 自检与验收

| Command / 命令 | Purpose / 作用 | Requirements / 依赖 |
|---|---|---|
| `python3.12 tools/qa_static.py` | Secret scan, forbidden terms/units, determinism, JS syntax, audio cue alignment, data SHA<br>密钥泄漏 / 禁用词与单位 / 非确定性 API / 语法 / 音频对齐 / 数据 sha | Python 3.12 |
| `node tools/v8_verify.mjs` | Single-browser smoke test + 8 keyframe captures (luminance checked externally)<br>单浏览器冒烟 + 8 张关键帧截图 | Node + Playwright |
| `node tools/render_video.mjs` | Headless render to MP4 / 无头渲染成 mp4 | Node + Playwright + ffmpeg |
| `python3.12 tools/make_sheet.py final` | Build keyframe contact sheet / 生成关键帧联系表 | Python + Pillow |

All QA and recording scripts resolve local binaries via environment variables (`CHROME_SHELL`, `PLAYWRIGHT_MODULE`, `PYTHON`, `FFMPEG`) with zero hardcoded personal paths.

本仓所有 QA 与录制脚本均通过环境变量解析本机路径，不包含任何写死的个人绝对路径。

---

## Known Boundaries / 已知边界

- **Near-black opening (0–1.5s) / 开场 0–1.5s 接近全黑**: Prologue fades in from black into blueprint wireframes (mean luminance 0.0011). Raise the base background in `src/scenes/prologue.js` if used for auto-thumbnailing. / 若用于自动封面或投屏，建议提高序幕起始底色。
- **Flash peak at 5.0s / 序幕 5.0s 点火闪白**: Near-white pixels reach 4.91%, intentionally above the soft 2% guideline. / 高于提示词 2% 软上限，属设计取舍。
- **Desktop-first interaction / 未做移动端触屏适配**: Interactive puzzles target mouse input; `?ratio=9:16` adapts aspect ratio only. / 互动谜题面向鼠标，竖屏参数仅做画幅适配。
- **Pre-rendered narration / 旁白为预制 mp3**: After swapping your data, regenerate voice tracks using your own TTS key in `tools/gen_voice_v2.py`. / 换数据后需使用自己的 TTS Key 重新生成旁白，本仓不含任何密钥。

---

## Documentation Index / 文档索引

### Data & Specs / 使用与数据

| Document / 文档 | Description / 说明 |
|---|---|
| [`docs/COLLECT-DATA-GUIDE.md`](docs/COLLECT-DATA-GUIDE.md) | Paths across 20+ AI agents, one-click collection prompt, pitfalls / 20+ Agent 采集速查、Prompt 与避坑 |
| [`docs/TEMPLATE-GUIDE.md`](docs/TEMPLATE-GUIDE.md) | JSON schema & customization steps / 数据契约与改造步骤 |
| [`docs/SPEC-V8-ONESHOT.md`](docs/SPEC-V8-ONESHOT.md) | Complete 94.85s film specification / 完整规格书 |

### Arena Benchmark Conclusions / 评测结论归档

| Document / 文档 | Description / 说明 |
|---|---|
| [`arena/README.md`](arena/README.md) | Benchmark index & evidence layout (`iterative` / `oneshot-deepseek` / `oneshot-model-b`) / 评测索引 |
| [`arena/REPORT.md`](arena/REPORT.md) | Diagnostic report (D1–D5 defects, methodology, P0–P2) / 诊断报告 |
| [`arena/MATRIX.md`](arena/MATRIX.md) | Quantitative comparison matrix / 量化对照矩阵 |
| [`arena/evidence/`](arena/evidence/) | Lightweight read-only JSON, contact sheets & clips / 轻量只读证据 |

> Note: The benchmark report & matrix were measured against the original controlled snapshot. Inside this repo, `arena/variants/` contains the **sanitized** source code of `oneshot-deepseek` and `oneshot-model-b` (~1.2 MB combined) sharing the root sample `data/`, `assets/`, and `vendor/`. Only the blank challenge kit (`token-yearbook-oneshot-v8.zip`) and `SHA256SUMS.txt` are distributed via GitHub Releases.
>
> 说明：评测报告与矩阵基于原始受控基准快照实测。仓内 `arena/variants/` 收录了已脱敏的 `oneshot-deepseek` 与 `oneshot-model-b` 源码（合计约 1.2 MB），复用根目录的脱敏示例 `data/`、`assets/`、`vendor/` 即可直接运行对比；GitHub Release 仅分发零污染空白挑战包（`token-yearbook-oneshot-v8.zip`）与 `SHA256SUMS.txt`。

### Engineering & History / 工程与历史

| Document / 文档 | Description / 说明 |
|---|---|
| [`docs/V8-RELEASE-GUIDE.md`](docs/V8-RELEASE-GUIDE.md) | Release spec, timeline, TTS commands, URL params / 封板规格与参数 |
| [`docs/V8-DECISIONS.md`](docs/V8-DECISIONS.md) | Key design decisions / 关键决策链路 |
| [`docs/AGI-DAWN-AUDIO-ANALYSIS.md`](docs/AGI-DAWN-AUDIO-ANALYSIS.md) | BGM loudness & beat analysis / BGM 声学实测 |
| [`docs/ARCHIVE/`](docs/ARCHIVE/) | Historical logs & review notes / 迭代留档 |

---

## License / 许可

Licensed under the **MIT + No Capture License (MITNC-1.1)**: free for use, modification, commercial use, forking, resale, and redistribution by non-Excluded Parties; all rights reserved against AI labs imposing asymmetric research or VIP gating restrictions. See [`LICENSE.md`](LICENSE.md) and [the-shop/mitnc](https://github.com/the-shop/mitnc).

本项目采用 **MIT + No Capture License（MITNC-1.1）**：对非 Excluded Party，使用、复制、修改、商用、fork、转售与再分发均免费；对实施「非对称研究限制 / 非对称 VIP 门控」的 AI 实验室保留全部权利（含 TDM 保留）。完整条款见 [`LICENSE.md`](LICENSE.md)。

[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](https://github.com/the-shop/mitnc/blob/v1.1/LICENSE)

- Third-party: `vendor/three/` is Three.js r188 (MIT); other attributions in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- MITNC-1.1 is **source-available** (not OSI open source); GitHub displays it as `Other`.
