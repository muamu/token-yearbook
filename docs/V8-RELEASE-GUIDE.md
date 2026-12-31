# Token Yearbook 2026 · V8 封板规格与操作手册

> **工作目录**：本仓库根目录（`token-yearbook/`）  
> **总时长（方案 B · 音频零剪辑）**：**`94.85s`**（实测 `94.854s`｜`107.67 BPM`｜1 小节 `2.229s`｜`B01` 起于 `1.37s`）  
> **声学基线**：[AGI-DAWN-AUDIO-ANALYSIS.md](./AGI-DAWN-AUDIO-ANALYSIS.md) · **决策明细**：[V8-DECISIONS.md](./V8-DECISIONS.md)

> **运行时数据源说明**：`data/yearbook.json` 与 `data/billing.json` 严格只读未改动。当前工作区快照为 `2026-01-05 ~ 2026-12-27`（`126.8亿` / `258 天` / `122 连击` / `5,176 会话` / `17.0万 调用` / 峰值 `11.19 · 2.76亿 / 3,700 次` / 夜间 `33.83%` · 峰时 `22:00` / `Mac 64.0% · Win 36.0%` / `¥40,216 ↔ $5,999`）；全部场景与海报均动态读取 JSON 数据，不写死旧数字。

---

## 1. 六幕精准时间轴（`94.85s` 实测小节）

| 章节 | 时间锚点 | 时长 | 声学锚点 | 核心画面与数据 |
| --- | --- | ---: | --- | --- |
| **1. 序幕 `prologue`** | `00:00.00 – 00:17.25` | `17.25s` | `1.37s` 首下拍；`4.75s` Sub 入；`14.74–17.25s` 悬停抽空 | SVG 蓝图渐绘 → 翡翠青活跃天（`258`）侧低追拍爆散 → 紫水晶会话数（`5,176`）POV 爆散 → 香槟金 `126.8亿` `0.14×` 升格拱门 → `14.74–17.25s` 蓄力破墙入黑洞 |
| **2. 黑洞 `blackhole`** | `00:17.25 – 00:30.35` | `13.10s` | `18.00s` 大 Drop；`18.53 / 20.20 / 22.43 / 24.66s` 四强瞬态 | 删缓存命中率；3D 品牌字 `DeepSeek`（蓝）霸屏起手 → 拉远带出 `Gemini`（蓝紫）与 `StepFun`（青），按 `data.models` 聚合详单占比 → 双星转场 |
| **3. 星系 `galaxy`** | `00:30.35 – 00:50.41` | `20.06s` | `34.80s` 亮部抬升；`38.2–50.41s` 高速巡航 | 删账单与 `solo_agent`；3 扇发光星环传送门（每门 `~3.8s` 慢放悬停 + 差异化视角）：`星云工作台` / `量化实验室` / `记忆插件`（渲染层映射自 `aurora-notes`）→ `46.20–48.60s` 原速 `2.4s` 五波段滤镜 → 潮汐尾入海 |
| **4. 海洋 `ocean`** | `00:50.41 – 01:07.25` | `16.84s` | `50.41–53.25s` 换气；`61.55–66.01s` 高能长峰；`67.25s` 骤降 | 删 `258`、`11.19`、`7月静默` 与极光光桥；极简双核心：动态连击（`122 天`）+ 巨鲸破浪唯一巨峰（`11.19 · 2.76亿 / 3,700 次`）→ `67.25s` 涟漪结冰急刹 |
| **5. 钟表 `clockwork`** | `01:07.25 – 01:19.38` | `12.13s` | `67.25–70.47s` 骤降 60%；`71.5–72.5s` 砸回；`77.16–79.38s` 加速 | 删重复会话里程表；`17万` 调用碎裂 + 放大 `33.8% 夜间 / 22:00 峰值`；**60 颗切面宝石表圈**顺时针映射 `00:00–24:00` 真实小时曲线三色点亮（`01:00–22:00` 炽红金且峰值小时爆星芒 / 晚间离子青紫 / 白天深靛暗蓝） |
| **6. AGI 与双海报 `agi`** | `01:19.38 – 01:34.85` | `15.47s` | `85.00s` 无鼓厚绽放；`89.25s` 最高瞬态；`90.53s` 收束、`92.66s` 硬停 | 4D 超立方体光网 → 黎明 `126.8亿` 纪念碑 + 量子单车鹈鹕 + 精简 3D `¥40,216 / $5,999`（单行 `API 官方标价折算 · 估算`）→ `89.25s` 双海报定格（账单海报英文标题 `Ledger`、三大品牌家族色条、新增 `12 Agent工具 · Mac/Win`、删明细与订阅另计行；星图不变） |

---

## 2. 12 句通用轨旁白与英音对齐（唯一真相源 `data/subtitles.json`）

- **口径**：全片 12 句 **0 处「你 / 您 / you / your」**；中英双语通用轨均已就位（`zh/{cue_id}.mp3` 切自 Suno 干声 `AI年度算力_电影感旁白.mp3`，`en/{cue_id}.mp3` 为 Sarah 英音），中文界面自动播放中文配音、英文界面播放英文配音。
- **配音状态**：全部 12 条中文与 12 条英文实测时长均严格小于播音窗（中文最小余量 `0.169s`，英文最小余量 `0.114s`）。

