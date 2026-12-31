# V5 导演级重构蓝图 · 《token-yearbook》2026

> 本文件为 V5 隔夜全量升级的唯一真相契约（Single Source of Truth）。所有 Sub-Agent 必须严格遵守本章时间轴、像素锚点、数据事实与性能红线。

## 0. 全局硬性铁律

1. **16:9 横屏电影画幅（1920×1080 逻辑像素）**：聚焦桌面电影体验，禁止新增或修改 `#stage.is-portrait` 逻辑。
2. **GLSL 零 NaN 红线**：全项目严禁 `pow(x, y)` 接收可能 `<= 0` 的底数（一律 `pow(max(x, 1e-4), y)`）；`exp(-pow(a, 2.0))` 改为 `exp(-(a) * (a))`。
3. **确定性红线**：`src/` 下除 `src/core/` 外严禁 `Math.random` / `Date.now` / `performance.now`；随机统一用 `mulberry32(seed)`。
4. **单浏览器红线**：Sub-Agent 内严禁启动无头浏览器，仅运行 `/opt/homebrew/bin/node --check <file>`；审片与截图由主 Agent 串行调度单实例 Metal Chromium。
5. **零报幕 / 单位规范**：严禁出现「第一幕 / Act 1 / 口径」等词；中文一律 `亿 / 万`（禁 `B`），英文一律 `B / M / K`（禁 `亿`）。
6. **总时长收紧至 `112.5s`（45 小节 @ 96 BPM，较 150s 精简 25%）**：砍掉冗长缓存说教，把黄金镜头留给**光谱光环、逐个 3D 项目星系巡航、冲浪彩色巨浪+无缝巨鲸+最右侧 11.19 高峰、精密机械表与数字破碎、黎明纪念碑与双海报**。

---

## 1. V5 统一时间轴（`DURATION = 112.5s`）

| # | 章节 ID | 全局区间 | 时长 | 谜题 `puzzleStart` / `solveAt`（章内秒） | 鹈鹕载具 `vehicle` | 3D 立体数字 / 破碎 VFX | Match Cut 输出窗（章内最后 1.5s） |
|---|---|---|---|---|---|---|---|
| 0 | `prologue` | `0.0 – 12.5s` | `12.5s` | `null / null` | `bicycle`（解剖重塑，零人手臂） | `126.8亿 / 12.68B` 微距斜切 → 0.14× 升格 → **碎裂成金光碎片吸入前轮** | MC0 (`11.0–12.5s`): 前轮 `(960,540) r=335px` → 螺旋吸积流 → 黑洞视界 `r=250px` |
| 1 | `blackhole` | `12.5 – 30.0s` | `17.5s` | `10.5 / 13.5` | `singularity-skiff`（奇点反重力滑梭） | **无巨型缓存数字！** 仅右下角克制脚注 `91.29% / 未覆盖≠0`；核心主角：**发光融合的多色模型光谱光环（Aurora Plasma Spectral Halos）** | MC1 (`28.5–30.0s`): 双核像素对齐 `(800,565) r≈225` 暖金旋涡 + `(1120,475) r≈160` 冷紫青旋涡 |
| 2 | `galaxy` | `30.0 – 57.5s` | `27.5s` | `21.2 / 24.2` | `astral-starboard`（星盘光帆滑板） | **10 座真实相对位置 3D 项目小星系**（半径按 Token 消耗缩放）+ **逐个轨道巡航运镜** + `¥40,216 / $5,999` **碎裂为星尘** | MC2 (`56.0–57.5s`): 潮汐尾 `y=430+0.00034*(x-960)²` 液化为翡翠青极光海浪脊 |
| 3 | `ocean` | `57.5 – 80.0s` | `22.5s` | `16.5 / 19.2` | `surfboard`（**真冲浪**，后弯鸟踝 + 展翼平衡） | **多色涌起巨浪场** + **无缝连续躯体座头鲸** + `258` / `122` / `2.76亿`（**碎裂为海雾金尘**）+ **显式右摇镜头展示 11.19 最右侧高峰** | MC3 (`78.5–80.0s`): 镜面水波 `(960,540) r=150px` 结冰为玑镂银表盘 |
| 4 | `clockwork` | `80.0 – 97.5s` | `17.5s` | `11.8 / 14.6` | `quantum-glider`（黄铜机械翼架） | `17.0万 / 170K` + `5,176`（**内向碎裂吸入红宝石星芒**），附 `22:00 / 33.8%` 副盘角标（不重复 `126.8亿`） | MC4 (`96.0–97.5s`): 红宝石中心 `(960,540)` 四向星芒 → 4D 超立方体黎明地平线 |
| 5 | `agi` | `97.5 – 112.5s` | `15.0s` | `null / null` | `bicycle`（量子光环自行车，首尾呼应） | 超立方体穿越 → 黎明 `126.8亿 / 12.68B` 纪念碑与新鹈鹕同框 → 深夜展厅双海报（`9.2–15.0s`，保留 1600×2200 PNG 导出） | 片尾收束 |

