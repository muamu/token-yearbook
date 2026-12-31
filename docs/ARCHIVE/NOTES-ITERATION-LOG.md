# NOTES · 工程实现与迭代记录

## 0.0 V4 导演级重构记录（2026-12-25 通宵无人值守精修）

**目标**：逐条解决全部画面/运镜/穿模/黑圈痛点，全力专注 **16:9 横屏电影画幅（禁止新增手机端竖屏适配工作）**，引入程序化 **3D 立体数字 + 升格慢动作镜头（Speed-Ramp）**，全面重做五组 Match Cut 匹配剪辑。设计契约见 `docs/V4-DIRECTOR-PLAN.md`，可视化总结报告见 `reports/v4_unattended_report_20261225.html`。

- **分辨率溢出 BUG 修复**：根治 `src/core/engine.js` 横屏模式下 `#stage` 与 `#ui-root` 双重缩放（`s*s`）导致 `1280×720` 缩成左上角、`2560×1440` 严重溢出的致命问题（统一将 `--ui-scale` 固定为 `'1'`）；`styles.css` 中 `#viewport` 改为 `position: fixed; inset: 0;`。
- **黑圈 BUG 彻底根治 + 鹈鹕雕塑重塑（`src/shared/pelican.js`）**：定位真凶为车灯光锥 `BEAM_FRAGMENT` 在底边 `vAlong == 1.0` 时执行 `pow(0.0, 1.9)`，Metal/ANGLE 下产生 NaN 混入 `AdditiveBlending` HDR 目标，形成半径 0.72 的 40 段黑色虚线圆圈；修复全项目所有着色器 `pow(max(..., 1e-4), ...)` 与 `exp(-(x)*(x))`。同时重塑舟形胸背、胸羽领簇、优雅 S 颈、虹膜眼睑、琥珀蜜橙喙与饱满喉囊、肩覆羽护盖、酒红燕尾围巾及复古酒红×香槟铜单车质感，并按 `RIG_SPEC` 1:1 升级 `createPelicanSVGMarkup()`。
- **新增 3D 立体电影数字组件（`src/shared/hero-numerals.js`）**：纯程序化 `ExtrudeGeometry` 倒角字形（支持 `0-9 . , % ¥ $ B M K 亿 万`），双材质（珍珠象牙面 + 18K 香槟金拉丝侧面 + 微光边缘丝），内置确定性径向圆形软散景金尘与 `heroSpeedRamp` 升格曲线；经两轮审片压低默认自发光上限与增加淡出 `depthWrite` 控制，消除所有白爆糊光与灰壳感。
- **开场重合 & 升格重构（`src/scenes/prologue.js`）**：移除错位平面 SVG，改为真实 3D 鹈鹕从 `t=0` 全程在场（新增 `uBlueprint` 铜版蓝图着色 → 全息 → 实体无缝 morph），并每帧用 `localToWorld` + `project(camera)` 将 9 个骨骼标注点实时投影至 SVG（修复 `findNear` 误命中 `BreastRuff` Mesh 导致 4 个标签掉回地板的根因，实现 0px 漂移）；新增贴「2」倒角斜棱掠过 → `0.14×` 升格慢动作揭示 3D `126.8亿 / 12.68B`；MC0 锚点替换为真实 24 辐条 3D 前轮（精确投影 `(960,540) r=335.0px`）。
- **海洋章彻底重生（`src/scenes/ocean.js`）**：**零雨丝、零风暴闪电、零悬空断桥/桥墩、零丑柱子/方尖碑**。重建为深邃午夜宝石靛蓝月下极光银河镜面海；新增「**浮光年历浪带**」（280 段连续水晶光带 + 7 月澄澈镜面缺口 + 11.19 金色星潮喷泉，去掉白爆与重复副标）；座头鲸改为 C² 抛物线跃海 + 顶点切线严格对齐 + 最高点 `0.18×` 升格侧翻环拍；接入 3D `258` / `122`（错开鹈鹕防重叠）/ `2.76亿`（`276M`）。
- **黑洞与星系升级（`src/scenes/blackhole.js` / `src/scenes/galaxy.js`）**：黑洞接入 3D `91.29%` / `97.2亿`（`13.14B`）升格斜切拉远，柔化宿主星系暗尘带，光谱冠增强品牌标签可读性；星系彻底根治「黑墨水死黑尘埃带」双重真凶（GLSL `exp(-pow)` NaN + 纯黑硬边），重排前景英雄尺度鹈鹕飞越星桥，接入 3D `¥40,216 / $5,999`。
- **钟表机械修复与 AGI 纪念碑（`src/scenes/clockwork.js` / `src/scenes/agi.js`）**：钟表彻底修复桥板/齿轮悬空与粗铜墩，主夹板升级鱼鳞纹 Perlage + 微雕同心槽，新增 `_addSteppedPillar` 阶梯抛光钢柱与贯通钢轴（齿顶圆间隙 `>= 0.40`），加入 3D `17.0万` / `5,176` / `126.8亿` 与三巨轮落锁升格金屑；AGI 新增暗曜石 + 18K 香槟金阶梯基座 3D `126.8亿` 黎明纪念碑，经复拍调光后 `05b` 近白像素从 `7.36%` 降至 `1.05%`。
- **五组 Match Cut 电影级重做（`src/core/transition.js`）**：清零全部 `exp(-pow(...))`；MC0 改为 24 根辐条对数螺旋相对论拖曳（精确法向宽度缩放 `inversesqrt(1+K²)`，告别相机光圈叶片）；MC1 升级 3D 分层 ∞ 星桥与双环星暴涟漪；MC2 改为液态月光丝绸沉降；MC3 加入冰晶→玑镂银纹→12 时标点亮→蓝钢针咔哒归位仪式；MC4 升级真正 3D/4D 透视旋转双层超立方体（彻底消除死白方块）。
- **V4 最终验收**：`qa_static.py` 19 JS **0 failures / 0 warnings**；`qa_capture.mjs v4_r2`（纯 16:9 横屏，96 帧 + 7 海报 + 封面）**0 console/warning/page/HTTP 错误**；`qa_functional.mjs` **27 / 27 PASS**（Metal 实时 FPS：`ocean 61 / blackhole 60 / galaxy 59 / clockwork_reveal 60`）；全片 97 帧亮度扫描最高近白像素仅 `1.43%`（`00z_mc0_2_u50.png`）。

