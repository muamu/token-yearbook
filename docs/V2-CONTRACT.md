# V2 导演精修 · 场景重构总契约（所有场景作者必读）

根目录 `ROOT = token-yearbook-2026/`。
**只允许修改分配给你的场景文件**（`src/scenes/<你的>.js`）。不要改 `src/core/*`、`src/shared/*`、`src/ui/*`、`index.html`、`styles.css`、`data/*`、`tools/*`（临时 QA 脚本放 `/tmp` 或你的临时目录）。不要派生子 Agent、不要发 SendMessage。

## 1. 新剧集顺序（已生效于 `src/core/timeline.js`）
1. **破壁点火** `prologue.js`：全局 `0–15s`（`local 0–15`）
2. **引力黑洞** `blackhole.js`：全局 `15–42.5s`（`local 0–27.5`，puzzle `18.5 / 24.5`）
3. **星系碰撞** `galaxy.js`：全局 `42.5–70s`（`local 0–27.5`，puzzle `20 / 24.5`）
4. **潮汐与巨鲸** `ocean.js`：全局 `70–97.5s`（`local 0–27.5`，puzzle `20.5 / 24.5`）
5. **算力机械钟表** `clockwork.js`：全局 `97.5–122.5s`（`local 0–25`，puzzle `18 / 22`）
6. **AGI 未来与年度账单** `agi.js`：全局 `122.5–150s`（`local 0–27.5`）

- 场景导出 `id, duration, puzzleStart, solveAt` 保持上面数值不变，引擎自动按新顺序加载与调度。
- **严禁出现报幕文字**：界面任何可见位置不得出现「第一幕 / 第二幕 / 第三幕 / 第四幕 / 第五幕 / 序幕」或 `ACT I / ACT II / ACT III / ACT IV / ACT V / Chapter 1 / Prologue` 之类报幕前缀或副标题。标题只写主题本身（如 `引力黑洞` + 下方英文副行 `GRAVITY SINGULARITY`）。`id` 变量名不用改。

## 2. 已就绪的全局机制（直接用，别自己重造）
- **Match Cut 无缝转场已替换虫洞**：引擎在每章最后 `1.5s`（或互动解谜触发 lock 后）播放全屏几何 Match Cut 叠层，并在 `u=0.5` 切换场景实例；互动解谜后进入下一章也是这套 Match Cut，**不要再在场景内做虫洞飞升/隧道飞行当结尾**，请按第 5 节锚点做好本场景结尾画面。
- **居中主体排版**：
  - 废除固定在左上角的场景 HUD 数据面板/大卡片（删除或改成画面正中的核心数字+标签）。核心标题与核心大数字放在**画面正中心**（Visual Center：逻辑坐标 `x≈960`, `y≈420–700` 区间），镜头用推拉/焦点虚实主动聚焦文字数字。鹈鹕放在画面边缘、侧翼或前景掠过引导视线，**不挡中心文字**。
  - **9:16 竖屏裁切安全区**：竖屏观看时画面只显示逻辑横坐标的中心条带 `x ∈ [656, 1264]`（宽 608px）。因此**核心标题与核心大数字整体宽度请控制在 `x ∈ [700, 1220]`（宽 ≤ 520px）内**，`y` 控制在 `[200, 915]` 内（顶部 HUD 在竖屏约 `y<195`，底部字幕在 `y>950`）。横屏两侧可以放辅助环境细节，但关键数字与标题必须落在中央安全区。
- **中英严格上下结构**：凡画面里同时出现的双语标题/指标名/标签，一律**中文在上（更大更粗）+ 英文在下（字号约 55%，字距宽，`rgba(228,238,255,.74)` 约 72% 不透明）**。严禁 `中文 · EN`、`中文 / EN` 左右拼接。
  - 直接用 `ctx.biStack(zh, en, {zhSize:30, enSize:15, left:false})` 返回 HTML 字符串插入你的 DOM（或类名 `bi-stack` / `bi-zh` / `bi-en`）。如果仅显示单语言（跟随 `state.lang`）也可以，但若双语同屏必须上下堆叠。