---

## 2. 核心视觉升级契约

### 2.1 `src/shared/hero-numerals.js`（新增破碎模式）
- 保持 `createHeroNumeral(text, opts)` / `heroSpeedRamp()` 全部原有参数与行为 100% 兼容。
- `update(t, options)` 新增可选参数：
  - `shatter`: `0..1`（`0`=完整雕塑，`0.05..0.35`=裂纹爆发/微振分离，`0.35..1.0`=碎片携旋转角动量飞散并在断面泛炽热金/青辉光）。
  - `shatterMode`: `'burst'`（向外爆炸飞散，默认）| `'implode'`（向中心或目标点吸入聚集，适合转场前吸入车轮/红宝石！）| `'drift'`（失重缓慢浮游，适合升格慢动作）。
  - `shatterDir`: `[dx, dy, dz]`（可选定向风矢量，用于把碎片吹向前轮或星尘尾）。
- 实现约束：预构建确定性分片三角面/簇（禁止在 `update()` 中分配 `BufferGeometry` 或对象！），使用 `mulberry32(seed)` 固定种子，裂纹边缘伴随辉光拉升但受 ACES 钳制防止死白爆屏。

### 2.2 `src/shared/pelican.js`（解剖级重构 + 5 大载具）
- **彻底删除人形手臂几何**（`humerusGeo`, `forearmGeo`, `elbowBallGeo`, `handGeo`, `armUpper`, `armFore`）。
- **连续有机放样躯干→S颈→颅骨→喙**：参考 `pelican-multiverse-3track`（MIT）与 `The-Pelican-Test`（MIT）解剖比例，单放样无接缝；一体下弯喙钩（非圆锥硬拼）；**半透明暖橘透光喉囊**（`onBeforeCompile` 轻量化背光 SSS）；7 根叠压扇形尾羽；**二段铰链真鸟翼**（`innerWing` + `outerWing` 相位滞后 0.65 rad 扑翼与 V 形上反角）。
- **新增 `setVehicle(mode)` 与 `opts.vehicle`**，支持：`'bicycle'`, `'singularity-skiff'`, `'astral-starboard'`, `'surfboard'`, `'quantum-glider'`；支持腿部 `bendDir`（骑行 `+1` 前屈 / 冲浪站立 `-1` 真实鸟类后弯踝关节 / 滑翔 `feetOff` 收腿）。
- **完整保留外部兼容 API**：`rig.group`, `rig.pivot`, `rig.trail`, `rig.rigSpec`, `rig.stage`, `rig.pedals`, `rig.setStage()`, `rig.setBlend()`, `rig.update(t, opts)`, `rig.dispose()`，及对象名 `PelicanBike`, `PelicanBird`, `QuantumTrail`。