## 0. V3 导演版重构记录（2026-12-25）

**目标**：从 V2「功能完整」升级到「每一帧都值得暂停截图」。统一美术为「天文台铜版画 × IMAX 深空实拍」：深空墨蓝底、克制体积光、细光线语言（谱线/旋臂丝/腹褶/日内瓦纹/星芒）、香槟金+离子青+紫水晶+Hα 玫红。完整蓝图见 `docs/V3-DIRECTION.md`，独立审片与修丁见 `docs/V3-REVIEW.md`。

- **并行分工（9 个角色，各自独占文件）**：`bh-v3`(blackhole.js)、`gx-v3`(galaxy.js)、`oc-v3`(ocean.js)、`cw-v3`(clockwork.js)、`pro-v3`(prologue.js)、`agi-v3`(agi.js)、`pel-v3`(pelican.js)、`mc-v3`(transition.js + `tools/probe_transition.html`)、`review-v3`(只读审片)。主 Agent 负责蓝图、锚点契约定稿、`engine.js`/`probe.html` 联调、整机 capture/functional、竖屏与封面修丁、文档。中途一次 429 频率限制打断了 gx/cw/oc/review；解除后恢复收口（cw/gx/oc 均已核对无 blocker；AGI 在中断前已交完整终报）。
- **黑洞章**：保留并升级 Schwarzschild 测地线光追（白金内缘→香槟金→琥珀橙→暗红 + 5 条细同心轨道丝、开普勒热斑）；1.2–3.6s 大拉远（focal 2400→4200 的变焦推拉感）把阴影 250→46px，露出宿主星系（2 主 2 副旋臂、金橙核球、暗尘带、Hα 玫红结、细喷流）；9 组模型各 3–5 根细谱线（顶点着色器实时椭圆轨道）+ 5 根物理谱线刻度尺组成「光谱冠」；伴星系（青紫）被星桥牵入；终场双核移至 `(800,565)/(1120,475)`，实测宿主可见半径 206px（含晕≈215）、伴 146–162px。远场光线步长/缩放调优后 60fps。
- **星系章**：重构为暗底粒子/丝线双星系（宿主金白核+蓝白旋臂，伴星系青紫反向旋臂），S 形潮汐桥、双极细喷流、外潮汐尾；17.5–19.9s 改为五波段滤镜轮（各 0.48s）：可见光→紫外→红外→射电（中性氢青绿盘+磁力线）→X 射线（热气泡+高能点源），右上铭牌中英双语；账单/标签/三星谜题逻辑保留；结尾星流弧 + 闭环 `(760,490) r≈140` 交 MC2。初版严重过曝+大光环，经 r1→r7 多轮减法：Bloom 0.2–0.28、thr≥0.98、移除 halo tori/巨型透镜弧、压暗喷流/尘埃。
- **海洋章**：鲸鱼从「透明网格飞艇」重写为 15.8m 真实座头鲸（q∈[0,1] 头→尾剖面，喉腹 16 道褶沟、长胸鳍、缺刻尾鳍、眼/口线/藤壶、湿润 SSS/边缘光），顶点着色器行波游动 + 尾柄/胸鳍滞后；镜头改为 MC2 锚点→贴海 FPV→极光天桥→风暴俯冲→右前低机位出水→3/4 绕鲸→高位俯冲/入水→水面缓游→顶视镜面；破浪水花（水片+弹道水滴+泡沫环+水雾）与三圈谜题保留。收口时主 Agent 修复：水面结尾「星芒」误用 `floor(xz*1.5)` 整格着色 → 满屏半透明方块，改为抖动圆盘点精灵；`lateHide` 25.45→25.02、天桥同步、`obStormAmt` 24.2–24.85 淡出，26s 顶视前无柱体/方尖碑入镜。
- **钟表章**：重做为高级制表机芯：喷砂深靛主夹板、日内瓦纹铑桥板、5N 玫瑰金轮系、蓝钢螺钉/指针、金托红宝石、6 点位陀飞轮+阿基米德游丝、月相/动力储存；镜头 0–0.5s 正面表盘锚点（r=150）→穿镜微距→三巨轮落位→环拍中景（`17.0万/5,176/126.8亿`）→双相位轮谜题→加速→顶视→红宝石四向星芒 ±430px。竖屏 9:16 下主 Agent 追加 `#stage.is-portrait` 规则：谜题横幅 568px 竖排（top 792）、caption 上移 196px，三按钮/文案完整落入安全区。
- **开场/终章/鹈鹕**：prologue 改为铜版蓝图微距→全息环台（3/4 环绕）→点火破壁（去白爆、修天空穹顶遮挡导致的黑剪影、去底部撕裂片）→数据拱门→滚轮→静帧级轮圈锚点（实测峰 r=335/316/194/119，中心 (959.5,539.5)）；AGI 0–1.2s 锁定星芒+嵌套方框（外 280/内 140，45°）+地平线 y≈648，1.3s 起穿越无大填充三角面，8.5s 量子鹈鹕近景实测 564px 宽，画廊/海报/下载保留；pelican.js 升级踏频反相躯干/头稳/二阶阻尼喙囊/三段 IK 翅/9 波数围巾/脚踝随曲柄/链条飞轮/眨眼/三阶段材质，保持 API 不变。
- **五组 Match Cut（transition.js 重写）**：MC0 轮辐弯曲 → 光子环；MC1 双涡旋→伯努利 ∞ 星桥；MC2 潮汐尾星尘→青白浪脊/透视海面；MC3 涟漪结冰→表盘→表圈扩张穿镜；MC4 星芒→45° 旋转分裂→嵌套方框/神经光丝→黎明地平线。包络 `vis=smoothstep(0,0.08,u)·(1−smoothstep(0.92,1,u))`，u=0/1 完全透明；`premultipliedAlpha:true` 修正淡入发黑；5 mode 单 pass 16.7–16.8ms。引擎 `warp` 在 u≥0.5 提前同步切换交互模式的场景根 DOM，并为暂停态 `transition.render` 补传 mode。
- **联调修丁**：`tools/probe.html` ctx 补 `biStack`；`tools/qa_capture.mjs` 镜头表升级为 V3（94 横 + 28 竖，含 5 组 MC 的 a/b/c 三帧、五波段、多语言/币种、锚点帧），封面强制 `currency:'CNY'`；`tools/qa_functional.mjs` 解锁音声等待改为 `waitForFunction(audio.unlocked, 5s)`（无头首帧编译时 AudioContext.resume 可到 ~0.7s，原固定 600ms 会偶发误报）；新增 `tools/v3_frames.mjs` 连续帧复核脚本。
- **独立审片与收口修丁（`review-v3` → 主 Agent）**：审片给分 prologue 9.0 / galaxy 9.0 / clockwork 9.0 / agi 8.5 / blackhole 7.8 / ocean 7.5，五组 MC 7.8–8.8；Blocker 为鲸鳍平板、竖屏 p22/p24 裁切、MC3/MC0 末端尺寸跳变、黑洞双星系细节。修丁：① `clockwork.js` 竖屏谜题横幅 568px 竖排 + caption 上移；② `agi.js` 竖屏 `xc*=0.16`、`wPx*0.49`，鹈鹕完整入 608px 安全带；③ **引擎转场契约修正**：u≥0.5 时入镜章节冻结在 local-0 锚点（`warp` / `inCinemaWarp` / `setTime` 三处），转场自身承载全部形变、u≥0.92 淡出直接露真实首帧，彻底消除“抢跑 1.2s 再跳回 local 0”；MC3 `dialS` 改单次表圈呼吸 `1+0.85·sin(π·expT)^1.6`（峰值≈1.85×，u=1 精确回 r=150）；④ 鲸胸鳍着色改斑驳灰白锡色（`sss 0.22 / rim 0.52 / gloss 64`），03k 的青色半透明板经核实为 7 月镜面零区数据板；⑤ 封面 `currency:'CNY'`。完整记录见 `docs/V3-REVIEW.md`，转场连续性抽帧见 `screenshots/v3_mc/seq_mc3/`。
- **V3 最终验收**：`qa_static.py` 18 JS 0 failures / 0 warnings；`qa_capture.mjs final` 94+28 帧 + 7 海报 + cover，**0 console / 0 warning / 0 pageerror / 0 bad response**；`qa_functional.mjs` **27/27**（FPS 60/60/58/60）；PIL 亮度扫描全片最高均值 87/255、近白像素最高 0.3%。

