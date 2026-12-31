# 《token-yearbook》2026 · AI 年度算力奇观交互影片（V8 封板版 · 94.85s）

一部 **`94.85s`**（`107.67 BPM`，零剪辑对齐 `AGI Dawn.m4a`）、60fps 的纯前端 **16:9 横屏**交互影片：**鹈鹕骑自行车**穿过铜版蓝图 1:1 破壁点火，经引力黑洞（3D Top 3 品牌家族）、双星系与三扇发光星环传送门、极光巨鲸海洋、60 颗宝石表圈机械钟表，抵达 AGI 黎明纪念碑与双海报展厅。

> **V8 封板文档**：详细时间轴、12 句通用轨旁白、BGM 母带压限、增量配音命令与 URL 参数见 [`docs/V8-RELEASE-GUIDE.md`](../V8-RELEASE-GUIDE.md)｜决策链路见 [`docs/V8-DECISIONS.md`](../V8-DECISIONS.md)｜声学实测见 [`docs/AGI-DAWN-AUDIO-ANALYSIS.md`](../AGI-DAWN-AUDIO-ANALYSIS.md)。
>
> **V8 核心变更**：① 总长重构为原生 `94.85s`（音频零剪辑，`bgm.mp3` 实测 `-14.1 LUFS / -1.6 dBTP` + `67.25–70.47s` 结冰窗压低高通）；② 全片 12 句通用轨零「你 / you / your」，现阶段仅生成 12 个英文 mp3（`en/{cue_id}.mp3`），`audio.js` 保留 `zh` 槽位；③ 全站「API 刊例价」统一为「**API 官方标价**」（中：`API 官方标价折算 · 估算`｜英：`API Official List Price · Est.`）；④ 隐藏顶栏「本人旁白 / 互动模式」按钮并禁用 `U` / `M` 键（保留 `?mode=interactive`），新增播放 2s 鼠标静置淡出与 **`?clean=1` / `H` 键纯净录屏模式**；⑤ 黑洞 3D `DeepSeek / Gemini / StepFun`、星系 3 扇传送门（`aurora-notes → 记忆插件` 渲染层映射）、海洋极简双核心与结冰急刹、钟表 60 颗切面宝石表圈、AGI 3D 金额与 `Ledger` 品牌家族账单海报（含 `12 Agent工具 · Mac/Win`）。
>
> 零外部 CDN、零构建步骤、零后端。Three.js r188 已本地内置，所有数据只读自 `data/yearbook.json`。

---

## 1. 立即播放

```bash
# 方式 A：双击 start.command（macOS，自动起本地服务并打开浏览器）
./start.command

# 方式 B：npm
npm start            # 等价于 node tools/serve.mjs，默认 http://localhost:4188

# 方式 C：任意静态服务器
python3.12 -m http.server 4188
```

打开 `http://localhost:4188/` 后：

> **局域网访问**：`tools/serve.mjs` 默认绑定 `0.0.0.0:4188`，启动时会打印本机所有网卡的局域网地址（如 `http://192.168.x.x:4188/`），同一 Wi-Fi 下的手机 / 平板 / 其他电脑可直接打开观看。只想本机访问时用 `HOST=127.0.0.1 node tools/serve.mjs`。首次启动若弹出 macOS 防火墙提示，请选择「允许」。手机竖屏打开可配合 `?ratio=9:16`（或 `?portrait=1`）。

1. 浏览器自动以**静音**方式启动（自动播放策略），顶部金色按钮 **「开启声音 · 聆听完整声画」** 是唯一需要点的一下。
2. 默认进入 **影院连播** 模式：60fps 自动推进，谜题自动完成，每段结尾 1.5s 播放 **Match Cut 匹配剪辑**：
   - **MC0** 车轮辐条被引力弯折收束 → 黑洞光子环与视界
   - **MC1** 双星系旋臂互绕 → 无穷符号 ∞ 星桥 → 两座星系碰撞
   - **MC2** 银河潮汐尾星尘滑落 → 海面浪脊与月下涡环
   - **MC3** 水中涟漪“结冰” → 玑镂表盘、刻度环与蓝钢指针 → 一次 12 点位闪光与表圈轻呼吸，u=1 精确回落到 r=150 溶入机芯
   - **MC4** 红宝石四向十字星芒 → 旋转分裂为超立方体与意识光网 → 黎明地平线