### 2.3 黑洞 → 星系（MC1）零跳变像素咬合契约
- **blackhole.js** 结尾（章内 `t ∈ [15.5, 17.5]`）与 **galaxy.js** 开头（章内 `t = 0.0`）**必须像素级对齐**：
  - 左侧宿主星系：中心 `(800, 565)` px，视觉外径 `r ≈ 225px`，色温为**暖金白核心 + 蓝金旋臂**（偏暖，不再是黑洞大圆盘生硬叠加蓝环）。
  - 右侧伴星系：中心 `(1120, 475)` px，视觉外径 `r ≈ 160px`，色温为**冷紫青核心 + 淡玫粉尘埃带**。
  - 倾角一致（两星系轴线 `-15.7°`），连接桥为柔和淡金紫星流。
  - **blackhole.js** 在 `t=15.0→17.0` 期间逐步淡出黑洞暗核、抬升宿主星系暖金核与柔和旋臂亮度，并在 `t=16.0` 进入 MC1 前精准贴合上述位置与比例；**galaxy.js** 在 `t=0` 时鹈鹕位于画外（`t >= 0.8s` 才从前景暗空优雅划入），消除突变闪现！

### 2.4 真实数据基准（`data/yearbook.json`）
- 年度总 Token：`126.8亿` / `12.68B`（Calls `17.0万` / `170K`，Sessions `5,176`）
- 活跃日 / 连击：`258` 天 / `122` 天（`08.28–12.27`）
- 7 月：`0`（澄澈镜面无波静默窗）
- 关键日峰值：
  - `2026-11-19`：最高 Token 日 `519,659,579`（`2.76亿` / `276M`），`3,700` 次调用
  - `2026-11-09`：最高 Calls 日 `4,387` 次调用，`459,993,878` Token
  - `2026-12-19`：**最右侧 12 月高峰** `330,017,685`（`2.76亿` / `330M`），`3,700` 次调用
- 刊例价折算：`¥40,216` / `$5,999`
- Top 10 真实项目（3D 相对小星系，大小按 `log`/幂律缩放）：
  1. `nebula-studio` (`13.3亿`)
  2. `quant-lab` (`11.3亿`)
  3. `aurora-notes` (`2.73亿`)
  4. `pixel-forge` (`1.66亿`)
  5. `memory-plugin` (`1.53亿`)
  6. `lingua-tutor` (`1.49亿`)
  7. `travel-atlas` (`1.38亿`)
  8. `home-dashboard` (`1.30亿`)
  9. `podcast-studio` (`0.84亿`)
  10. `云端 Agent` (`0.57亿`)
- 技能星桥：`solo_agent` (`28.5亿`)
- Top 真实模型（黑洞发光融合光谱光环，占比来自 `yearbook.json` 详单份额）：
  - DeepSeek V4.1 Flash (`28.17%`), Gemini 3.8 Flash High (`18.25%`), Step-5 Preview (`11.88%`), GLM-4.7 (`6.78%`), Step-3.5-Flash (`4.29%`), Hy4 Preview (`4.20%`), GLM-5.3-Flash (`3.54%`), Qwen Coder (`2.87%`), Gemini 3 Flash (`2.72%`), Gemini 4 Hydrogen (`3.49%` 合计).

---

## 3. Sub-Agent 独占文件边界

| Agent | 独占文件 |
|---|---|
| `hero-shatter-v5` | `src/shared/hero-numerals.js` |
| `pelican-v5` | `src/shared/pelican.js` |
| `prologue-v5` | `src/scenes/prologue.js` |
| `blackhole-v5` | `src/scenes/blackhole.js` |
| `galaxy-v5` | `src/scenes/galaxy.js` |
| `ocean-v5` | `src/scenes/ocean.js` |
| `cw-agi-v5` | `src/scenes/clockwork.js`, `src/scenes/agi.js` |
| `mc-v5` | `src/core/transition.js` |
| Main Agent | `docs/V5-DIRECTOR-PLAN.md`, `THIRD_PARTY_NOTICES.md`, `src/core/timeline.js`, `src/core/audio.js`, `src/core/engine.js`, `data/subtitles.json`, `assets/audio/manifest.json`, `tools/qa_capture.mjs` |