- **机械滚轮大数字 + 哒哒声**：
  - 引入：`import { createOdometer, easeOutOdometer } from '../shared/odometer.js';`
  - 用法示例：
    ```js
    this.odo = createOdometer({ parent: holder, value: 0, format: (v) => ctx.formatCalls(v, this.lang), fontSize: 132, ctx });
    // 每帧 update 里（v 从 0 滚到目标值，缓动 easeOutOdometer(p)）：
    this.odo.update(target * easeOutOdometer(p), { dt, emitSound: dt > 0, settle: p >= 0.999 });
    ```
  - `ctx` 已接好：`ctx.playOdoTick` 与 `ctx.playOdoLock`（WebAudio 实时合成的机械步进声与定格咔哒声，只有传 `dt > 0` 才发声，QA `setTime` 时 `dt=0` 完全静音确定性）。
  - `format` 函数里如果 `lang` 可能切换，请在 `setLang` 或每帧根据当前 `this.lang` 重新生成 `format` 或调用 `update(val)`（`createOdometer` 按字符骨架自动复用列）。
- **数字单位铁律**：
  - Token：中文 `亿` + `M`（`126.8亿`, `129.4M`），英文 `B` + `M`（`12.68B`）→ 用 `ctx.formatToken(n)`。
  - **调用次数**：中文一律用 **`万`**：`ctx.formatCalls(n, 'zh')` → `17.0万`、`128万`、`100万`（**绝不出现 `0.2M`**）；英文 `ctx.formatCalls(n, 'en')` → `170K`、`1.28M`。一般 `万` 字样单独作为后缀小一号字或 `format` 直接带。
  - 会话数：`5,176`（用 `ctx.formatInt` 或滚轮整数 `5,176` 格式）。
  - 工作区 Agent 的 `input/output/cache` 实测值是 `null` → 界面永远显示 **「未覆盖」/ `Uncovered`**，**绝不显示 0**！（费用报告里的 工作区 Agent 费用属于刊例价折算估算，要单独标注「估算」性质，且不能把估算 token 数冒充实测 input/output/cache 填进去。）
  - 7 月是真实 0（保留真实含义，但海洋场景**镜头不停留、不特写聚焦 7 月**，只在底部时间刻度/路线掠过处轻标一个细小静默记号，情绪留给有密度的月份与 11.19 风暴）。
  - 时间范围 `2026-01-05 – 12-20`（不是 365 天）；推理 `24.95M` 已含在输出内；禁用词 **「口径」** 绝不出现在任何 UI/海报文本。

## 3. 新账单与人民币/美元切换
- 数据源：`ROOT/api_cost_report.json`（只读）。主控已抽取为 `data/billing.json`，并通过 `ctx.billing` 注入（引擎 `init` 时 fetch，场景 `init` 时 `ctx.billing` 已就绪）。
- 关键数值（`ctx.billing.apiValue`）：
  - 全年 API 刊例价折算总价值：`totalCny = 40215.55`（¥40,216），`totalUsd = 5998.74`（$5,999）
  - 其中 10 源实测明细：`detailCny = 34147.51` / `detailUsd = 5093.6`；工作区 Agent 刊例价估算：`unsplitEstCny = 6068.04` / `unsplitEstUsd = 905.14`
  - 免费模型等价名义价值（实际 0 元）：`freeNominalCny = 648.38` / `freeNominalUsd = 96.72`
  - 综合单价：`effectiveCnyPerM = 0.6973`（¥0.6973/M）、`effectiveUsdPerM = 0.104`（$0.1040/M）
  - 缓存节省估算：`cache_saving_cny = 59992.92`（`cacheSavingCny` / `cacheSavingUsd`）
  - 原数据实际已记录费用（仅 按量计费通道 2,318 条含价调用）：`recordedCost.usd = 86.40`、`recordedCost.cny = 579.23`
- **汇率**：`1 USD = 6.704 CNY`（报告 `usd_cny` 原值）。
- **币种切换**：默认人民币 `CNY`（¥），用户可切美元 `USD`（$）用于开源对外。引擎 `ctx.currency`（getter）和 `state.currency` 实时给出当前币种；用 `ctx.formatCost({cny, usd}, decimals)`（或自行按 `ctx.currency` 格式化），并在每次 `update` 检查币种变化时重绘相关 DOM 文本。同时写清成本类型标签（上下双行）：中文如「API 刊例价折算价值」「订阅费用另计」，英文副行对应英文，避免让人误解为全年现金实付账单。
- **原「订阅制 vs API 分栏」**：可保留简洁的双类型区分（刊例价折算 vs 原记录部分费用 vs 订阅制另计），但主体文字要居中/聚焦、精炼、不堆左上角。