3. 切换到 **互动探索** 模式：4 个轻谜题（3 秒看懂；闲置 >6s 自动出现柔光提示并进入 0.14× 慢动作，不会卡死；每个谜题都有自动穿越按钮兜底，点击后同样走 Match Cut 进入下一段）。
4. 顶栏两个切换按钮（或快捷键）：
   - **`¥ 人民币 / $ 美元`**（快捷键 `C`）：默认人民币计价（`CNY`），切到美元（`USD`，按汇率 `1 USD = 6.704 CNY`）用于开源对外分享。星系账单面板、终章海报预览与导出 PNG 同步切换。支持 URL 参数 `?currency=USD` 或 `localStorage.ty_currency`。
   - **`通用旁白 / 本人旁白`**（快捷键 `U`）：默认 `generic`（第二人称「你」，旁白不念具体数字，避免换数据源时音画不符）；切到 `personal`（第一人称「我」，念出 `126.8亿`、`17.0万次` 等本人真实数字）。支持 URL 参数 `?voiceMode=personal`。
   - 竖屏参数：`?ratio=9:16`（或 `?portrait=1`）。
5. 片尾是 **可导出的极简双海报画廊**：年度总账单（精简核心指标 + 大留白 + Top 3 模型色条 + 刊例价折算价值）与算力星图（月度轨道 + 7 月真实 0 缺口 + Top 3 模型 + 来源引线），均可下载 1600×2200 PNG，币种与中英实时适配。

### 快捷键

| 按键 | 功能 |
|---|---|
| `Space` | 播放 / 暂停（播放中鼠标静置 2s 自动淡出顶栏与进度条） |
| `H` | 纯净录屏模式（强制隐藏全部按钮与进度条，仅留画面与字幕；等价 `?clean=1`） |
| `V` / `B` | 语音旁白 开/关 · 背景音乐 开/关（互不影响） |
| `C` | 币种切换：人民币 `¥` ↔ 美元 `$` |
| `L` | 中文 / English（单位自动切换：亿·M ↔ B·M；调用次数 `万` ↔ `K/M`） |
| `N` | 下一段 |
| `←` / `→` | 快退 / 快进 5 秒 |
| `Enter` | 互动模式下直接完成当前谜题（需通过 `?mode=interactive` 进入） |

> V8 已隐藏顶栏「通用/本人旁白」与「影院/互动」开关并禁用 `U` / `M` 键；如需快速复现 V8 校验：`python3.12 tools/qa_static.py` 与 `node tools/v8_verify.mjs`。

---

## 2. 段落时间轴与 V3 镜头看点（总长 150.0s，BPM 96，1 小节 = 2.5s；无「第几幕」报幕文字）