---

## 1. V2 导演级重构记录（2026-12-24 晚 – 12-25）

- **全新剧集顺序与无报幕**：`timeline.js` 改为 `prologue(0–15) → blackhole(15–42.5) → galaxy(42.5–70) → ocean(70–97.5) → clockwork(97.5–122.5) → agi(122.5–150)`，总长 150s（BPM 96，小节对齐）。删除所有可见「第几幕 / ACT N / Chapter N / Prologue / 序幕」报幕文字（QA 用 TreeWalker 遍历可见文本节点断言）。
- **5 组 Match Cut 替换虫洞隧道**：`transition.js` 类名保留 `TransitionTunnel`，内部使用独立透明 WebGL Canvas `#match-cut-canvas`（预乘 alpha 自定义混合、5 个 `uMode` 片元分支：车轮→黑洞、吸积椭圆→旋臂、星云尾→浪脊、涟漪→表盘、星芒→光网）。引擎在 `[ch.end-1.5, ch.end]` 渲染叠层并在 `u>=0.5` 切换场景实例。
  - **层序修正**：`#match-cut-canvas` 插入到 `#ui-root` 内部、`#scene-overlays`（`z-index:1`）之后、`#global-hud`（`z-index:20`）之前（`z-index:5`），既遮住正在切换的场景 DOM 卡片，又保留全局顶栏与底部字幕。