## 4. 模型代表色表（必须严格使用）
`import { modelBrandColor, brandKeyOf, MODEL_BRAND_COLORS } from '../shared/brand-colors.js';`
| 家族 | 识别关键词（名称或 vendor 含） | 核心色 | 描边/发光 |
|---|---|---|---|
| GLM | `glm` / `GLM-` / `智谱` / `zai` | `#090A0E` 曜石纯黑 | **`#FFFFFF` 锐利纯白强描边/外发光** |
| Claude | `claude` / `anthropic` | `#D97757` | `#F5EBE0` |
| DeepSeek | `deepseek` | `#4D6BFE` | `#8FA8FF` |
| Gemini | `gemini` / `google` | `#4285F4` → `#9B72CB` 渐变 | `#9B72CB` / `#E8DEF8` |
| OpenAI/GPT | `gpt` / `openai` | `#10A37F` | `#D1FAE5` |
| Qwen | `qwen` / `通义` | `#615CED` | `#A78BFA` |
| Kimi | `kimi` / `moonshot` | `#1E2433` 炭灰蓝 | `#38BDF8` 冰青锐边 |
| MiniMax | `minimax` | `#FF3B6B` | `#FF8A5B` |
| StepFun | `step` / `阶跃` | `#00D2FF` | `#E0F7FF` |
| 其他 | 其余 | `#64748B` | `#94A3B8` |

深色模型（GLM、Kimi）在 3D 里**必须用 rim 发光材质/边缘壳/菲涅尔轮廓或加粗白色/冰青描边**，绝不能黑成一团融进背景。返回对象含 `core, rim, glow, dark` 字段，`dark===true` 时必须画亮边。

## 5. 5 组 Match Cut 的衔接锚点（首尾帧对齐屏幕正中心）
转场叠层在所有切点的**屏幕中心 `(960, 540)`** 生成锚点图形，最后 `1.5s` 旧场景在播完最后 1.5s，前 `0.75s` 新场景从 `local 0` 推进到 `local 1.2`。请让你场景的「片尾 1.5s」和「片头前 1.2s」与下面对应锚点吻合（局部坐标请用 3D 世界投屏或直接 DOM/3D 使视觉落点在屏幕中心，数值按屏幕像素）：

| 切点 | 上一幕片尾（最后 1.5s）锚点 | 下一幕片头（local 0–1.2s）锚点 |
|---|---|---|
| 序幕 → 黑洞 (mode 0) | 同心发光车轮环高速旋转并向中心收紧，圆心在 `(960,540)`，外轮半径约 `335px`，收向黑洞视界半径 `250px` | 黑洞视界黑圆在 `(960,540)` 半径约 **`250px`**，贴边金色细光子环，倾角约 `-14°` 的吸积盘椭圆；local 1.2s 后平滑拉升/环绕到正式大倾角全景 |
| 黑洞 → 星系 (mode 1) | 吸积盘椭圆升到画面中心 `(960,540)`，盘心暗核半径约 `188px`，主亮环半径约 `300px`，倾角明显（椭圆短轴约为长轴 0.42 倍） | 中心 `(960,540)` 金色核球 + 蓝紫旋臂螺旋星系，主旋臂外半径约 **`245–300px`**，随后第二星系从斜上方切入 3D 碰撞 |
| 星系 → 海洋 (mode 2) | 蓝白弧形星云尾带横贯中央 `(960,540)` 一带 | 一道弧形的深蓝巨浪浪脊横贯屏幕中部（波峰在 `y≈480–560`），巨鲸背部弧在偏右处升起，随后镜头贴海面低空滑行 |
| 海洋 → 钟表 (mode 3) | 一圈明亮的发光圆形涟漪圆心位于 `(960,540)`，半径约 **`150px`**，外围涟漪波减弱 | `(960,540)` 半径约 **`150px`** 的金属刻度圆环落在暗色雕花金属表面中央，镜头随即贴近金属表面低空滑行（由微见宏开场） |
| 钟表 → AGI (mode 4) | 全景巨型钟表置于中心，**红宝石擒纵轴心位于 `(960,540)`** 并爆发十字星芒 | 十字星芒在 `(960,540)` 展开成超立方体/光网几何线框，随后展开 AGI 场景 |