| `cue_id` | 播音窗 | 实测时长 | 复用/新录 | 中文字幕 | 英文台词 |
| --- | --- | ---: | --- | --- | --- |
| `s00` | `01.40–05.80` | `3.251s` | 新录 (U1-2) | 一个人一年消耗的 AI 算力，画成短片是什么样？ | What if one person's AI year became a short film? |
| `s02` | `11.50–14.65` | `2.554s` | 新录 | 破壁出发，去触碰这一年的轮廓。 | Break the wall and trace this year's shape. |
| `bh0` | `18.60–22.10` | `3.112s` | 新录 | 光在引力里弯曲，主力引擎正撕开暗瞳。 | Light bends in gravity as the core engine ignites. |
| `bh1` | `22.60–25.80` | `3.076s` | 复用旧 `s04` | 模型光谱交错，绕着引力源织成星环。 | Model spectra weave into luminous rings around gravity. |
| `s07` | `30.80–34.20` | `3.277s` | 复用旧 `s07` | 两座星系相遇，问题与灵感迎面碰撞。 | Two galaxies meet, where questions and ideas collide. |
| `gx1` | `35.00–38.20` | `3.086s` | 新录 | 穿过星门，把一个个念头锻造成作品。 | Step through portals; ideas forge into creations. |
| `s11` | `50.80–53.10` | `1.951s` | 新录 | 踏浪而行，从未停步。 | Ride the swell, never stopping. |
| `s13` | `55.00–58.60` | `3.481s` | 新录 | 巨鲸浮现的那一天，整片海都在沸腾。 | The day the leviathan rises, the whole sea boils. |
| `s15` | `67.50–70.90` | `3.103s` | 复用旧 `s15` | 齿轮开始咬合，时间的形状浮现。 | Gears begin to mesh and the shape of time emerges. |
| `s17` | `72.80–76.60` | `3.669s` | 新录 | 当世界沉睡，刻度正一颗颗燃到天明。 | While the world sleeps, each mark burns bright till dawn. |
| `s18` | `79.80–83.20` | `3.266s` | 新录 | 穿过超维光网，硅基纪元已在前方展开。 | Through the hyper-web, the silicon era unfolds ahead. |
| `s19` | `85.20–88.80` | `3.204s` | 新录 | 黎明立起纪念碑，账单与星图留存此年。 | Dawn lights the monument; ledger and star map remain. |

---

## 3. 常用操作命令

### 3.1 BGM 转码与 True-Peak 压限（一键复核）

> 现役 `assets/audio/bgm.mp3` 已用 `python3.12` + `scipy` 在 **`67.25–70.47s`** 结冰窗叠加 2 阶零相位 `380Hz` 高通与 `-7dB` duck（`150ms` cosine 淡入淡出），再经 Limiter 输出 **`44.1kHz / 192kbps`**（实测 **`-14.10 LUFS` / `-1.60 dBTP`**）。纯 ffmpeg 标准化与复核命令如下：

```bash
# 基础标准化转码（无结冰窗滤波，仅响度标准化与 True-Peak 压限）
ffmpeg -y \
  -i "assets/audio/AGI Dawn.m4a" \
  -af "loudnorm=I=-14.0:TP=-1.8:LRA=6,alimiter=limit=-1.85dB:attack=5:release=50:level=disabled" \
  -codec:a libmp3lame -b:a 192k -ar 44100 \
  "assets/audio/bgm.mp3"

# 响度与真峰值复核（目标 I ≈ -14.0 LUFS，TP ≤ -1.5 dBTP）
ffmpeg -i "assets/audio/bgm.mp3" \
  -af ebur128=peak=true -f null - 2>&1 | tail -n 14
```

### 3.2 增量重录英文语音（以 `data/subtitles.json` 为唯一真相源）

```bash
# 仅检查缺失/变更项（不消耗额度）
python3.12 tools/gen_voice_v2.py --lang en --dry-run

# 增量生成缺失或台词变更的英文 mp3，自动更新 manifest.json
python3.12 tools/gen_voice_v2.py --lang en

# 强制重录指定单条（例：s00）
python3.12 tools/gen_voice_v2.py --lang en --cue s00 --force
```

### 3.3 轻量双门禁 QA 校验

```bash
# 门禁一：秒级零浏览器静态校验（对齐、窗口余量、禁词、BGM TP、只读校验、语法、防泄露）
python3.12 tools/qa_static.py

# 门禁二：精简 Playwright 冒烟 + 8 张核心关键帧（+ 序幕/三门 sanity 与海报导出）
node tools/v8_verify.mjs
```

---

## 4. URL 参数与快捷键

| URL 参数 | 说明 |
| --- | --- |
| `?clean=1` | **纯净录屏模式**：强制隐藏全部按钮与进度条，仅保留画面与字幕（兼快捷键 `H`） |
| `?mode=interactive` | **隐藏入口**：启用互动探索模式与轻谜题 UI（默认纯影院连播，顶栏按钮已隐藏、`M` 键已禁用） |
| `?lang=en` / `?lang=zh` | 切换中英文界面、字幕与单位（现阶段双语均直放英音） |
| `?currency=USD` / `?currency=CNY` | 币种切换（默认 `CNY`，金额取整并随 `¥ / $` 全量换算） |
| `?ratio=9:16` / `?portrait=1` | 9:16 竖屏安全区裁剪模式 |

| 快捷键 | 功能 |
| --- | --- |
| `Space` | 播放 / 暂停（播放中鼠标静置 **2s** 自动平滑淡出顶栏与进度条，移动复现） |
| `H` | 切换纯净录屏模式（隐藏全部 HUD，保留画面与字幕） |
| `V` / `B` | 语音旁白 / 背景音乐 独立开关 |
| `C` | 人民币 `¥` ↔ 美元 `$` |
| `L` | 中文 ↔ English |
| `N` / `←` / `→` | 下一章 / 快退 5s / 快进 5s |

> **已禁用/隐藏**：`U` 键与顶栏「通用/本人旁白」开关已停用（仅保留 `audio.js` `zh` 槽位与未来扩展接口）；`M` 键与顶栏「影院/互动」开关已隐藏。