| # | 段落 | 时间 | 谜题窗口（本地） | Match Cut（出镜 → 入镜） | V3 视觉、运动与运镜 |
|---|---|---|---|---|---|
| 0 | 破壁点火 `prologue` | 0 – 15s | — | **MC0** 轮圈(r=335px) → 光子环/视界(r=250px) | 铜版蓝图线稿（眼/喙微距横移拉出全车）→ 棱镜色散全息（3/4 弧线+升高环绕）→ 6.875s 点火（光墙旋开剥落、低机位追前轮）→ 9.5s 穿数据拱门、中心滚轮 `126.8亿 / 12.68B` → 14.2–15.0s 静帧级车轮光环锚点 |
| 1 | 引力黑洞 `blackhole` | 15 – 42.5s | 18.5 – 24.5s | **MC1** 双星系 ∞ 星桥 → 双星系碰撞 | 0–1.2s Gargantua 近景（白金内缘→琥珀橙吸积盘、细同心轨道丝、透镜星场）→ **1.2–3.6s 大拉远揭示黑洞只是宿主星系之心**（2 主 2 副旋臂、金橙核球、暗尘带、Hα 星云、细喷流）→ 俯冲回 140px 近景（`91.29%`、`97.2亿`）→ **9 组模型彩色细谱线束 + 5 根物理谱线刻度**织成光谱冠 → 伴星系被星桥牵入：**双星系**、15.1% 暗区弧、`未覆盖 ≠ 0`、引力透镜准星谜题 → 27.5s 双核锚点 `(800,565)/(1120,475)` |
| 2 | 星系碰撞 `galaxy` | 42.5 – 70s | 20 – 24.5s | **MC2** 潮汐尾星流 → 浪脊与海面涡环 | 承接 MC1 双星系 → 近盘面掠射看厚/薄盘 → 斜俯视/沿双极喷流与星桥穿行 → 账单面板 `¥40,216 ↔ $5,999` → 项目/技能星云标签 → **17.5–19.9s 五波段滤镜轮**：可见光→紫外→红外→射电→X 射线（各 0.48s，右上铭牌）→ 三星连线谜题 → 26.0s 起潮汐尾加速成弧 + 闭环 `(760,490) r≈140` 锚点 |
| 3 | 潮汐与巨鲸 `ocean` | 70 – 97.5s | 20.5 – 24.5s | **MC3** 水中涟漪(r=150) → 玑镂表盘/游丝 | 浪脊锚点 → 贴海高速滑行 → 122 天极光天桥仰升 → 风暴俯冲、水下鲸影游近 → **真实座头鲸行波游动 + 破浪弧线跟拍**（腹褶、长胸鳍、缺刻尾鳍、水花弹道/泡沫环）→ 落水穿雾、`2.76亿 / 3,700` 峰值、三圈共鸣谜题 → 巨鲸收鳍下潜，26.6s 起顶视镜面涟漪 `(960,540) r=150px` |
| 4 | 算力机械钟表 `clockwork` | 97.5 – 122.5s | 18 – 22s | **MC3/MC4** 涟漪→表盘；红宝石星芒 → 超立方体光网 | 0–0.5s 正面表盘锚点（外圈 r=150、12 金时标、蓝钢双针指 12）→ 穿镜落到喷砂主夹板微距 → 日内瓦纹桥板/5N 玫瑰金轮系/红宝石轴承/陀飞轮游丝/月相 → 三巨轮 3.0/4.1/5.2s 落位 → 中景环拍 `17.0万`、`5,176`、`126.8亿` → 双相位轮谜题（真实齿轮 A/B，可点/自动穿越）→ 22.0s 解谜全轮系加速 → 23.6s 顶视全景 → 24.4s 起红宝石四向十字星芒 ±430px、机芯渐隐 |
| 5 | AGI 未来与年度账单 `agi` | 122.5 – 150s | — | —（**MC4** 入镜锚点 0–1.2s 保持） | 0–1.2s 星芒 + 嵌套超立方体 + 地平线 y≈648 稳定锚点 → 1.3–4.6s 推近轻滚穿越反向旋转的四维超立方体与意识光网（无大填充面）→ 5.0s 起 `126.8亿` 与 **近景量子鹈鹕**（约 560px 宽、金青双轮廓/背光环/量子尾迹）→ 9.8–12.2s 拉远宽银幕、地面光网织成星图 → 13.0s 后极简双海报深夜展厅与 PNG 下载 |

> 全片锚点坐标、半径、配色与时间在 [`docs/V3-DIRECTION.md`](../V3-DIRECTION.md) §2 逐项定义；五组 Match Cut 的锚点自检帧见 `screenshots/v3_mc/`，整机合成帧见 `screenshots/final/*_mc*`。

---

## 3. 硬性数据规则（全片遵守）