- **居中主体与上下双语**：废除左上角固定面板，核心大数字与标题居中（9:16 竖屏安全区 `x∈[700,1220]`，`y∈[200,915]`；竖屏以 `s = vh/1080` 中心裁切逻辑宽度 608px，HUD 用 `--vis-x`/`--vis-w` 约束）。`src/shared/typo.js` 提供 `biStack`（中文上大行粗、英文下小行宽字距 72% 不透明）。
- **机械滚轮数字 + 哒哒声**：`src/shared/odometer.js` `createOdometer` + `audio.js` `playOdoTick(speed01, intensity01)`（LCG 噪声 bandpass，间隔随速度 19–52ms）与 `playOdoLock`（`sfx/odo_lock.mp3`）。仅 `dt>0` 发声，QA `setTime` 静音确定性。注意：`prologue.js` 内部对滚轮列位移有本地覆写，已验证定格准确，不要删。
- **账单与币种切换**：`tools/build_billing.py` 生成 `data/billing.json`（汇率 `6.704`；刊例价总价值 `totalCny=40215.55` / `totalUsd=5998.74`；10 源明细与 工作区 Agent 估算分列；免费模型名义等价单列；原记录局部费用 `recordedCost`）。`engine.js` 支持 `?currency=`、`localStorage.ty_currency`、`C` 键、HUD `#btn-currency` 与 `ctx.currency / ctx.formatCost`。`exportPoster(kind, lang, opts)` 与 `index.html` 的 `__FILM__.exportPoster` 均透传 `opts`（含 `currency` 与 `billing`），`agi.js` 监听币种变化重绘画廊预览 canvas。提供 `src/shared/billing-fallback.js` 供纯函数海报兜底。
- **语音双轨与中文音色纠偏**：
  - `audio.js` 支持 `voiceMode: 'generic' | 'personal'`（`setVoiceMode`、HUD `#btn-voicemode`、`U` 键、`?voiceMode=`），缓冲字典键映射 `zh / en / personal_zh / personal_en`，4 路预载各 3 并发；字幕按当前 `voiceMode` 选 `cue.generic` 或 `cue.personal`。
  - 因 Free 套餐限制与英文音色中文口音问题，中文改用 `edge-tts`（`zh-CN-XiaoxiaoNeural`，`rate=+18%`）→ ElevenLabs STS（`eleven_multilingual_sts_v2` → Sarah `EXAVITQu4vr4xnSDxMaL`）管线（`tools/gen_voice_v2.py`，数据文案 `tools/narration_script.json`），英文用 Sarah 原生 TTS。额度熔断线：剩余字符 `< 3000` 停跑。`s09` personal 中文轨语音固定念「人民币约一万六千元」（字幕标注双币），属个人中文发片轨设定。