注意：片头锚点 1.2s 后必须有平滑过渡进入正式运镜，不要生硬跳切。

## 6. 交互与测试接口硬约束（破坏会导致验收失败）
- 四个带谜题的场景（`blackhole`, `galaxy`, `ocean`, `clockwork`）：
  - `puzzleStart` / `solveAt` 本地时间保持原值。
  - 场景内必须有可见的「自动穿越」按钮，类名 **`puzzle-auto-btn`**（文案可保持「自动穿越 · Auto Cross」中文/英文分行或纯中文/英文均可，但类名必须在）。在 `qa_functional` 里测试会真实点击它并期待章节索引在限时内变大（触发 `ctx.onPuzzleSolved()` → 引擎 lock 0.9s → warp 1.5s 进入下一章）。
  - `triggerSolve(manual)` 幂等；解谜回调 `ctx.onPuzzleSolved()` 在互动模式只触发一次。
  - 子 Agent 自检时如果测「提示 hint」，QA `setTime` 传 `{mode:'interactive', puzzleActive:true, hint:1, idleSec:9}` 且 `forceScene:true` 才能稳定渲染提示态。
- `galaxy.js` 还必须保留 `.gx-star-btn` 三个原生可点击按钮（三星点击 → 连线闭合 → `state.puzzle.solved` 变 true）。
- 所有场景 SFX 触发必须包在 `if (dt > 0 && ...)` 内（QA 定位静音），单次音效防连发。

## 7. 静态与性能纪律
- 严禁 `Math.random`、`Date.now()`、`performance.now()` 出现在场景代码中（注释里也不要写 `Math.random` 字符串，`qa_static.py` 是文本扫描！）。伪随机统一 `mulberry32(seed)`。
- 严禁字符串 `口径`（中文任何地方都不写这两个字）。
- 动画必须是本地 `t` 与输入 `state` 的纯函数（固定 60fps 可重现），不要按 `dt` 累加位置（否则 `setTime` 跳到中间帧时位置不对）。
- 不要每帧创建大量 `THREE.Vector3` / `Geometry` / `Material` / DOM 节点；用预分配对象和 `_setText` 文本缓存。
- 每帧自测 `node --check src/scenes/<file>.js`，并跑 `python3.12 tools/qa_static.py` 确保 failures 为空（若其他人正在并发改别的场景，只需确认你负责的文件无新增问题）。

## 8. 自行截图验收方法（单浏览器串行、用完即关）
- 专属端口与输出目录由你的任务提示给出。**绝不动端口 4188**（对外局域网预览服务）。测试完必须关闭浏览器并杀掉你自己的临时 `serve.mjs` 子进程。
- Playwright：
  ```js
  import { chromium } from '<playwright>/index.mjs';
  const EXE = '<chrome-headless-shell>
  // args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required']
  ```
  启动临时静态服务器可用 `spawn(process.execPath, [ROOT + '/tools/serve.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' } })`。
- **横屏 16:9 整机截图**：viewport `1920×1080`，打开 `http://127.0.0.1:<PORT>/index.html?qa=1`，等待 `window.__FILM__.ready === true`，然后：
  ```js
  await page.evaluate(async ({T, lang, opts}) => {
    await window.__FILM__.setTime(T, { lang, mode: 'cinema', forceScene: true, play: false, ...opts });
  }, { T: 全局时间, lang: 'zh', opts: {} });
  await page.waitForTimeout(100);
  await page.screenshot({ path: ... });
  ```
  注意 `forceScene: true` 跳过转场拍本场景；拍转场 Match Cut 时传 `forceScene: false` 和转场时刻（本场景 `end - 1.2`、`end - 0.75`、`end - 0.2`）。
- **竖屏 9:16 整机截图**：viewport `1080×1920`，`setTime` 的 `opts` 里传 **`ratio: '9:16'`**（横屏拍完竖屏传 `ratio: '16:9'` 切回）。
- Python 一律 `python3.12`，不要用系统 `python3`。