- **Token 单位**：中文只用 **亿 / M**（`126.8亿`、`97.2亿`），英文只用 **B / M**（`12.68B`）。
- **调用次数单位**：中文以 **`万`** 为基本单位（`17.0万`、`100万`、`128万`，绝不出现 `0.2M`），英文用 **`K` / `M`**（`170K`）。
- **三个总量永不混用**：12 源合计 `126.8亿 / 12.68B`；工作区 Agent 双端去重后参考值 `12.67B`；10 源明细拆分合计 `10.77B / 107.7亿`。
- **缺失即缺失**：工作区 Agent 的 `input / output / cache` 为 `null`，界面一律显示 **「未覆盖 / Uncovered」**，绝不当 0（费用报告里的 工作区 Agent 刊例价折算费用按 10 源比例估算，展示时明确标注「估算」，绝不冒充实测 Token 拆分）。
- **7 月是真实 0**（非插值）；海洋段落镜头不停留不特写 7 月，仅在底部极细时间刻度标出静默位置；星图海报保留 7 月真实 0 缺口。
- 统计区间 `2026-01-05 → 2026-12-27`，**不是完整 365 天**，页头、海报注明。
- 推理 `24.95M` 已包含在输出 `1.02亿` 内，不重复相加。
- **费用双概念**：「API 刊例价折算价值」全年合计约 `¥40,216 / $5,999`（10 源实测明细约 `¥34,148`，工作区 Agent 按比例估算约 `¥6,068`，其中含免费模型名义等价 `¥1,537` 实际 0 元），订阅费用另计；`¥579 / $86.40` 仅是原数据已记录的 按量计费通道 `2,318` 次含价调用局部费用，两者不混为一谈。
- 汇率：`1 USD = 6.704 CNY`（来自 `api_cost_report.json` 的 `usd_cny`）。默认币种人民币（`CNY`）。
- 模型品牌色统一取自 `src/shared/brand-colors.js`（GLM 曜石黑 `#090A0E` + 纯白描边 `#FFFFFF`、Claude `#D97757`、DeepSeek `#4D6BFE`、Gemini 蓝紫渐变、OpenAI `#10A37F`、Qwen `#615CED`、Kimi `#1E2433`+`#38BDF8`、MiniMax `#FF3B6B`、StepFun `#00D2FF`）；黑洞章 9 组彩色谱线一一对应这些颜色。
- 不编造 prompt 话题或行业归因；原始 `all_agents_2026.json`、`api_cost_report.json`、`data/yearbook.json` 均只读不改。
- 界面文案不出现内部禁用词，也不出现「第几幕 / ACT N / Chapter N / 序幕」报幕字样（静态与功能 QA 双重检查）。

---

## 4. 声音（V2 双轨旁白 + 机械滚轮音效，V3 保留未改）

| 轨道 | 来源 | 状态 |
|---|---|---|
| 通用中文旁白 `voice/zh/s00..s19.mp3`（20 条） | 本地 `edge-tts`（`zh-CN-XiaoxiaoNeural`）源音 → ElevenLabs **Speech-to-Speech**（`eleven_multilingual_sts_v2`，音色 Sarah） | 100% 中文母语发音，全部落在各自窗口内 |
| 个人中文旁白 `voice/personal_zh/s00..s19.mp3`（20 条） | 同上（第一人称文案，读出真实数字） | 用于 `voiceMode: 'personal'` |
| 通用 / 个人英文旁白 `voice/en/`、`voice/personal_en/`（各 20 条） | ElevenLabs **`eleven_multilingual_v2` + Sarah** 原生英文 TTS | 全部落在窗口内 |
| 音效（含机械定格 `sfx/odo_lock.mp3`） | ElevenLabs + Web Audio 实时合成滚轮哒哒声 `playOdoTick` | 滚轮减速收尾同步放缓至「咔哒」定格；QA `dt=0` 静音 |
| 背景音乐 150s / 96 BPM | 本地 `tools/synth_bgm.py` 合成 | 使用中：**-14.0 LUFS**，真峰值 -7.4 dBFS |

- 语音 / BGM 为两个独立开关：语音关 → BGM 保留、字幕保留；BGM 关 → 语音保留、音效静音；语音播放时 BGM 自动闪避到 0.34 音量。
- API Key 只从仓库上层 `token-yearbook/.env` 读取，仅存在于生成脚本运行时，**不写入任何源码、配置或前端**。

---

## 5. 目录结构（V3）