- **V2 收官验收结果**：`qa_static.py` 18 JS 0 failures/0 warnings；`qa_capture.mjs final` 输出 60 张 16:9 + cover + 7 张海报 + 21 张 9:16，0 console/0 page/0 HTTP 错误；`qa_functional.mjs` **27/27 通过**（0 engine/console/page 错误），Metal 帧率 60/58/55/59 fps。
- **收官视觉检查修正**：英文 16:9 顶栏右侧三个播放控制按钮原先被英文长按钮挤出屏幕（`right` 达 1929–2005px），在 `styles.css` 加入 `html:has(#btn-en.active) #stage:not(.is-portrait)` 紧凑规则后最右按钮稳定为 1896px（与中文一致），不碰竖屏布局；`screenshots/final/` 与 `posters/` 中 V1 残留旧图已移入 `screenshots/v1_archive/`。

---

## 1. 渲染架构

- **纯 ES Modules + importmap**：`index.html` 用 `<script type="importmap">` 把 `three` 指向 `./vendor/three/three.module.js`，无打包器、无网络依赖。
- **逻辑舞台 1920×1080**：`#stage` 固定逻辑尺寸，外层按视口比例写 `--ui-scale`；HUD、场景 DOM、字幕都用同一套逻辑像素，截图与实机一致。
- **确定性动画**：所有场景动画都是本地时间 `t` 的纯函数（无 `Math.random`、无 `Date.now`），因此支持 `window.__FILM__.setTime(T, opts)` 逐帧 QA 定位与复现；随机分布统一使用 `mulberry32(seed)`。
- **后期链路**：`makeComposer()` 构建 `HalfFloat + 4×MSAA` HDR RenderTarget → `RenderPass` → `UnrealBloomPass` →（可选自定义 Pass）→ `OutputPass`（ACES 色调映射）。黑场场景统一 `toneMappingExposure = 0.82`，泛光阈值 `0.9` 左右，保证深空对比与金属高光层次。
- **黑瞳引力透镜**：`blackhole.js` 自写 `LensShaderPass` 屏幕空间透镜 + 光子环；`transition.js` 自写 64 层六边形折叠门框 + 9000 条 GPU 星轨。
- **鹈鹕车手**：`src/shared/pelican.js` 单套绑定三阶段（lowpoly 线框 / PBR 金属 / quantum 量子光流），`setBlend({lowpoly,pbr,quantum})` 实时混合材质、边线、光晕与拖尾；`update(t, opts)` 驱动踩踏 IK、翅膀、围巾、车灯。

## 2. 播放引擎状态机

- 相位：`normal → lock（互动解谜后 0.9s 蓄力）→ warp（1.5s 隧道，u=0.5 处白闪瞬间切换章节实例）`。
- 影院模式：每章最后 1.5s 自动进入隧道；谜题在 `solveAt` 自动完成。
- 互动模式：`puzzleStart` 后激活；闲置 >6s 自动 `hint` + 0.14× 慢动作；「自动穿越」按钮兜底。
- 场景按需动态 `import()` 并缓存，跨章后按需回收显存；音频使用 WebAudio 解码缓冲，BGM 循环，语音按字幕起点对齐并在语音期间把 BGM 压到 0.34。

## 3. 关键决策

| 问题 | 决策 |
|---|---|
| ElevenLabs Music API 返回 402（Free 套餐不支持） | 用 numpy/scipy 合成 150s / 96 BPM 电影感配乐 `assets/audio/bgm.mp3`（-14.0 LUFS）；播放器保留 `bgm_elevenlabs.mp3` 优先位，付费 Key 生成后改 `primaryPresent: true` 即可无缝切换 |
| 旁白窗口过紧（s08 中英时长超窗） | 精简文案并重生成，两条分别 1.738s / 1.641s，全部落在窗口内 |
| 字幕数字与格式化单位不一致 | 字幕 s10 中文改为「输出 1.02亿（推理已含在输出内）」，TTS 读作「一点零二亿」；s07 改为「单日 2.76亿 Token、3,700 次调用」 |
| 多场景 HDR 过曝（初版几乎所有 3D 章节泛光糊白） | 统一压低曝光与泛光（exposure 0.82 / threshold 0.9），逐场景削减发光体与点光；鹈鹕 PBR 材质改为珍珠冷白并降低环境贴图强度（RoomEnvironment 反射是糊白主因） |
| 星系奇点之门过曝、三角填充不透明 | 降低传送门着色器核心/隧道/环线亮度，三角填充改为低透明渐变 + 金色线框 |
| AGI 黎明太阳正对镜头导致鹈鹕消失 | 太阳移到画面右侧、缩小并降低天空光晕与地面金光，让量子鹈鹕在深蓝夜空与超立方体前清晰可读 |
| 海洋巨鲸破浪水柱糊白 | 水柱与传送门盘面亮度约减半，保留结构层次 |
| 无头截图与真实帧率不一致 | 无头 Chromium 默认 SwiftShader（~3fps）；QA 脚本统一加 `--use-angle=metal`，实测 M2 上 60/61/60 fps |
| `setTime` 后画面被暂停循环覆盖 | `setTime` 同步更新 `engine.localT`，并为转场隐藏状态加 `activeRootHidden` 标记，暂停循环不再用旧 localT 重绘 |
| 引擎 ctx 的 `lang` 只读导致星系 `setLang` 抛错 | 为 ctx 增加 setter；HUD 新增 `#hud-coverage` 元素；音频改用 manifest 标记避免对不存在的 BGM 发 HEAD 产生 404 |

