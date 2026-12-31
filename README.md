# token-yearbook

**Turn a year of AI usage into a 95-second interactive 3D film — and benchmark how well AI models turn code into video.**

**把一年的 AI 使用数据变成 95 秒的 3D 交互影片——同时作为评测 AI 模型 Code2Video 能力的开放基准。**

[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](https://github.com/the-shop/mitnc/blob/v1.1/LICENSE)
![Zero Build](https://img.shields.io/badge/Build-Zero%20Deps%20%2F%20ES%20Modules-blue)
![Three.js r188](https://img.shields.io/badge/Three.js-r188%20Bundled-black)
![Runtime](https://img.shields.io/badge/Runtime-94.85s%20%C2%B7%2060fps-amber)

<br>

![Token Yearbook 2026 — Six-Chapter Showcase](arena/evidence/showcase/hero-iterative.jpg)

---

## Two Goals / 仓库的两个核心目标

1. **Build your own AI annual report film.**  
   Zero build step, zero backend, zero CDN. Replace `data/*.json` with your own logs from **20+ coding agents** and play it locally.

   **制作你自己的 AI 年度报告影片。**  
   零构建、零后端、零外部 CDN。只需替换 `data/*.json`（附 **20+ 主流 Agent 工具**采集指引），即可在本地完整复用整套六章影片与双海报导出。

<br>

2. **Benchmark Code2Video across models.**  
   Compare **3 builds** created from the exact same prompt, data, and audio: `iterative` vs `oneshot-deepseek` vs `oneshot-model-b`.

   **横向评测不同模型的 Code2Video 能力。**  
   在同一份提示词、数据与音频约束下，直接对比 **3 个案例**：`iterative`（多轮迭代参考版） vs `oneshot-deepseek` vs `oneshot-model-b`（匿名模型 B）。

> All `data/*.json` files in this repository are **fabricated, sanitized sample data** tied to no real person or account, generated deterministically by `tools/data-pipeline/make_example_data.py`.
>
> 仓内 `data/*.json` 均为**编造的脱敏示例数据**，不对应任何真实个人或账号，由 `tools/data-pipeline/make_example_data.py` 以固定种子生成。

---

## Code2Video Arena · Side-by-Side Comparison / 三案例实机对比

### Dynamic Clip · Whale Breach (`58.5s – 65.5s`) / 动态对比 · 鲸鱼跃海高潮段

Compared to the quiet ending window, the breaching whale segment highlights lighting, atmosphere, camera motion, particle splashes, and typography contrast across all three builds.

相比静态偏暗的片尾过渡段，**鲸鱼跃海**这一段最能直观拉开三者差距：极光氛围、海面反射、运镜节奏、水花粒子与文字层次一目了然。

![Whale Breach 3-Way Comparison (58.5s - 65.5s)](arena/evidence/clips/whale-compare.gif)

- **HD MP4 (side-by-side / 三画面高清版)**: [`arena/evidence/clips/whale-compare.mp4`](arena/evidence/clips/whale-compare.mp4)
- **Single clips / 分案例高清短片**:  
  [`iterative`](arena/evidence/clips/iterative-whale-58.5-65.5.mp4) · [`oneshot-deepseek`](arena/evidence/clips/oneshot-deepseek-whale-58.5-65.5.mp4) · [`oneshot-model-b`](arena/evidence/clips/oneshot-model-b-whale-58.5-65.5.mp4)

<br>

### Keyframe Gallery / 关键帧三栏对比

#### 1. Black Hole & Top-3 Model Spectra (`t = 22.0s`) / 引力黑洞与 Top 3 模型家族

![Black Hole 3-Way Comparison](arena/evidence/showcase/compare-blackhole.jpg)

#### 2. Aurora Sea & Breaching Whale (`t = 62.5s`) / 极光镜面海与巨鲸跃海

![Whale Breach 3-Way Comparison](arena/evidence/showcase/compare-whale.jpg)

#### 3. Grand Chronometer (`t = 72.0s`) / 算力机械钟表

![Clockwork 3-Way Comparison](arena/evidence/showcase/compare-clockwork.jpg)

#### 4. Finale & Dual Posters (`t = 91.5s`) / 黎明终章与年度海报

![Finale 3-Way Comparison](arena/evidence/showcase/compare-finale.jpg)

<br>

### Three Cases at a Glance / 三案例总览

Shared `data/`, `assets/`, and `vendor/` live once at the repo root and are mapped automatically by `tools/serve.mjs` (zero duplication, cross-platform).

共享资源 `data/`、`assets/`、`vendor/` 仅在主仓根目录存一份，启动任意案例时由 `tools/serve.mjs` 自动映射（跨平台、零重复文件）。

| Case / 案例 | Type / 类型 | Location / 位置 | Run Command / 启动命令 | Key Observation / 关键观测 |
|---|---|---|---|---|
| **`iterative`** | 8-round human-AI ref<br>多轮迭代参考版 | Repo root<br>仓库根目录 | `node tools/serve.mjs` | Seek delta `0.00` · `0%` near-black<br>97 `ShaderMaterial`s |
| **`oneshot-deepseek`** | One-shot · DeepSeek<br>一次性 · DeepSeek | [`arena/variants/oneshot-deepseek/`](arena/variants/oneshot-deepseek/) | `node tools/serve.mjs --variant oneshot-deepseek` | Mean luma `0.2501` · seek delta `14.27`<br>37 `ShaderMaterial`s |
| **`oneshot-model-b`** | One-shot · Model B (Anon)<br>一次性 · 匿名模型 B | [`arena/variants/oneshot-model-b/`](arena/variants/oneshot-model-b/) | `node tools/serve.mjs --variant oneshot-model-b` | Mean luma `0.0869` · `44.7–48.6%` near-black<br>5 `ShaderMaterial`s |

Full diagnostic findings & quantitative matrix: [`arena/REPORT.md`](arena/REPORT.md) · [`arena/MATRIX.md`](arena/MATRIX.md).

完整诊断报告与量化矩阵见：[`arena/REPORT.md`](arena/REPORT.md) · [`arena/MATRIX.md`](arena/MATRIX.md)。

---

## Quick Start (30 Seconds) / 30 秒开始

### Path A · Watch the Finished Film / 路线 A · 体验成品

Clone the repo and start the local static server. The player tries to **autoplay with sound first**; if blocked by browser policy, **click anywhere on the screen (or press any key)** to unlock audio automatically.

克隆主仓并启动本地静态服务。播放器会优先尝试**有声自动播放**；若被浏览器策略拦截，**点击屏幕任意位置（或按任意键）**即可自动解锁开启声音。

```bash
git clone https://github.com/muamu/token-yearbook.git token-yearbook && cd token-yearbook

# Option A (macOS): double-click start.command
# Option B (all platforms):
node tools/serve.mjs                              # http://localhost:4188/  (iterative)

# Compare the other two builds side by side:
node tools/serve.mjs --variant oneshot-deepseek --port 4189
node tools/serve.mjs --variant oneshot-model-b  --port 4190
```

**Shortcuts / 快捷键**：`Space` Play/Pause · `L` EN/ZH · `C` USD/CNY · `V`/`B` Voice/BGM · `H` Clean Capture · `→` +5s

<br>

### Path B · Clean Oneshot Challenge (For Agents) / 路线 B · 零污染 Oneshot 挑战

Download the **blank challenge kit** from GitHub Releases. It contains only `PROMPT.md`, sanitized sample `data/`, `assets/`, `vendor/three/`, and `docs/` — **zero reference `src/` files**.

从 GitHub Release 下载**空白挑战包**（只含 `PROMPT.md` + 脱敏示例 `data/`、`assets/`、`vendor/three/`、`docs/`，**不含任何成品源码**）：

```bash
# Download the v8.0.0 blank challenge kit and verify SHA-256
curl -L -O https://github.com/muamu/token-yearbook/releases/download/v8.0.0/token-yearbook-oneshot-v8.zip
curl -L -O https://github.com/muamu/token-yearbook/releases/download/v8.0.0/SHA256SUMS.txt
shasum -a 256 -c SHA256SUMS.txt
unzip token-yearbook-oneshot-v8.zip && cd token-yearbook-oneshot-v8
```

> **Important**: Always use the Release zip for an uncontaminated oneshot run. Do **not** `git clone main`, because `main` contains the finished reference source code.
>
> **重要**：做独立 oneshot 评测时**必须使用该 Release 压缩包**，**不要直接 `git clone main`**——主仓包含成品 `src/`，会导致上下文污染。

---

## Use Your Own Data / 换成你自己的数据

First, gather your local AI tool usage logs safely (read-only, no uploads). Our guide covers **20+ Agent tools** with default paths and a copy-paste prompt for your local coding agent.

先安全地从本机采集各家 AI 工具的用量记录（只读、不上传）。指引覆盖 **20+ 主流 Agent 工具**的默认路径，并附一段可直接复制给本地 Agent 的一键采集 Prompt：

- **Collect from scratch / 从零采集**：[`docs/COLLECT-DATA-GUIDE.md`](docs/COLLECT-DATA-GUIDE.md)
- **JSON schema & rules / 数据契约**：[`docs/TEMPLATE-GUIDE.md`](docs/TEMPLATE-GUIDE.md)
- **Full film spec / 完整规格书**：[`docs/SPEC-V8-ONESHOT.md`](docs/SPEC-V8-ONESHOT.md)

<br>

```bash
# 0. Run the sample generator to inspect exact schemas
python3 tools/data-pipeline/make_example_data.py

# 1. Replace the three read-only JSON files
#    data/yearbook.json · data/billing.json · data/subtitles.json

# 2. Replace narration audio matching cue IDs
#    assets/audio/voice/zh/s00.mp3 …   assets/audio/voice/en/s00.mp3 …

# 3. Verify locally
python3.12 tools/qa_static.py
node tools/v8_verify.mjs
```

---

## Key Facts & Architecture / 核心规格与目录结构

| Key Fact / 关键事实 | Value / 数值 |
|---|---|
| Runtime / 片长 | **94.85s** (uncut, locked to BGM · 107.67 BPM, 2.2292s/bar) |
| Canvas / 画幅 | 1920×1080 logical stage, 16:9, targeting 60fps |
| Chapters / 章节 | Prologue → Black Hole → Galaxy Gate → Mirror Ocean → Clockwork → AGI Dawn |
| Narration / 旁白 | 12 bilingual cues (`data/subtitles.json` as single source of truth) |
| Sample Data / 示例 | 12 Agent sources · **12.68B / 126.8亿** tokens |
| Posters / 海报 | Two 1600×2200 PNGs · live CNY/USD and EN/ZH switching |

<br>

| Layer / 层 | Directory / 目录 | Description / 说明 |
|---|---|---|
| Core / 播放器 | `src/core/` | Timeline, deterministic `setTime(T)`, audio ducking, i18n, 5 Match Cuts |
| Scenes / 六章 | `src/scenes/` | `prologue` / `blackhole` / `galaxy` / `ocean` / `clockwork` / `agi` |
| Shared / 共享件 | `src/shared/` | Pelican & bike rig, 3D hero numerals, brand palette, typography |
| UI / 界面 | `src/ui/` | HUD, subtitles, poster gallery, interactive puzzles |
| Data & Audio | `data/` · `assets/` | Read-only JSONs + BGM master + 12×2 narration cues + 24 SFX |
| Vendor / 本地库 | `vendor/three/` | Bundled Three.js r188 (MIT) |
| Arena / 评测 | `arena/` | Reports, matrix, showcase gallery, whale clips, sanitized variants |
| Docs & Tools | `docs/` · `tools/` | Specs, 20+ Agent guide, static server, QA & video recorder |

---

## Hard Data Rules / 硬性数据规则

1. **Token units / Token 单位** — EN uses `B` / `M`; ZH uses `亿` / `M`.
2. **Call counts / 调用次数** — EN uses `K` / `M` (`170K`); ZH uses `万` (`17.0万`).
3. **Missing ≠ 0 / 缺失即缺失** — `null` fields render as `Uncovered` / `未覆盖`, never `0`.
4. **Keep true zeros / 真实 0 不插值** — Zero-usage months stay `0` with no smoothing.
5. **Never mix totals / 三总量不混用** — Total, deduplicated reference, and split-capable subset remain separate.
6. **List-price value ≠ subscription / 费用双概念** — API list-price estimates are separated from subscription plans.
7. **Deterministic rendering / 确定性渲染** — No `Math.random()`, `Date.now()`, or `performance.now()` inside `src/`.
8. **Data-driven labels / 数据驱动** — Families read `models[].family`; projects read `projects[].zh/en`.

---

## Verification & Known Boundaries / 自检与已知边界

| Command / 命令 | Purpose / 作用 |
|---|---|
| `python3.12 tools/qa_static.py` | Secret scan, forbidden terms/units, determinism, syntax, audio alignment, data SHA |
| `node tools/v8_verify.mjs` | Single-browser smoke test + 8 keyframe captures |
| `node tools/render_video.mjs` | Headless render to MP4 (Node + Playwright + ffmpeg) |
| `python3.12 tools/make_sheet.py final` | Build keyframe contact sheet (Python + Pillow) |

<br>

- **Near-black opening (0–1.5s)** — Prologue fades in from black into blueprint wireframes (mean luma `0.0011`).  
  开场 0–1.5s 从黑场渐入蓝图线稿，若用于自动封面建议提高起始底色。

- **Flash peak at 5.0s** — Near-white pixels hit `4.91%`, intentionally above the soft 2% guideline.  
  序幕 5.0s 点火闪白略高于 2% 软上限，属设计取舍。

- **Desktop-first interaction** — Interactive puzzles target mouse input; `?ratio=9:16` adapts aspect ratio only.  
  互动谜题面向鼠标，`?ratio=9:16` 仅做画幅适配。

- **Pre-rendered narration** — Regenerate voice tracks with your own TTS key after swapping data.  
  换数据后需用自己的 TTS Key 重新生成旁白，本仓不含任何密钥。

---

## Documentation Index / 文档索引

| Category / 分类 | Link / 链接 | Description / 说明 |
|---|---|---|
| Data / 数据采集 | [`docs/COLLECT-DATA-GUIDE.md`](docs/COLLECT-DATA-GUIDE.md) | 20+ Agent paths, one-click prompt & pitfalls |
| Data / 数据契约 | [`docs/TEMPLATE-GUIDE.md`](docs/TEMPLATE-GUIDE.md) | JSON schema & customization steps |
| Spec / 完整规格 | [`docs/SPEC-V8-ONESHOT.md`](docs/SPEC-V8-ONESHOT.md) | Complete 94.85s film spec |
| Arena / 评测索引 | [`arena/README.md`](arena/README.md) | Three-case setup, clips & showcase index |
| Arena / 诊断报告 | [`arena/REPORT.md`](arena/REPORT.md) | D1–D5 defects, methodology & recommendations |
| Arena / 量化矩阵 | [`arena/MATRIX.md`](arena/MATRIX.md) | Luminance, determinism, FPS & structure matrix |
| Build / 工程说明 | [`docs/V8-RELEASE-GUIDE.md`](docs/V8-RELEASE-GUIDE.md) | Release spec, timeline, TTS & URL params |
| Build / 决策链路 | [`docs/V8-DECISIONS.md`](docs/V8-DECISIONS.md) | Key design decisions |
| Audio / 声学实测 | [`docs/AGI-DAWN-AUDIO-ANALYSIS.md`](docs/AGI-DAWN-AUDIO-ANALYSIS.md) | BGM loudness & beat grid |
| History / 留档 | [`docs/ARCHIVE/`](docs/ARCHIVE/) | Iteration logs & review notes |

> Note: Benchmark numbers in `arena/REPORT.md` & `arena/MATRIX.md` were measured on the original controlled snapshot. Showcase images, whale clips, and `arena/variants/` run on the **sanitized sample data** (`12.68B`). GitHub Releases distribute only `token-yearbook-oneshot-v8.zip` and `SHA256SUMS.txt`.
>
> 说明：`arena/REPORT.md` 与 `MATRIX.md` 数字来自原始受控基准快照；仓内展示图、鲸鱼对比视频与 `arena/variants/` 均使用**脱敏示例数据（126.8亿）**实机渲染。GitHub Release 仅分发 `token-yearbook-oneshot-v8.zip` 与 `SHA256SUMS.txt`。

---

## License / 许可

Licensed under the **MIT + No Capture License (MITNC-1.1)**: free for use, modification, commercial use, forking, resale, and redistribution by non-Excluded Parties; all rights reserved against AI labs imposing asymmetric research or VIP gating restrictions. See [`LICENSE.md`](LICENSE.md) and [the-shop/mitnc](https://github.com/the-shop/mitnc).

本项目采用 **MIT + No Capture License（MITNC-1.1）**：对非 Excluded Party，使用、复制、修改、商用、fork、转售与再分发均免费；对实施「非对称研究限制 / 非对称 VIP 门控」的 AI 实验室保留全部权利（含 TDM 保留）。完整条款见 [`LICENSE.md`](LICENSE.md)。

- Third-party: `vendor/three/` is Three.js r188 (MIT); other attributions in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- MITNC-1.1 is **source-available** (not OSI open source); GitHub displays it as `Other`.