```
token-yearbook-2026/
├── index.html              # 唯一入口：importmap + HUD DOM + 启动脚本
├── styles.css              # 暗色影院 HUD 样式（1920×1080 逻辑坐标缩放 + 9:16 安全区）
├── start.command           # macOS 双击启动
├── package.json            # npm start / npm run dev
├── vendor/three/           # Three.js r188 本地模块与 addons（Bloom/Output/Pass 等）
├── data/                   # yearbook.json / billing.json / subtitles.json（只读）
├── assets/audio/           # manifest / bgm.mp3 / sfx / 四路旁白
├── src/
│   ├── core/               # timeline / engine / audio / transition(Match Cut V3) / i18n
│   ├── shared/             # visual-kit / pelican(V3 绑定) / brand-colors / typo / odometer
│   ├── ui/hud.js           # 顶栏、字幕、时间轴
│   └── scenes/             # prologue / blackhole / galaxy / ocean / clockwork / agi（V3 全部重做）
├── tools/                  # serve / render_video / mix_audio / qa_static / qa_capture / qa_functional / v3_frames / v8_verify / make_sheet 等
├── docs/
│   ├── V4-DIRECTOR-PLAN.md # V4 导演蓝图：立体数字、升格运镜、去雨去断桥与 Match Cut
│   ├── V3-DIRECTION.md     # V3 导演圣经：美术、运镜、五组 Match Cut 精确锚点
│   ├── V2-CONTRACT.md      # 接口与数据契约
│   └── LICENSES-TRACK1.md
└── screenshots/
    ├── final/              # V3 16:9 关键帧（94 张）+ cover.png + sheet.png + posters + qa_report.json
    ├── final_portrait/     # V3 9:16 竖屏关键帧（28 张）+ sheet.png
    ├── qa_functional/      # 功能验收报告与真实下载的 PNG
    ├── v3_mc/ v3_bh/ v3_gx/ v3_oc/ v3_cw/ v3_agi/ v3_prologue/ v3_pel/  # 各子 Agent 自检探针帧
    └── v2_final/ v2_final_portrait/ v1_archive/  # V2 / V1 归档
```

---

## 6. 无盘管道直出视频渲染（推荐出片方式）

使用 [`tools/render_video.mjs`](../../tools/render_video.mjs) + [`tools/mix_audio.py`](../../tools/mix_audio.py) 直接从 WebGL 页面内存 Buffer 管道推流至 FFmpeg 编码成 MP4，**全程零中间图片文件落盘**（默认严格单进程运行，Apple M2 Metal 实测约 **26 fps**，全片 `94.85s` 约 **1m48s** 完成）。

### 6.1 环境依赖
- **Node.js**：`node` + Playwright（`<playwright>`）
- **浏览器**：优先 `/Applications/Google Chrome.app`（`--headless=new` + ANGLE Metal），缺失时回退 Playwright `chrome-headless-shell`
- **Python**：**严禁使用系统默认 `python3`（3.14）**，固定使用 `python3.12`（需 `numpy`、`scipy`）
- **FFmpeg / FFprobe**：`ffmpeg`、`/opt/homebrew/bin/ffprobe`

### 6.2 常用渲染命令

```bash
# 全片直出（默认：1920x1080 @ 30fps, 中文 + CNY, jpeg q96 管道, H.264 High CRF 18, BT.709）
node tools/render_video.mjs \
  --out output/token_yearbook_2026_1080p.mp4 \
  --fps 30 --lang zh --currency CNY

# 英文 + USD 版本
node tools/render_video.mjs \
  --out output/token_yearbook_2026_en_usd.mp4 \
  --fps 30 --lang en --currency USD

# 局部区间试跑（如仅渲染 29.0s–31.0s 黑洞→星系转场）
node tools/render_video.mjs \
  --out output/_preview.mp4 --start 29.0 --duration 2.0 --fps 30

# 仅单独执行离线音轨混音与响度标准化
python3.12 tools/mix_audio.py \
  --lang zh --out /tmp/mixed_audio.wav
```