## 4. 已知限制

- 英文界面下星图海报的月份/标签排版为英文缩写，字号略小于中文版，属设计取舍。
- 黑瞳章节片尾 1 秒的「虫洞坍缩」画面（`03e`）是刻意的高对比黑洞剪影 + 彩虹环，亮度较高但持续极短。
- 片尾海报下载使用 Canvas `toDataURL` + `<a download>`，在 Safari 上首次下载可能询问权限。
- 若替换 ElevenLabs 配乐，请保持总长 150.0s，以便与章节时间轴对齐（播放器会循环，但重击点会错位）。

## 5. 迭代过程摘要

1. 声学与数据事实：抽取 `data/yearbook.json`、18 条旁白脚本、ElevenLabs 旁白与 8 枚音效、本地合成 BGM。
2. 共享层：`visual-kit.js`、`pelican.js`（三阶段绑定 + SVG 线稿）。
3. 六个场景模块并行开发，接口遵循 `docs/CONTRACT.md`；全部通过独立探针渲染，零着色器错误。
4. 集成：`timeline.js` / `engine.js` / `audio.js` / `transition.js` / `hud.js` / `index.html`。
5. 视觉精修：三轮探针 + 两轮整机实拍，集中解决过曝、鹈鹕糊白、星系门、AGI 太阳、海洋水柱、转场隧道。
6. 功能验收：23/23 通过；静态检查 0 失败；整机实拍 0 错误。

## 6. 第二轮多 Agent 精修（恢复中断的子 Agent 记忆后）

通过恢复（`resume`）原会话存档，让最初负责各场景的子 Agent 在额度重置后继续精修各自文件，并各自用专属端口截图自检：

- **general-purpose-2（prologue.js / clockwork.js）**：英文大标题补全为两行 `THE COMPUTE SPECTACLE`；里程表精确停在 `126.8亿 / 12.68B`；金属相压暗中心辉光；谜题 A/B 缺口改亮琥珀/亮青粗弧并加 12 点目标弧与金色提示态；解谜后传送门露出金环刻度与旋转六边形结构（不再是米白圆饼）。
- **general-purpose-3（ocean.js）**：左侧/底部数据卡片按叙事互斥排班（KPI、7月真实0、120天连胜、11.19峰值各自只在对应段落出现），破浪/谜题段清空无关卡片；极光天桥加宽为发光桥面+柔光帘幕；点光改物理衰减消除白屏；7月以镜面断弧空窗表达；解谜三波纹增加悬停/点亮态与金色提示环；收尾为金环旋转水帘门。
- **general-purpose-4（blackhole.js）**：虫洞收尾由「大黑饼+粉白厚环」改为琥珀螺旋星轨汇聚+细金光子环+暗视界，DOM 面板保持可读；引力弹弓鹈鹕近心点位于暗空、带青金拖尾弧线；吸积盘白金→琥珀橙→深红多普勒层次；英文表头本地化（Input/Output/Cache）、`Uncovered ≠ 0` 不孤行；准星加暗衬底盘与 hint 动态引导线。
- **general-purpose-7（galaxy.js）**：旋臂收紧+核心辉光降 70%，加潮汐星流带；鹈鹕改走前景暗空航道不穿亮核；项目/技能标签加深色玻璃底片并重新排布 10 个锚点（实测 0 重叠）；全息风格改深青黑底+高饱和青/品红色散；极简金线增加多层几何与金鹈鹕剪影；奇点门改为 14,000 粒子三臂旋涡+金线三角。
- **general-purpose-8（agi.js）**：天空恢复深午夜靛蓝与紧凑地平线金环；超立方体移至左中景，意识光网细发丝+突触脉冲；量子鹈鹕不透明主体+金青轮廓光与背光环，主角时刻宽约 570px；片尾画廊为纯深夜展厅；星图海报月份标签与峰值牌、外圈来源引线不再重叠。

**本轮整机复验**：`qa_static.py` 0 失败；`qa_capture.mjs final` 35 帧+4 海报 0 错误；`qa_functional.mjs` 23/23 通过；M2 Metal 实测 60 / 60 / 60 fps。