### 6.3 CLI 参数说明（`tools/render_video.mjs`）

| 参数 | 默认值 | 说明 |
|---|---|---|
| `--out <path>` | `output/token_yearbook_2026_1080p.mp4` | 输出 MP4 路径（相对工程根目录或绝对路径） |
| `--fps <n>` | `30` | 输出帧率 |
| `--lang zh\|en` | `zh` | 画面字幕、UI 与旁白语言轨道 |
| `--currency CNY\|USD` | `CNY` | 账单与海报币种 |
| `--format jpeg\|png` | `jpeg` | 内存管道格式（`jpeg` 速度约 `26 fps`；`png` 为无损管道但明显更慢） |
| `--quality <n>` | `96` | JPEG 管道质量（仅 `--format jpeg` 生效） |
| `--crf <n>` | `18` | x264 画质参数（越小越清晰、体积越大） |
| `--preset <name>` | `medium` | x264 编码预设 |
| `--start <sec>` | `0` | 起始时间（秒） |
| `--duration <sec>` | `94.85` | 渲染时长（秒） |
| `--port <n>` | `4231` | 内部临时静态服务端口 |
| `--keep-audio` | `false` | 保留临时混音 WAV 与水下曲线 JSON（默认封装后自动清理） |

### 6.4 自动混音与出片质检

`render_video.mjs` 会在逐帧渲染前自动采样 `ocean` 场景的真实 `underwaterFactor` 曲线，调用 `tools/mix_audio.py` 复刻 `src/core/audio.js` 完成离线混音（BGM `0.62` + 旁白 ducking `0.34×` + 12 段旁白 + 67 条 SFX/程序化音效/107.67 BPM 钟表滴答 + 水下低通滤波与海底环境音），并通过 FFmpeg 两遍 `loudnorm` + `alimiter` 限幅封装。

- 渲染模式自动启用 `?clean=1&qa=1`（隐藏顶栏、按钮与进度条，仅保留画面与纯净字幕），并挂起后台 `rAF` 循环以避免与 Metal GPU 读回抢占队列。
- 默认不要传入 `--disable-gpu-vsync` / `--disable-frame-rate-limit`，否则无头 Chrome 在黑洞/海洋重着色器下会产生严重队列阻塞。
- 实测成片规格（`output/token_yearbook_2026_1080p.mp4`）：`1920×1080`、`60/1 fps`（`5688` 帧）、`H.264 High`（`yuv420p`, `bt709` `tv` range）、`AAC 48kHz 2ch 192k`、时长 `94.80s`、体积约 `194 MB`、**整合响度 `-14.2 LUFS` / 真峰值 `-1.7 dBFS`**（单进程渲染耗时约 `3m22s`）。

```bash
# 出片质检：轨道参数与广播级响度
/opt/homebrew/bin/ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate,pix_fmt,color_space,sample_rate,channels -of json output/token_yearbook_2026_1080p.mp4
ffmpeg -v info -i output/token_yearbook_2026_1080p.mp4 -af ebur128=peak=true -f null - 2>&1 | grep -A 12 "Integrated loudness:"
```

---

## 7. 质量验收（V3 已通过）

| 检查 | 结果 |
|---|---|
| 静态 `python3.12 tools/qa_static.py` | 18 个 JS 语法通过（0 failures / 0 warnings）；无密钥泄漏；无禁用词；无非确定性 `Math.random` / 时钟调用 |
| 整机实拍 `node tools/qa_capture.mjs final` | **94 张 1920×1080 横屏关键帧** + `cover.png` + 7 张海报 + **28 张 1080×1920 竖屏关键帧**；**0 控制台错误 / 0 警告 / 0 页面错误 / 0 坏请求**（`screenshots/final/qa_report.json`） |
| 端到端功能 `node tools/qa_functional.mjs` | **27 / 27 通过**（报告：`screenshots/qa_functional/report.json`） |
| 实时帧率（无头 Chromium + ANGLE Metal，1920×1080） | 海洋风暴 60 fps · 黑洞 60 fps · 星系 58 fps · 钟表揭晓 60 fps；其余场景探针 58–62 fps |
| 过曝扫描（PIL 亮度统计） | 全片最高平均亮度 87/255，最亮帧近白像素占比 0.3%，无白爆/糊白帧 |
| 五组 Match Cut 锚点自检 | `screenshots/v3_mc/final_mc{0..4}_u*.png`（35 张）+ `env_*_real.png` 真实端点淡入核对；单 pass 5 个 mode 中位帧耗时 16.7–16.8ms（60fps） |
| 9:16 竖屏安全区 | 钟表谜题横幅/按钮（p22）、黑洞光谱面板（p06）、三圈谜题（p17/18）、银河账单（p09/10）全部在 608px 逻辑安全带内完整可读 |
| BGM 响度 | `-14.0 LUFS`，真峰值 `-7.4 dBFS`（沿用 V2） |

功能验收覆盖：自动播放策略与「开启声音」解锁（等待异步 AudioContext.resume 完成）· 语音/BGM 独立开关与字幕保留 · 六段中英单位纪律 · 工作区 Agent「未覆盖 / Uncovered」· 全片可见文本零「第几幕/ACT/Chapter/序幕/口径」· 币种默认 CNY 且 `¥ ↔ $` 同步更新场景账单与海报导出 · `voiceMode` generic/personal 切换 · 互动模式 · 四个谜题激活 + 6 秒提示 + 自动穿越/星系三连星原生点击 · 两张 1600×2200 海报画布非空 · 真实下载 PNG · 片尾 Replay · 帧率采样。

复现：

```bash
python3.12 tools/qa_static.py
node tools/qa_capture.mjs final
node tools/qa_functional.mjs
python3.12 tools/make_sheet.py final
python3.12 tools/make_sheet.py final_portrait

# 连续帧运动复核（任意章节区间）
node tools/v3_frames.mjs v3_motion_whale ocean 13.6 18.8 10
```

> 注：无头 Chromium 默认走 SwiftShader 软件渲染（约 3fps）。QA 脚本已加 `--use-angle=metal` 以启用真实 GPU；在普通浏览器中直接打开即为 60fps。

---

## 8. 截图、联系表与海报（V3 最终版）

- **16:9 联系表**：`screenshots/final/sheet.png`（94 帧，1920×7296）
- **16:9 关键帧**：`screenshots/final/`（94 张，覆盖 6 章 + 5 组 Match Cut 每组的 a/b/c 三帧 + 五波段滤镜 + 中英/CNY/USD 变体）+ 封面 `screenshots/final/cover.png`
- **9:16 联系表**：`screenshots/final_portrait/sheet.png`（28 帧）
- **9:16 关键帧**：`screenshots/final_portrait/p00…p27_*.png`
- **海报原图与海报联系表**：`screenshots/final/posters/`（`receipt_{zh,en}.png`、`receipt_{zh,en}_usd.png`、`starmap_{zh,en}.png`、`starmap_zh_usd.png`）与 `screenshots/final/posters_sheet.png`
- **五组 Match Cut 分解帧**：`screenshots/final/00z_mc0_*`、`01z_mc1_*`、`02z_mc2_*`、`03z_mc3_*`、`04z_mc4_*`；独立探针见 `screenshots/v3_mc/`
- **子 Agent 自检帧**：`screenshots/v3_bh/`（`final_*`）、`v3_gx/`（`gx_*` / `r7_*`）、`v3_oc/`（`01_*`）、`v3_cw/`（`f_*`）、`v3_agi/`、`v3_prologue/`（`00_pr_*`…`15_pr_*`）、`v3_pel/`（`closeup_sheet_A–E`）

---

## 9. 许可与致谢

- Three.js r188 — MIT。
- 鹈鹕车手 IK / 绑定规格参考并改写自 MIT 许可的 `pelican-multiverse`（Track 1），V3 重写动作系统与近景材质，声明见 `docs/LICENSES-TRACK1.md`。
- 旁白与音效由 ElevenLabs 生成；其余视觉（SVG / DOM / Canvas / WebGL / GLSL）全部程序化绘制，无外部图片素材。