---

## 7. V5 隔夜全量导演级重构（2026-12-25）

基于 V4 快照（`6d9950e`），通过 8 位并行专属 Sub-Agent 完成全片结构、角色、载具、运镜与着色器升级：

- **节奏重排与去冗（`150s → 112.5s`, 45 小节 @ 96 BPM）**：删除黑洞章节冗长缓存说教（仅保留右下角极简脚注 `缓存命中 91.29% · 未覆盖 ≠ 0`）与钟表章重复的第三次 `126.8亿`；保留 5 组几何 Match Cut 链并对齐全部字幕与旁白音频时间窗（`subtitles.json` / `manifest.json` / `audio.js`）。
- **解剖级真鹈鹕与 5 大可切换载具（`src/shared/pelican.js`）**：参考 `pelican-multiverse-3track`（MIT）、`The-Pelican-Test`（MIT）与已授权理念（`golden-pelican`，仅净室借鉴概念），见 `THIRD_PARTY_NOTICES.md`。彻底清除全部人形手臂几何（`humerusGeo` / `forearmGeo` / `elbowBallGeo` / `handGeo`），改为单放样无缝躯干→S 颈→颅骨→一体弯钩上喙 + 暖橘背光 SSS 喉囊 + 2.23m 翼展二段铰链真鸟翼 + 5 种载具（`bicycle` / `singularity-skiff` / `astral-starboard` / `surfboard` / `quantum-glider`）与鸟类后弯踝/收腿姿态。
- **GPU Voronoi 3D 数字破碎引擎（`src/shared/hero-numerals.js`）**：新增 `shatter` / `shatterMode`（`burst` / `implode` / `drift`） / `shatterDir` / `shatterTarget` / `shatterTint` 双轨零分配碎裂渲染，运用于序幕 `126.8亿`、星系 `¥40,216 / $5,999`、海洋 `2.76亿` 与钟表 `5,176`。
- **黑洞发光融合宝石光谱光环 + MC1 无缝咬合（`blackhole.js` + `transition.js`）**：双 Pass 3D 前后遮挡极光等离子光环，动态汇总 `yearbook.json` 真实模型占比（修正 Gemini 5 条记录合计为 `26.17%`），保色度抗白化压肩；`transition.js` 升级五次缓动包络并精准对齐双星系像素锚点 `(800,565) r≈225` 与 `(1120,475) r≈160`（倾角 `-15.7°`）。
- **10 座真实相对位置 3D 项目小星系巡航（`galaxy.js`）**：废除僵硬左右两列 2D 浮层与居中遮挡黑卡，按真实 Token 幂律缩放构建 10 座相对位置 3D 旋涡星系，配合 Catmull-Rom 滚转轨道逐个特写巡航与外缘暗雾标签。
- **海洋宝石多彩涌浪、无缝座头鲸、冲浪与 11.19 高峰（`ocean.js`）**：通过统一 `whaleWaveAt` + `whaleSlopeAt` 旋转 + `0.44m` 埋根彻底根治尾鳍/鳍肢分离（枢轴缝隙 `0.000000m`）；旧锯齿折线重构为 `NormalBlending` 深邃多彩宝石 3D 涌浪群；鹈鹕真冲浪带白沫尾迹；新增最右侧 `2026-12-19`（`2.76亿 / 3,700 次`）专属英雄镜头。
- **钟表内向碎裂与黎明终章（`clockwork.js` 17.5s + `agi.js` 15.0s）**：新增 `quantum-glider` 掠镜、`22:00 峰值 · 33.8% 夜间` 副盘角标与 `5,176` 内向碎裂吸星；`agi.js` 压制黎明高光并与新量子自行车鹈鹕构成首尾呼应，完整保留双海报 `1600×2200` PNG 导出。
- **R2 像素精修**：清除 `prologue.js` 喙尖错位灰三角光束 `headBeam`、抑制 `pelican.js` 白羽过曝并水滴化大腿羽套与贴实 `singularity-skiff` 脚掌、拉高 `blackhole.js` 宝石极光环饱和度、优化 `galaxy.js` 外缘标签与全景避让、把 `ocean.js` 发白冰山浪升级为深邃高饱和宝石海浪。

**V5 整机终验**：`qa_static.py` 19/19 JS 文件 **0 失败 / 0 警告**；`qa_capture.mjs v5_r2` **71/71 帧 0 错误**；`qa_functional.mjs` **27/27 通过**；M2 Metal 实测 **60 / 60 / 60 / 60 fps**。

---

## 8. V6 鹈鹕直用 Morph2Ghibli 与 3D 实时投影 SVG 渐绘开场（2026-12-26）

- **直接复用 `pelican-multiverse-3track` Track 1 的 `Morph2Ghibli` 鹈鹕与单车**（经用户确认授权 + MIT License，见 `THIRD_PARTY_NOTICES.md`）：
  - 在 `src/shared/pelican.js` 中用 `Morph2Ghibli` 完整造型替换原 V5 自绘鹈鹕：圆润 `LatheGeometry` 泪滴躯干、流畅 `CatmullRomCurve3` S 颈、复古皮革飞行员帽与黄铜护目镜、弯钩琥珀上喙与橙黄喉囊、三层雕刻羽翼（奶白覆羽 / 暖米次级飞羽 / 深灰蓝初级飞羽）、朱红飘逸围巾、清晰橙黄 2-bone IK 鸟腿与蹼足，以及带黄铜水壶与前后挡泥板的复古菱形单车；
  - 保留全部 5 种可切换载具（`bicycle` / `singularity-skiff` / `astral-starboard` / `surfboard` / `quantum-glider`）、`setBlend` 阶段融合、以及 MC0 前轮对齐锚点；新增 `rig.svgParts`、`rig.setInkOpacity()`、`rig.setEyesVisible()` 接口。
  - 在 `pbr` 阶段启用细腻背面法线外扩墨线描边，于 SVG 渐绘及量子阶段自动淡出/隐藏。
- **开场恢复「SVG 逐渐绘制 → 原位变成 3D」并实现 0.000px 数学重合（`src/scenes/prologue.js`）**：
  - 放弃 V5 的 3D 蓝色线框骨架，改用与 WebGL **完全相同的 `Object3D.matrixWorld` × `camera` 投影矩阵**，逐帧从真实 3D `Morph2Ghibli` 网格实时提取视图空间轮廓环（`buildSilhouetteData` / `extractSilhouettePolylines`）、车轮/辐条/车架/水壶/护目镜/腿部结构曲线以及动态波动围巾边缘，实时写入 `1920×1080` SVG `<path>`；
  - `0.00s–1.95s`：纯 SVG 逐笔渐绘（`stroke-dashoffset` + 16 枚发光笔尖火花），隐藏全部 3D 实体与 `MeshBasicMaterial` 眼球，零穿帮；
  - `2.08s–3.22s`：`uRevealY` 垂直扫描显影，让全彩 3D 鹈鹕直接在对应的 SVG 线条内部自下而上结晶浮现，并在扫描锋面叠加青金光带与水平参考线，SVG 线条全程像素锁死零错位；
  - `3.12s–3.68s`：SVG 蓝图线条柔和淡出，无缝交接给 `Morph2Ghibli` 的复古墨线描边；随后调整 `破壁点火` 标题与 `01 CRISTA` / `02 OCULUS` 标注间距避免重叠。

---

## 9. V7 替换为 `Pelican Bay` 卡通鹈鹕与红色 Riviera 单车（2026-12-26）

- 应用户指令提取并完整集成 `docs/GPT-6.3-Astra-Ultra-Codex.html` 中的 **Pelican Bay** 主角（独立封装于 `src/shared/pelican-bay.js`，并在 `src/shared/pelican.js` 中挂载替换）：
  - **Surface-Net 隐式曲面光滑羽衣**（`buildPlumage()`）：连续无接缝的躯干→S 颈→圆润头部（渲染用高分辨率 `0.032 / 0.025`，SVG 轮廓提取用同源 SDF 代理网格 `0.085 / 0.075`，兼顾影视级质感与 60fps 零漂移投影）；
  - **多层雕刻鸟喙与卡通表情**：独立喉囊、下喙、咬合缝与弯钩上喙，配金圈/奶白巩膜/深棕虹膜/双高光点眼睛、眉毛与脸颊雀斑；双条带奶油边朱红围巾与后脑翎羽；
  - **红色 Riviera 单车**：米白胎壁轮胎、带金线卷边红挡泥板、28 根交叉辐条、黄铜车铃、弹簧皮座、前灯与 96 节实时解算切线的 40/16 链条；通过 `BAY_SCALE = 0.368 / 0.72` 与项目外轮半径及 MC0 前轮锚点毫米级对齐；
  - **5 大载具自适应**：骑行模式下双翼始终稳稳抓握车把；冲浪板 / 星辰板 / 奇点艇 / 量子滑翔翼模式下自动张开平衡海鸥翼并切换站姿/收腿；
  - **开场精修**：新增 `scarfTube` 围巾双边缘投影、修复 `birdGroup` 标注锚点双重缩放、简化翅羽/尾羽/大腿羽簇冗余椭圆环、将 `破壁点火` 标题退场提前至 `3.52s–3.96s` 避让 `4.1s` 低角度特写，并在 `uRevealY` 扫过 `3.70m` 前隐藏 `MeshBasicMaterial` 眼睛高光。
