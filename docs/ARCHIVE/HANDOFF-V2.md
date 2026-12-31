# 《token-yearbook》V2 交接文档（暂停交接版）

> **交接时刻**：2026-12-25 00:58（UTC+8）  
> **工程根目录 `ROOT`**：`token-yearbook-2026/`  
> **暂停原因**：用户要求暂停推进并交接给后续 Agent 继续完成。本文档包含：① 用户本轮完整指令原文；② 当前精确进度；③ 未完成任务与可直接投喂给子 Agent 的提示词；④ 已知问题与风险；⑤ 复现与操作手册。

---

## 0. 给接手 Agent 的第一句话（30 秒读懂现场）

- **当前处于「V2 半完成混合态」，但整机不会报错**：
  - 新剧集顺序已生效（`src/core/timeline.js`）：`prologue → blackhole → galaxy → ocean → clockwork → agi`，总长仍 `150s`（小节对齐，BPM 96），全部虫洞隧道已改为程序化 Match Cut 叠层（`src/core/transition.js`）。
  - **已完成 V2 重构并自检过的场景（4 个）**：`prologue.js`、`clockwork.js`、`blackhole.js`、`galaxy.js`。
  - **尚未做 V2 重构、仍是 V1 版本的场景（2 个）**：`ocean.js`（最后修改 12-24 17:02）、`agi.js`（最后修改 12-24 12:05，海报也还是旧版，未做减法与币种切换）。
  - 20 时间点整机冒烟（临时脚本 `/tmp/handoff_smoke.mjs`）结果：**0 console errors / 0 page errors / 0 engine errors**（报告存于 `/tmp/handoff_smoke_report.json`）。`qa_static.py` 18 个 JS **0 failures**。
- **重要：现有 `tools/qa_capture.mjs` 和 `tools/qa_functional.mjs` 仍然写的是 V1 的全局秒数与幕序假设**，直接在中间态运行会测错章节/失败（`qa_functional` 上次在 V1 完整态跑是 23/23，V2 还没重跑）。
- **Git 基线**：仓库刚初始化了一个基线提交 `602c9d5`（`chore: 初始化 token-yearbook-2026 项目仓库`），V2 的所有改动目前都在**工作区未提交状态**。用 `git diff` / `git status` 可查看全部改动；如需找回 V1 旧文件可参考该提交（但**不要未经用户同意执行 `git reset`/`git checkout --` 丢弃当前 V2 工作成果**）。
- **线上局域网服务仍在运行**：`node tools/serve.mjs`（PID 23545，监听 `0.0.0.0:4188`）服务的是**动态读取最新文件**的目录，因此现在打开 `http://localhost:4188/` 或 `http://192.168.124.206:4188/` 看到的是 **V2 混合态**（其中海洋和 AGI 章节还是旧排版/旧报幕）。**不要杀掉 4188 端口进程**，除非重启同一服务。

---

## 1. 用户本轮完整指令（原文完整收录）

### 1.1 用户消息正文原话（中文补充要求）

> 目录中增加了账单 账单也用 人民币计价， 也可以切换到美元在开源对外时；
> 另外语音现在貌似是个老外说中文的口音， 看看是否有更合适的音色id
> 其他改动要求：（见下面 1.2 完整长引用指令）

补充背景：StepFun TTS 在用户回复中确认「StepFun TTS 的api 已经没有额度了」，所以**禁止使用 StepFun TTS**。

### 1.2 长引用完整指令原文（逐字保留，包含两张表与代码块内 V2 导演精修指令）

> ### 1. 语音配音：人称与数字「双轨制：通用开源轨 + 个人发片轨」，解决工具复用与发抖音/X 的矛盾：
>
> * **默认通用轨（第二人称「你」/ 无具体数字）**：面向开源用户。旁白像一位温和克制的观测者（*“这是你的 2026，你与智能并肩穿过的轨迹……”*），**绝不念具体数值**，把数字冲击力交给屏幕正中带「哒哒声」的机械翻滚数字。
> * **个人定制轨（第一人称「我」/ 读出真实数字）**：面向你自己发自媒体。在配置中加一个 `voiceMode: "generic" | "personal"` 开关，切到 `personal` 时加载为你个人数据生成的音轨（*“我的 2026，一共消耗了 229.9 亿 Token，发起了 20.7 万次调用……”*），发抖音和推特时代入感最强，观众一眼就知道是作者本人的年度秀。
>
> ### 2. 新幕序下的 5 组无缝 Match Cut（匹配剪辑）方案
>
> 彻底删掉重复的“钻虫洞/穿越隧道”，用**几何形状、运动轨迹与光斑位置完全重合**的匹配剪辑完成无缝转场：
>
> | 切换节点 | Match Cut 视觉锚点与运镜逻辑 |
> | --- | --- |
> | **序幕 → 第一幕（黑洞）** | 鹈鹕全息光效车轮高速旋转拉近占满画面中心 → 旋转圆环瞬间收紧、中心塌缩为绝对漆黑，同心圆无缝咬合成**黑洞光子环与吸积盘**。 |
> | **第一幕（黑洞）→ 第二幕（星系碰撞）** | 镜头沿黑洞吸积盘倾斜切面加速拉升并顺时针翻滚 → 旋转的炙热吸积涡流直接放大延展成**主旋涡星系的旋臂**，第二星系从斜上方切入发生碰撞。 |
> | **第二幕（星系碰撞）→ 第三幕（海洋与巨鲸）** | 双星系碰撞甩出的蓝白色弧形潮汐星云尾带 → 镜头压低掠过弧线，星尘粒子瞬间液化翻涌，无缝接成**深海巨浪浪脊与跃出水面的巨鲸背部弧线**。 |
> | **第三幕（海洋与巨鲸）→ 第四幕（算力机械钟表）** | 巨鲸潜入海面激起一圈极亮的圆形发光涟漪（或特写巨鲸发光虹膜） → 镜头垂直下压，水波同心圆瞬间凝固金属化、刻出精细刻度与雕花，变成**巨型机械钟表的表盘表面**，鹈鹕刚好骑上边缘。 |
> | **第四幕（算力机械钟表）→ 终章（AGI 未来）** | 钟表完成全景拉远展示后，中心红宝石擒纵轴心爆发出十字星芒 → 星芒光束向四周穿透画框，直接展开为 **AGI 超维意识光网奇点**。 |
>
> ### 3. 主流 AI 模型代表色核对表（深空高对比适配）
>
> 深色宇宙背景下，暗色系模型必须配高反差描边/菲涅尔轮廓光，避免融入黑底：
>
> | 模型家族 | 核心主色（Fill / Core） | 边缘轮廓 / 发光点缀（Rim / Glow） | 视觉辨识关键词 |
> | --- | --- | --- | --- |
> | **GLM（智谱）** | 曜石纯黑 `#090A0E` | **锐利纯白描边 `#FFFFFF`**（强烈外轮廓） | 极简黑白锋刃、高定黑曜石 |
> | **Claude** | 陶土暖橙 `#D97757` | 暖米白高光 `#F5EBE0` | 温润陶土、人文琥珀 |
> | **DeepSeek** | 深海鲸蓝 `#4D6BFE` | 冰电蓝 `#8FA8FF` | 电子钴蓝、深海荧光 |
> | **Gemini** | 极光蓝 `#4285F4` | 幻紫星芒渐变 `#9B72CB` → `#E8DEF8` | 双色极光折射 |
> | **OpenAI / GPT** | 翡翠青绿 `#10A37F` | 极细冷银白 `#D1FAE5` | 经典实验室青绿 |
> | **Qwen（通义千问）** | 电光靛紫 `#615CED` | 薰衣草紫光 `#A78BFA` | 锐利紫罗兰 |
> | **Kimi** | 炭灰蓝 `#1E2433` | 冰青蓝锐边 `#38BDF8` | 月面暗面 + 冷月光边 |
> | **MiniMax** | 炽热品红 `#FF3B6B` | 珊瑚橙金 `#FF8A5B` | 高能品红渐变 |
> | **StepFun（阶跃）** | 极光青 `#00D2FF` | 纯白核心 `#E0F7FF` | 冰晶青光 |
> | **其他 / 未分类** | 哑光钛灰 `#64748B` | 浅灰线框 `#94A3B8` | 中性工程灰 |
>
> ---
>
> ## 二、可直接投喂给 Agent 的《V2 精修与重构指令》
>
> ```markdown
> # 《token-yearbook》V2 导演精修与结构重构指令
>
> 第一版已完成基础搭建，现在进入 **V2 导演级精修阶段**。请严格按照以下清单重构剧集顺序、转场方式、镜头运动、排版重心、物理视觉准确度与终章信息密度。**不要偷懒微调表面参数，该重做的 Shader、运镜和排版请彻底重做。**
>
> ---
>
> ## 1. 全局叙事与排版铁律（全片统一生效）
>
> 1. **全新剧集顺序（严格按此重排，取消一切“第几幕”报幕文字）**：
>    - **序幕 · 破壁点火**（含光学全息演变）
>    - **第一幕 · 引力黑洞**（模型、工具、明细与覆盖盲区）
>    - **第二幕 · 星系碰撞**（项目、主题、技能与成本核算）
>    - **第三幕 · 潮汐海洋、天气与巨鲸**（活跃日、连击、11.19 峰值）
>    - **第四幕 · 算力机械钟表**（年度核心总数据大高潮揭晓）
>    - **终章 · AGI 未来窥视 & 极简双分享图**
>    > **禁止报幕**：删除所有“第一幕 / ACT I / Chapter 1”之类的报幕标题卡，直接用画面和中心数据标题推进。
>
> 2. **文字与数字成为画面绝对主体（取消固定左上角排版）**：
>    - 废除固定贴在左上角的 HUD 面板！
>    - 核心标题与核心数据必须居于**画面正中央（Visual Center）作为主体**，镜头通过推拉、焦点切换（景深虚实过渡）主动聚焦在文字和数字上。
>    - 鹈鹕仅在画面边缘或前景掠过，承担**“引出文字主题 / 引导视线”**的配角作用，不抢文字主体。
>
> 3. **中英混合严格「上下结构」**：
>    - 所有双语标题、指标名、标签统一改为**上下双行堆叠**（中文主行在上、字号更大更厚重；英文副行在下、字号略小、字距略宽、不透明度约 72%）。
>    - **严禁**左右并排或中间加 `·` / `/` 拼接（如禁止 `总调用 · TOTAL CALLS`）。
>
> 4. **数字格式与机械跳动音效（Odometer + Clicking）**：
>    - **调用次数单位**：中文模式以 **`1万` 为基本单位**（如 `17.0万`），达到百万时使用 **`100万` 的万级写法**（如 `100万`、`128万`，绝不出现 `0.2M`）；英文模式使用 `K` / `M`。Token 保持中文 `亿 + M`、英文 `B + M`。
>    - **机械滚动动画 + 音效**：所有主体大数字登场时，必须采用**机械里程表式滚轮跳动（Odometer / Rolling Digits）**，并同步叠加清脆的**机械哒哒声（Clicking / Ticking 音效，可用 Web Audio 精准合成或加载高质量采样，随数字减速收尾逐渐放缓至“咔哒”定格）**。
>
> 5. **语音配音双轨设计**：
>    - 保留**通用开源音轨**（默认第二人称「你」/ 宏观旁白，**不读出具体数字**，避免换数据源时音画不符）。
>    - 同时增加配置项 `voiceMode: 'generic' | 'personal'`，支持接入**个人专属音轨**（第一人称「我的 2026……」，读出具体 Token 与调用数字），方便作者导出个人传播版。
>
> ---
>
> ## 2. 全面替换为「Match Cut 匹配剪辑」无缝转场
> **删除旧版重复的“穿越隧道/虫洞飞越”动画**（如保留轻量互动触发点，触发后执行的是以下 Match Cut，而非重复虫洞）：
> - **序幕 → 黑洞**：全息鹈鹕高速旋转的发光车轮中心塌缩 → 同心圆无缝切换为**黑洞视界与光子环**。
> - **黑洞 → 星系碰撞**：镜头顺黑洞倾斜吸积盘高速拉升翻滚 → 炙热旋涡延展为**碰撞主星系的旋臂**。
> - **星系碰撞 → 海洋与巨鲸**：碰撞甩出的蓝白弧形潮汐星云尾 → 粒子液化翻涌，无缝接成**巨浪浪脊与跃出水面的巨鲸背部弧线**。
> - **海洋与巨鲸 → 算力机械钟表**：巨鲸入水的圆形发光涟漪（或鲸眼同心圆） → 瞬间凝固金属化并浮现雕花刻度，变成**巨型钟表表盘**。
> - **算力机械钟表 → AGI 终章**：钟表轴心红宝石爆发的十字星芒 → 展开为 **AGI 超维光网奇点**。
>
> ---
>
> ## 3. 逐幕视觉重构与纠偏清单
>
> ### 序幕 · 破壁点火（放慢节奏 + 融入光学全息）
> - **绘制提速改慢**：纯黑背景中 2D SVG 鹈鹕绘制时长从 `0.8s` 调整为 **`1.6s`**，让线条勾勒清晰可见、有呼吸感。
> - **光学全息前移至开场**：将原先靠后的「光学全息（Optical Hologram）」视觉风格移至开场阶段——在 1.6s 线条画完后，以**从容、富有科技质感的节奏（不要一闪而过）**叠加全息扫描线、棱镜色散光边与 3D 立体化挤出，再加速点火冲出粒子尾迹，平滑 Match Cut 进黑洞。
>
> ### 第一幕 · 引力黑洞（修正吸积盘物理 + 镜头运动 + 校对模型色标）
> - **修正黑洞吸积盘渲染**：禁止只画一个平面的发光圆环！必须还原真实的**引力透镜（Gravitational Lensing）效果**：
>   - 中心是绝对漆黑的事件视界 + 贴边极细高亮光子环；
>   - 吸积盘后半部分光线必须因引力弯曲，在黑洞**正上方和正下方折弯形成上下双拱光晕**（类似《星际穿越》Gargantua 形态）；
>   - 加入**相对论多普勒聚束效应**（朝向镜头一侧更亮偏白金，背离一侧偏暗橙红）与细腻的动态等离子丝状流动。
> - **动态黑洞视角与中心文字**：镜头围绕黑洞做大倾角缓推与环绕运镜（展现吸积盘厚度与透镜弯折），核心模型/工具数据与文字位于画面正中清晰呈现，缺失数据依然明确标出「未覆盖 / Uncovered」暗区，绝不显示为 0。
> - **校对模型代表色**（严格修正所有模型光谱与图例颜色）：
>   - **GLM**：曜石纯黑 `#090A0E` + **锐利纯白发光描边 `#FFFFFF`**（核心修正点！）
>   - **Claude**：陶土暖橙 `#D97757`（米白高光）
>   - **DeepSeek**：深海钴蓝 `#4D6BFE`（冰蓝边）
>   - **Gemini**：极光蓝紫渐变 `#4285F4` → `#9B72CB`
>   - **OpenAI / GPT**：翡翠青绿 `#10A37F`
>   - **Qwen**：电光靛紫 `#615CED`
>   - **Kimi**：深空炭蓝 `#1E2433` + 冰青锐边 `#38BDF8`
>   - **MiniMax**：炽热品红 `#FF3B6B`
>   - **StepFun**：极光青 `#00D2FF`
>
> ### 第二幕 · 星系碰撞（修正天文形态与碰撞动态）
> - **修正星系碰撞质感**：不要做成两个平面圆盘生硬重叠！重构为真实的 **3D 倾角引力合并**：
>   - 两个旋涡星系以约 `30°–45°` 的空间夹角斜向交错逼近；
>   - 碰撞产生清晰拉长的**弧形潮汐尾（Tidal Tails）**与连接双核的**发光引力星桥（Luminous Bridge）**；
>   - 区分暖金白高密星核、电光蓝紫新生星团旋臂与深色星际尘埃带层次；
>   - 镜头穿行于引力桥与项目/技能星云之间，文字主题居中悬浮聚焦。
>
> ### 第三幕 · 潮汐海洋、天气与巨鲸（跳过 7 月空白 + 电影级流畅运镜）
> - **7 月无记录处理**：不要在没有数据的 7 月停留或做特写聚焦！时间航线流畅掠过空白低谷区（仅在底部极细时间轴标出静默刻度），把镜头和情绪留给有密度的月份、122 天连击光桥与 10 月 20 日雷暴巨浪峰值。
> - **彻底告别固定高空视角**：采用与第四幕同等水准的**电影级流畅长镜头运镜**——贴近海面低空高速滑行 → 随巨浪仰角拉升 → 环绕跃出水面的发光数据巨鲸做弧线跟拍 → 冲入 11.19 峰值雷暴核心，全程保持镜头丝滑连贯。
>
> ### 第四幕 · 算力机械钟表（华丽高定表盘 + 由微见宏的震撼运镜）
> - **极致华丽的材质与细节**：不是粗糙工业铁块，而是**高级制表（Haute Horlogerie）级机械艺术品**——拉丝鎏金与烤蓝精钢骨架、精密巴黎钉纹/巴洛克金属雕花、**镶嵌发光红宝石与蓝宝石轴承**、镂空游丝与精密啮合的多层齿轮。
> - **「由微见宏」的炫酷运镜设计（核心亮点）**：
>   1. **开场悬念（微观伏笔）**：镜头极低、贴在雕花金属“大地”表面紧跟鹈鹕沿弧形轨道骑行，观众一开始**看不出这是钟表**；
>   2. **巨物降临**：随着鹈鹕前行，巨大的雕花金属齿轮如摩天巨物般**从高空一个个轰然落下**，就在镜头身侧精准咬合嵌入底座（配合轻微镜头震动与清脆金属共鸣）；
>   3. **逐一亮出核心大数**：镜头跟随鹈鹕绕盘移动，每经过一个关键表盘区域，画面正中以机械跳动 + 哒哒声逐个展示年度总数据（如 `总调用 17.0万次` → `5,176 个会话` → `126.8亿 Token`）；
>   4. **高潮大揭秘（宏大拉远）**：数字揭晓完毕，镜头猛然大角度垂直拉升并倾斜后退——观众豁然发现整片宏伟的雕花金属世界，竟然是一座悬浮在深空中的**华丽巨型机械钟表**，秒针与宝石擒纵机构正完美共振！
>
> ---
>
> ## 4. 终章两张分享图「大刀阔斧做减法」
>
> 1. **年度总账单（大幅精简）**：
>    - **砍掉至少 50% 的冗余文案与装饰元素**，留出高级呼吸感与大面积留白。
>    - 只保留最硬核的 4–5 组核心指标（总 Token、总调用（万为单位）、活跃日/最长连击、Top 3 模型色条、成本类型标注），底部仅用一行极小浅色字标注数据覆盖说明。
>    - 强化主数字字号与视觉对比，一眼看懂、适合直接发朋友圈/X。
>
> 2. **算力星图海报（保留骨架，放大文字、精简杂项）**：
>    - 保留当前出色的星图视觉结构；
>    - **删减边缘琐碎标注与弱关联装饰元素**，只保留最核心的星团/峰值/主力模型节点；
>    - **所有文字字号放大至当前的 1.5x–2x**，加粗关键数值与中英上下标题，确保手机小屏不放大也能一秒看清全部文字。
>
> ---
>
> ## 5. 执行与可视化验收要求
> - 继续遵守实时余额监控（<200元熔断）与防 API Key 泄露铁律。
> - 每完成一个核心模块重构（尤其是：**1.6s全息开场 / 修正后的引力透镜黑洞 / 3D倾角星系碰撞 / 华丽珠宝钟表微距与拉远对比 / 精简版总账单与大字号算力星图**），立即用无头浏览器截取 **16:9 横屏 + 9:16 竖屏** 关键帧在主会话汇报，让我直观核验画质与排版。
> ```

---

## 2. 当前精确进展

### 2.1 新账单、人民币计价与美元切换（后端数据与核心层已就绪；场景接入：星系已接，AGI 海报未接）

用户新放进工程根目录的文件（**全部只读，不要修改它们**）：
- `api_cost_report.json`（`calc_api_cost.py` 从根目录 `all_agents_2026.json` + `model_prices.json` 生成的计费报告）
- `API_COST_REPORT.md`、`api_cost_by_model.csv`、`model_prices.json`、`calc_api_cost.py`
- 根目录另有用户放入的 `all_agents_2026.json`（476KB，含 `trae_mac_models`、`trae_win_chat_turn` 等更丰富原始字段）与 `all_agents_2026.md`。
  - 核对过核心汇总：`total = 12,684,000,000`（12.68B）、`calls = 169,962`、`total_sessions = 5,176`，与现有 `data/yearbook.json` 完全一致。
  - **`data/yearbook.json` 未改动**（仍是早前从旧路径抽出的 116KB 版本），现有场景读取的字段全部正常。**不要轻易改 `data/yearbook.json` 结构**；如需引用根目录新 JSON 里的 工作区 Agent 模型明细，请在场景里额外 fetch 根目录 `./all_agents_2026.json` 或新建独立派生文件，不要破坏现有结构。

**已新建的账单派生文件 `data/billing.json`**（生成脚本 `tools/build_billing.py`，已通过运行）：
- 汇率取自报告原值：**`1 USD = 6.704 CNY`**（`usdCny`）。
- `apiValue`（全年 `126.8亿 Token` 按 API 刊例价折算的价值）：
  - 总计：`totalCny = 40215.55`（显示约 `¥40,216`），`totalUsd = 5998.74`（`$5,999`）
  - 10 源实测明细：`detailCny = 34147.51` / `detailUsd = 5093.6`
  - 工作区 Agent 估算价值：`unsplitEstCny = 6068.04` / `unsplitEstUsd = 905.14`（占 31.03%，按 10 源比例估算）
  - 免费模型等价名义价值（实际 0 元）：`freeNominalCny = 648.38` / `freeNominalUsd = 96.72`
  - 综合单价：`effectiveCnyPerM = 0.6973` / `effectiveUsdPerM = 0.104`
  - 缓存节省：`cacheSavingCny = 59992.92` / `cacheSavingUsd = 8948.82`
- `recordedCost`（原数据实际已记录费用，仅 按量计费通道 `2,318` 条含价调用）：`usd = 86.40`，`cny = 579.23`（`pricedCalls = 2318`）。
- `byVendor`（前 10）、`byModel`（前 12，`model, vendor, costCny, costUsd, tokens, sharePct, calls` 等）、`tokenCostSplit`、`subscriptionNote`、`estimateNote`。
- 同时存在兜底常量模块 `src/shared/billing-fallback.js` 导出 `BILLING_FALLBACK`（海报同步绘制函数在没有拿到 `opts.billing` 时使用）。

**硬规则衔接提醒**：
- **工作区 Agent 的 `input / output / cache` 实测值依然是 `null` → 画面必须显示「未覆盖 / Uncovered」，绝不能填报告里估算出来的 token 数**。报告对 工作区 Agent 的估算是针对**费用**按 10 源比例折算的，展示费用时要标注「估算」。这一点已在黑洞 V2 遵守。
- 默认币种 `CNY`（人民币 `¥`），切到 `USD`（美元 `$`）用于开源对外。
- 禁用词 **「口径」** 任何可见 UI / 字幕 / 海报 / 代码文本都不得出现。

### 2.2 语音音色：已彻底解决「老外说中文口音」问题（四套旁白已全部生成并落盘！）

**探索结论（重要，避免接手人重踩坑）**：
1. ElevenLabs **Free 套餐**限制：
   - 音色库共享音色（Voice Library shared voices）调用 TTS 返回 `HTTP 402`：`Free users cannot use library voices via the API`。之前尝试添加了 James Gao（`4VZIsMPtgggwNg7OXbPY`，目前在音色库里多出的这一个共享音色就是它，删除与否不影响项目）。
   - `eleven_v3` 模型返回 `402 paid_plan_required`。
   - Voice Design（自建音色）返回 `403 feature_unavailable`。
   - 连库里的 `Aki`（xDISamJf8LV5rG5A2te1）也因为是 library/professional 音色而返回 402。
   - 用现有 22 个 premade 英文音色直接 TTS 说中文，即使加 `language_code:'zh'` 都有不同程度的外国人腔调（STT 会把「引力暗区」识别成「印第安区」等）。
2. **最终成功方案（100% 中文母语发音 + 电影级音色，且中文不耗 ElevenLabs TTS 字符额度）**：
   - **中文轨（generic + personal）**：用本地安装的 **`edge-tts`**（在临时虚拟环境 `/tmp/edgevenv/bin/python`，含 `edge_tts` 包）调用微软神经网络普通话女声 **`zh-CN-XiaoxiaoNeural`**（`rate=+18%`）生成标准中文母语发音源 → 送入 **ElevenLabs Speech-to-Speech**（接口 `/v1/speech-to-speech/{voice_id}`，模型 **`eleven_multilingual_sts_v2`**）转换成 **Sarah（`EXAVITQu4vr4xnSDxMaL`）** 的音色（`voice_settings: {stability:0.68, similarity_boost:0.85, style:0.18}`）。
   - 实测用 ElevenLabs `scribe_v1` STT 回听校验：`我的 2026 一共消耗了 126.8亿 Token，发起了 17.0万次调用` **逐字正确**，不是外国人腔。
   - **Speech-to-Speech 不扣 ElevenLabs TTS 字符额度**（实测 `character_count` 不变）。
   - **英文轨（generic + personal）**：直接用 **Sarah**（`eleven_multilingual_v2`）原生英文 TTS，与中文是同一个声音形象。

**生成产物与额度现状**：
- 脚本：`tools/gen_voice_v2.py`（文案在 `tools/narration_script.json`，共 **20 条** `s00..s19`，按新剧集顺序排布在 96 BPM 小节网格上，并避开了四个谜题窗口）。日志：`assets/audio/gen_voice_v2.log`。
- 80 个音频文件已全部生成并校验存在、时长落在各自窗口内（0 溢出，最大填充比 0.969）：
  - 通用中文：`assets/audio/voice/zh/s00..s19.mp3`（**旧 V1 的 `voice/zh/` 和 `voice/en/` 文件已被覆盖成新通用轨**，旧 George 版本只存在于 Git 提交 `602c9d5` 中）
  - 通用英文：`assets/audio/voice/en/s00..s19.mp3`
  - 个人中文：`assets/audio/voice/personal_zh/s00..s19.mp3`
  - 个人英文：`assets/audio/voice/personal_en/s00..s19.mp3`
- `assets/audio/manifest.json` 的 `voice` 已更新：
  - `voice_id: 'EXAVITQu4vr4xnSDxMaL'`, `voice_name: 'Sarah'`, `defaultMode: 'generic'`, `modes: ['generic','personal']`
  - `cues` 有 20 条，每条含 `start, end, generic:{zh,en}, personal:{zh,en}, zh, en, files: { zh:{src,duration}, en:{...}, personal_zh:{...}, personal_en:{...} }`。
  - 另新增了一枚用 `eleven_text_to_sound_v3` 生成的机械定格音效 `sfx/odo_lock.mp3`（`sfx.odo_lock` 已加入 manifest）。
- `data/subtitles.json` 已更新为 20 条新字幕，每条含 `{id, start, end, zh, en, generic:{zh,en}, personal:{zh,en}}`（`zh/en` 字段镜像 generic 兼容旧代码）。单位与禁用词检查通过。
- **ElevenLabs 额度余量**：`character_limit = 32,000`，最后生成完 `character_count = 9,106`，**剩余约 `22,894` 字符**（另有 `edge-tts` 源音与 STS 不耗字符额度）。
  - 注意：用户指令提到「实时余额监控（<200元熔断）」——由于当前 Free 套餐无人民币余额计费，本项目脚本里采用的熔断线是：**剩余字符额度低于 `3,000` 时停止 TTS 生成并抛错**（见 `tools/gen_voice_v2.py` 的 `quota_check()`）。若后续换付费 Key，请补充人民币余额换算检查（如按字符单价折算 < ¥200 熔断）。

### 2.3 核心层（`src/core`、`src/shared`、HUD、`index.html`、`styles.css`）已完成的改造

1. **`src/core/timeline.js`**：
   - 新顺序 + 时间：
     - `prologue` `0–15`（duration 15，matchCut 0，keyZh `破壁点火`，shortZh `点火`）
     - `blackhole` `15–42.5`（duration 27.5，puzzle `18.5 / 24.5`，matchCut 1，keyZh `引力黑洞`）
     - `galaxy` `42.5–70`（duration 27.5，puzzle `20 / 24.5`，matchCut 2，keyZh `星系碰撞`）
     - `ocean` `70–97.5`（duration 27.5，puzzle `20.5 / 24.5`，matchCut 3，keyZh `潮汐与巨鲸`）
     - `clockwork` `97.5–122.5`（duration 25，puzzle `18 / 22`，matchCut 4，keyZh `算力机械钟表`）
     - `agi` `122.5–150`（duration 27.5，matchCut null，keyZh `AGI 未来与年度账单`）
   - 所有 `keyZh/keyEn` 与 `shortZh/shortEn` 均已去掉「第一幕/序幕/Act」等字样。
2. **`src/core/transition.js`（Match Cut 实现）**：
   - 导出类名仍为 `TransitionTunnel`（引擎不用改 import），构造签名 `(renderer, envMap)`。
   - 内部新建独立透明 WebGL 画布 `#match-cut-canvas`（1920×1080，位于 `#stage` 内 `#ui-root` 前面，CSS `z-index:4`，`#ui-root` `z-index:10`），输出预乘 alpha 混合的全屏 fragment shader。
   - 5 组模式 `uMode = 0..4`（由 `CHAPTERS[warpFrom].matchCut` 传给 `transition.render(t, dt, u, fromHex, toHex, mode)`）：
     - `0` 车轮光环收紧 → 黑洞光子环
     - `1` 吸积椭圆翻滚 → 旋涡星系旋臂
     - `2` 星云弧尾 → 海浪浪脊与鲸背弧
     - `3` 水波涟漪 → 金属雕花表盘刻度环
     - `4` 红宝石十字星芒 → AGI 方框超维光网
   - `render` 增加参数 `mode`（向后兼容），另提供 `hide()` 在非转场帧隐藏画布。
3. **`src/core/audio.js`**：
   - `this.voiceMode = 'generic'`，方法 `setVoiceMode('generic'|'personal')`；内部 `_trackKey()` 映射到 `zh / en / personal_zh / personal_en` 四个缓冲字典键。
   - `init` 预载全部 4 个轨道（每轨道 3 并发解码）。
   - Web Audio 实时合成机械滚轮声：`playOdoTick(speed01, intensity01)`（基于固定种子 LCG 噪声缓冲 + bandpass，按速度限制间隔 19–52ms，避免卡顿和爆音；受 `bgmEnabled` 控制，BGM 关时静音）与 `playOdoLock()`（优先播 `sfxBuffers['odo_lock']`，兜底合成金属 clack）。QA `dt=0` 或 `scrubbing` 时完全静音。
   - `_fireTimelineSfx` 已改成新时间轴音效时间点（`6.875` 点火、各 Match Cut 时刻 `13.5/41.0/68.5/96.0/121.0` 的 `warp` 音效、黑洞段 `21.0` 轻微氛围音、`87.2` 鲸鸣、`100.0` 齿轮、`124.7` AGI、`133.7` 星链）。
4. **`src/core/i18n.js`**：导出 `formatCalls(n, lang)`（zh `万`、en `K/M`）、`formatMoneyCny`、`formatCostPair(obj, currency, decimals)`、`USD_CNY = 6.704`，`STR` 增加 `currencyLabel / voiceModeGeneric / voiceModePersonal`。
5. **共享组件（`src/shared/`）**：
   - `brand-colors.js`：完整模型品牌色表 + `modelBrandColor(name, vendor)`、`brandKeyOf`、`brandSwatchStyle`。
   - `typo.js`：自注入基础样式，`biStackHTML(zh, en, opts)` / `escapeHTML` / `formatCalls` / `USD_CNY`。对应类名 `.bi-stack .bi-zh .bi-en`（中文在上大粗白，英文在下小字距宽、透明度 0.74）。
   - `odometer.js`：`createOdometer({parent, value, format, fontSize, color, glow, className, ctx})` → `{el, update(val, {dt, emitSound, settle}), setFontSize, setOpacity, dispose}`；`easeOutOdometer(x)`。
     - `placeOf` 小数权重 bug 已由主控修复。
     - **注意**：`prologue.js` 内部对滚轮列位移做了自己的覆写（gp-2 写的，效果正确），不必去动；新场景直接用标准 `createOdometer` 即可。
6. **`src/core/engine.js`**：
   - 配置读取：URL 参数（`?currency=CNY|USD`、`?voiceMode=generic|personal`、`?ratio=16:9|9:16` 或 `?portrait=1`）、`localStorage`（`ty_currency`, `ty_voiceMode`），默认 `CNY` + `generic`。
   - 公开方法：`setCurrency(c)` / `toggleCurrency()`、`setVoiceMode(m)`、`setRatio(r)`；快捷键 `C` 切币种、`U` 切旁白轨。
   - `init` 拉取 `data/billing.json` 存为 `this.billing`。
   - `_makeCtx` 提供给场景的新 API（V2 子 Agent 都在用）：
     - `ctx.currency`（getter）、`ctx.voiceMode`（getter）、`ctx.billing`（getter）
     - `ctx.formatCost(obj, decimals)`、`ctx.formatMoneyCny(cny, decimals)`、`ctx.formatCalls(n, lang)`、`ctx.biStack(zh, en, opts)`
     - `ctx.playOdoTick(s, i)`、`ctx.playOdoLock()`
   - `state`（`update(t, dt, state)` 第三参）也带了 `currency`、`voiceMode`。
   - `_activeSubtitle` 按当前 `voiceMode` 选 `cue.generic` 或 `cue.personal` 的中英文字幕；语音关闭时字幕照常显示。
   - `exportPoster(kind, lang, opts)` 已扩展为调用 `mod.renderPosterDataURL(kind, this.data, lang || this.lang, { currency: this.currency, billing: this.billing, ...opts })`——**当前 `agi.js` 的 `renderPosterDataURL` 只接收 3 个参数（JS 自动忽略第 4 参），所以暂时能跑但仍输出旧海报**，等 agi 重构接收第 4 参后即生效。
   - Match Cut 期间逻辑：引擎在每章最后 1.5s 调用 `_safeSceneFrame` 继续渲染底层场景并叠加 Match Cut 画布，`u >= 0.5` 切换场景实例并把新场景 `localT` 从 `0` 推进到 `1.2`。互动解谜 `lock (0.9s) → warp (1.5s)` 同样走 Match Cut（mode 取当前章的 `matchCut`）。
7. **HUD 与 9:16 竖屏适配（`index.html`, `src/ui/hud.js`, `styles.css`）**：
   - 顶栏右侧新增两个按钮（类名 `mini-pill`）：
     - `#btn-currency`：显示 `¥ 人民币` 或 `$ 美元`（`$ USD`），点击调 `toggleCurrency()`。
     - `#btn-voicemode`：显示 `通用旁白` 或 `本人旁白`（英文 `Generic VO` / `Personal VO`）。
   - 时间轴分段刻度 `.tl-marks` 已改为新边界 `10%, 28.33%, 46.67%, 65%, 81.67%`。
   - `window.__FILM__` 新增 `setCurrency`、`setVoiceMode`、`setRatio`。
   - **9:16 竖屏实现方式**：视口（或指定 `ratio:'9:16'`）进入 portrait 模式时，`#stage`（1920×1080）整体按高度放大 `s = vh/1080` 居中裁剪（露出逻辑横坐标 `x ∈ [656, 1264]` 的中心 608px），`#stage.is-portrait` 下的全局 HUD（顶栏、字幕、时间轴）通过 `--vis-x` 和 `--vis-w` 约束在中央条带内；隐藏 `.chapter-nav` 和 `.coverage-line` 防拥挤。`window.__FILM__.setTime(T, {ratio:'9:16'})` 可切换竖屏。

### 2.4 场景 V2 重构进度（6 个已完成 4 个）

子 Agent 是通过 `Agent` 工具的 `resume: "agent-<storeId>"` 恢复原会话记忆继续做的（子 Agent 的完整 ID 见第 5 节），每个都被要求只改自己的场景文件、并自行用专属端口单浏览器截图审查。

| 场景 | 状态 | 负责 Agent (resume ID) | 已完成内容与自检截图目录 |
|---|---|---|---|
| **prologue.js** 破壁点火 | ✅ V2 已重构 | gp-2：`agent-9cc9d5dc-1569-4380-9e40-9baffeaf26af` | `0–1.6s` 慢画 SVG 线稿 → `1.6–6.875s` 从容光学全息（扫描线、RGB 棱镜边、网格投影、挤出 3D）+ `biStack('破壁点火','BREAKWALL IGNITION')` → `6.875s` 点火（与引擎音效同步）→ `7.5–13.2s` 居中机械滚轮 `126.8亿 / 12.68B` 带哒哒声 → 片尾圆心在 `(960,540)`、外半径约 `335px` 的车轮光环锚点。自检图：`screenshots/v2_agent2/` |
| **clockwork.js** 算力机械钟表 | ✅ V2 彻底重做 | gp-5（原星系作者）：`agent-8ee5a817-48c6-40c9-86a6-42fdfe3f293c` | Haute Horlogerie 材质（Canvas 巴黎钉纹/日内瓦条纹/卷草雕刻贴图 bumpMap、拉丝鎏金、烤蓝钢、红宝石/蓝宝石金套筒轴承、螺旋游丝）；`0.6s` 涟漪金属锚点 → `1.2–5.5s` 贴地微距滑行+`3.0/4.1/5.2s` 摩天巨轮砸落震屏 → `5.6–15.2s` 三组居中滚轮大数 `17.0万/170K`、`5,176`、`126.8亿/12.68B`（双语 `biStack` 标签）→ `18–22s` A/B 相位缺口谜题（含 `.puzzle-auto-btn`）→ `22–25s` 宏大拉远展现悬浮巨表、`23.5–25s` 红宝石中心在 `(960,540)` 爆发十字星芒。自检图：`screenshots/v2_clockwork/`（含 16:9 和 9:16） |
| **blackhole.js** 引力黑洞 | ✅ V2 已重构 | gp-4：`agent-c13ab924-7d73-456a-a2d8-109f981a0bed` | Gargantua 吸积盘改用 Schwarzschild 测地线光线追踪（RK2 积分，0.75x 离屏 HalfFloat RT 合成进 Bloom+ACES，实测 GPU 约 13.3ms）；纯黑视界（中心像素 `0,0,0`）+ 细光子环 + **上下双拱引力透镜 + 横贯赤道薄盘 + 多普勒白金/橙红** + 星点爱因斯坦弧。片头视界在 `(960,540)` 半径约 `245px` 锚点；所有大卡片移除，核心数字与标签收在中央 `x∈[700,1220]`：滚轮 `91.29%` → 缓存读取 `97.2亿 / 13.14B` → 模型光谱（9 段品牌弧 + 3×3 色标，GLM 白边黑芯）→ 15.1% 暗纹扇区与 3 行 `未覆盖/Uncovered` 和 `未覆盖 ≠ 0`（真实 `19.1亿`/`15.1%`）；片尾吸积椭圆锚点接星系旋臂；瞄准镜谜题保留。自检图：`screenshots/v2_blackhole/`（含 16:9、9:16、Match Cut） |
| **galaxy.js** 星系碰撞 | ✅ V2 已重构 | gp-7：`agent-9e7c39b3-5dc2-41a5-b4a7-cbf3f0dd9d26` | 双星系约 30–45° 空间倾角斜向切入合并（作者实测法线夹角约 54°、屏幕椭圆比 0.50 vs 0.32 防侧视成线）、弧形潮汐尾 + 引力星桥、暖金白核 + `#5d7bff/#a47bff` 旋臂 + 暗尘埃遮挡带；3D 穿行星桥运镜；删除左右固定卡片，居中标题与标签（玻璃底双行标签两侧排布 + 中央大卡聚焦）；**账单价值面板（local 10.65–15.7s）**：滚轮随 `currency` 切 `¥40,216` / `$5,999`，含明细/工作区 Agent 估算说明与订阅另计、原记录费用小字；保留四连拍闪切（17.6–19.6）与三星谜题（`.gx-star-btn`、`.puzzle-auto-btn`）；片尾收束成 `(960,~515)` 蓝白星云浪脊。自检图：`screenshots/v2_galaxy/` |
| **ocean.js** 潮汐与巨鲸 | ❌ **未做 V2**（仍是 V1 旧版） | 建议恢复 gp-3：`agent-366023dd-c0a5-4ad8-9ac4-e1e289e0ab8a` | 现在 ocean 被引擎放在全局 `70–97.5`（local `0–27.5`）。它还是上一轮 V1 精修后的样子：有「7月真实0」大特写卡片、字幕与旁白 cue 已换而旧 DOM 上仍有旧报幕字（需排查）、末尾仍是旧水帘门而不是中心涟漪锚点。下面第 4 节已写好现成任务提示词。 |
| **agi.js** AGI 未来与海报 | ❌ **未做 V2**（仍是上一轮版本） | 建议恢复 gp-8：`agent-105694c4-6b51-47dd-b7c4-ffac35804e36` | 当前 `agi.js` 是 12-24 12:05 gp-8 做的版本：天空深蓝、超立方体、量子鹈鹕宽 ~570px、画廊纯深夜底都很好，**但**：① 顶部/场景标题可能带「第五幕 / Act V」类报幕字（需删除）；② 片头未对齐 Match Cut 4 的 `(960,540)` 星芒锚点；③ **两张海报仍是旧版高密度文案**（未做减法 50%、星图字体未放大 1.5–2x、未支持 `currency` 人民币/美元与 `billing` 数据、页面内预览 canvas 未随币种切换重绘）。下面第 4 节已写好现成任务提示词。 |

### 2.5 子 Agent 会话 Resume ID 清单（全部实测可用）

用 `Agent` 工具参数 `resume: "<下表 ID>"`、`subagent_type: "general-purpose"`、`run_in_background: false` 即可恢复各自会话记忆（**一次并行最多 2 个**，否则容易触发 429 频限；429 若出现会提示下一重置时刻）：

| 子 Agent 名字 | Resume ID | 原负责 / 擅长 |
|---|---|---|
| general-purpose-2 | `agent-9cc9d5dc-1569-4380-9e40-9baffeaf26af` | prologue（已完成 V2）/ clockwork 前作者 |
| general-purpose-3 | `agent-366023dd-c0a5-4ad8-9ac4-e1e289e0ab8a` | **ocean.js 原作者（待恢复做 V2 海洋）** |
| general-purpose-4 | `agent-c13ab924-7d73-456a-a2d8-109f981a0bed` | blackhole（已完成 V2） |
| general-purpose-5 | `agent-8ee5a817-48c6-40c9-86a6-42fdfe3f293c` | clockwork（已完成 V2）/ galaxy 原作者 |
| general-purpose-7 | `agent-9e7c39b3-5dc2-41a5-b4a7-cbf3f0dd9d26` | galaxy（已完成 V2） |
| general-purpose-8 | `agent-105694c4-6b51-47dd-b7c4-ffac35804e36` | **agi.js 与双海报作者（待恢复做 V2 海报/终章）** |

各子 Agent 原始 V1 任务书备份在 `docs/subagent-briefs/general-purpose-N.md`；主控维护的共享契约：
- `docs/V2-CONTRACT.md`（**接手人与场景子 Agent 都必读**！含新剧集顺序、居中与 9:16 安全区 `x∈[656,1264]`、上下文新 API、数字/币种规则、5 组 Match Cut 精确锚点像素、测试选择器、截图方法）
- `docs/subagent-briefs/STATE-NOW.md`（早前的 V1 主控状态说明，部分内容已被 `docs/V2-CONTRACT.md` 取代，以 `V2-CONTRACT.md` 为准）

---

## 3. 还有哪些问题 / 风险（按优先级列出）

1. **海洋 `ocean.js` 与 AGI `agi.js` 尚未做 V2 重构**（最大缺口）：
   - 海洋仍有「7 月特写卡片」与旧镜头，未按 V2 做「低空高速滑行→随光桥拉升→环绕跃出巨鲸→冲入雷暴」长镜头，片尾也没有中心 `(960,540)` 半径约 `150px` 的发光涟漪锚点。
   - AGI 海报未做减法与大字号、未接 `currency`（人民币/美元）和 `data/billing.json`。
2. **`tools/qa_capture.mjs` 与 `tools/qa_functional.mjs` 仍是 V1 时间轴和幕序硬编码**：
   - 比如 `qa_functional.mjs` 的单位检查表是 `[[6,'prologue'],[25,'clockwork'],[45,'ocean'],[88,'blackhole'],[106,'galaxy'],[138,'finale']]`——现在 `T=25` 是黑洞、`45` 是星系、`88` 是海洋、`106` 是钟表，会直接误判。
   - 四个谜题的测试循环、`工作区 Agent` 未覆盖检查的全局时间、FPS 采样点（`ocean_storm` 原 55 → 现在海洋全局 `70+15=85`；`blackhole` 原 73 → 现在 `15+6=21`；`galaxy` 原 104 → 现在 `42.5+9≈52`）、恒星点击谜题的全局起点都需要更新。
   - 建议**顺便在 `qa_functional.mjs` 增加以下新 V2 断言**：
     - 可见 DOM 不含报幕文字正则：`第[一二三四五]幕|第[一二三四五六]幕|ACT\s+[IVX]+\b|Chapter\s*\d+|Prologue`（注意别把代码内部 `id` 查进去，只查可见文本节点）。
     - 默认 `currency === 'CNY'`，`#btn-currency` 点击后变 `USD` 且星系/海报的金额符号变 `$`，再点切回 `¥`。
     - `voiceMode` 默认 `'generic'`，`#btn-voicemode`（或 `setVoiceMode`）切换后字幕文本从 generic 切到 personal（且 personal 字幕含 `126.8亿` 或 `17.0万` 等数字，generic 字幕不含阿拉伯数字数值——注意 `s13` generic 没有数字，`s00` generic 是「这是你的 2026」有年份，别把 2026 误伤为具体数值）。
     - 保留原有 `.gx-star-btn`、`.puzzle-auto-btn`、海报 1600×2200 双 canvas 非空、下载按钮（文案正则 `/导出总账单|Receipt PNG/i`、`/导出星图|Star Map PNG/i`）、`.film-replay-btn`、Voice/BGM 独立开关测试。
     - 注意：V2 海报按钮如果改了文案，必须保证还能匹配上面两个正则（或同步修改测试正则）。
3. **Match Cut 叠层与场景 DOM 的层序问题（已知待修）**：
   - 目前 `#match-cut-canvas` 在 `#stage` 下（`z-index:4`），而 `#ui-root` 在 `z-index:10`（里面装 `#scene-overlays` 和 `#global-hud`）。结果转场叠层**盖不住场景自己的 DOM 卡片/标签**（gp-4 实测 `T=41.8` 截图上方能看到 `galaxy.js` 的 DOM 面板），但全局 HUD 也在上面。
   - **推荐修法**（修改 `src/core/transition.js` 构造器 + 少量 CSS，勿乱改其它核心）：把 `#match-cut-canvas` **插入 `#ui-root` 内部、`#scene-overlays` 之后、`#global-hud` 之前**，设 `position:absolute; left:0; top:0; width:1920px; height:1080px; z-index:5; pointer-events:none;`（并确保 `#scene-overlays` `z-index:1`、`#global-hud` `z-index:20`）。这样 Match Cut 叠层**会盖住正在切换的场景 DOM 覆盖层**，但不会盖住顶部控制栏与底部字幕，视觉干净。改完后重拍 5 个切点的转场帧验证。
4. **`prologue.js` 覆盖了 odometer 内部列位置**：组件 `placeOf` 小数 bug 已修好，但 prologue 里还有一层本地覆写。当前效果正确（自检图已验证 `126.8亿` 定格准确），保持现状即可，不要顺手删它导致 prologue 数字错位。
5. **个人旁白成本句固定按人民币朗读**：
   - `personal` 中文轨 `s09` 语音读的是「人民币约一万六千元」（字幕同时写了 `¥40,216（约 $5,999）`）。当用户同时开启 `personal` + `currency=USD` 时，语音仍是中文人民币读数而屏幕显示美元——属于可接受的个人中文发片轨默认设定，但如果用户后续提出，可在提示里说明或把该句改为不带币种的「刊例价折算数字已经在屏幕上亮起来了」（不建议现在改，除非用户要求）。
6. **黑洞小遗留**：gp-4 报告 `t≈6–14` 极向喷流与盘心叠加处可能仍有细竖向亮柱（最新 V2 已删掉旧喷流竖光带，需主控复看 V2 截图确认已消失）；gp-4 英文缓存读取为 `13.14B`、输出为 `101.90M`（它按 `data/yearbook.json` 真实字段输出，主控在自检提示里写的 `1.31B / 102.00M` 是笔误，子 Agent 用真实数据是对的，**请保留真实值不要改成笔误值**）。
7. **9:16 竖屏是「中心裁剪」而非独立竖版重排**：竖屏只显示逻辑中央 `608px` 宽（`x∈[656,1264]`）的内容，超出这个区域的左右两侧环境细节会被裁掉（这是为抖音竖屏画幅做的居中构图方案）。所有 V2 场景都被要求把核心标题与核心数字收在 `x∈[700,1220]`、`y∈[200,915]`。验收时需要逐张检查海洋与 AGI 的 9:16 构图。

---

## 4. 剩余任务执行顺序（含可直接使用的子 Agent 恢复提示词）

建议严格按顺序执行，**子 Agent 每批最多并行 2 个**（防 429），执行期间遵守单进程/单浏览器串行内存保护规则：

### 第一步：恢复 gp-3（海洋）与 gp-8（AGI/海报）完成剩余 2 个场景 V2
这两个子 Agent 互不写同一文件（gp-3 只改 `src/scenes/ocean.js`，gp-8 只改 `src/scenes/agi.js`），可以并行（一个端口 `4253`、一个端口 `4258`）。

**给 gp-3 的提示词（resume: `agent-366023dd-c0a5-4ad8-9ac4-e1e289e0ab8a`）：**

```text
导演级 V2 精修任务：重构第二幕（注意新序列里是第 4 段、全局 70–97.5s）海洋 `src/scenes/ocean.js`（你写的文件，只允许改这一个文件）。

必读（根目录 `token-yearbook-2026/`）：
1. `docs/V2-CONTRACT.md`（全文精读！新剧集顺序、居中主体、上下双语 biStack、机械滚轮 createOdometer + 哒哒声、数字单位与 万 规则、Match Cut 首尾锚点、硬约束、测试选择器、截图方法）。
2. 读你现有的 `src/scenes/ocean.js`。

V2 位置：海洋现在是第 4 段，全局 `70–97.5s`（local `0–27.5`），前一幕是**星系碰撞**（片尾是横贯屏幕的蓝白星云弧尾），后一幕是**算力机械钟表**。`id:'ocean'`, `duration:27.5`, `puzzleStart:20.5`, `solveAt:24.5` 不变。所有虫洞/隧道已删。**严禁出现「第二幕/第三幕/Act II/Act III」等报幕字**，严禁左上角固定大卡片（要把核心标题与核心数字放到画面正中安全区 `x∈[700,1220]`、`y∈[200,915]`，整体宽 ≤520px，让鹈鹕在边缘/侧翼/前景引路不挡文字）。

V2 必做要点：
1. **跳过 7 月空白特写**：删除/取消「7月真实0」大卡片与停驻特写！镜头时间航线流畅掠过 7 月低谷（不在 7 月停留、不推近），最多只在底部一条**极细时间刻度线**（逻辑 y≈908 细线 + 一个很小的灰色缺口刻度，字号小、低调）标出 7 月静默位置；7 月仍是真实 0（数据不篡改），把镜头和情绪留给有密度的月份、122 天连击光桥与 11.19 雷暴巨浪峰值。
2. **废除左上角固定面板，核心数字居中滚轮**：之前互斥的数据卡不再贴左上，改成画面正中 `createOdometer`（`import { createOdometer, easeOutOdometer } from '../shared/odometer.js'`）机械滚轮 + `ctx.biStack` 上下双语标签（中文在上大粗，英文在下约72%透明度，禁止 `·` 拼接）：
   - local 约 `2–7s`：258 活跃日潮汐柱森林低空掠过，中心滚轮 `258`（标签 `ctx.biStack('年度活跃日','ACTIVE DAYS')`）；
   - local 约 `7–13s`：122 天连胜极光天桥高光时刻，中心滚轮 `122`（配后缀天/`DAYS` 注意别超宽，标签 `ctx.biStack('最长连续连击','LONGEST STREAK')`）；
   - local 约 `14–20s`：11.19 峰值风暴段，中心主滚轮滚到 `2.76亿`（zh 用 `ctx.formatToken(v,'zh')`，滚到 `5.2e8` 显示 `2.76亿`）/ 英文用 `ctx.formatToken(v,'en')`（en 为 `M`，英文不得出现 `亿`），下面配小一号当前语言的调用数（中文 `3,700次`、英文 `3,700 calls`，注意 3,700 小于 1 万所以直接数字不加万）+ 上下双行标签（中文 `十月二十日 单日峰值` / 英文 `OCTOBER 20 DAILY PEAK`，中文行内不要出现 `·`）。滚轮给 `update` 传真实 `dt`（QA `dt=0` 静音）触发哒哒与定格声。
3. **电影级流畅长镜头运镜（告别固定高空视角）**：相机关键帧 Hermite/Catmull 平滑插值（纯 `t` 函数，不用累加积分）：
   - 片头 `0–1.2s`：从一道深蓝巨浪浪脊弧横贯屏幕（波峰在 `y≈480–560`）和偏右处升起的巨鲸背部弧线（对齐星系星云尾 Match Cut mode 2 锚点）平滑下潜贴到海面低空；
   - `1.2–7s` **贴近海面低空高速滑行**（镜头离浪面极低，前景浪花飞沫掠过，远处潮柱向后飞驰）；
   - `7–12s` **随 122 天极光天桥仰角拉升**滑翔（你之前做的加宽发光极光桥面与帘幕保留，270 潮柱律动点缀中远景，不要被浓雾盖住）；
   - `12–18.5s` **环绕跃出水面的发光数据巨鲸做弧线跟拍**：巨鲸大而有发光鱼身纹路与尾流（你现在的发光巨鲸已很好，把它在构图里放大突出），镜头绕跃出抛物线做丝滑弧线跟随，鹈鹕在侧翼掠过不抢主体；
   - `18.5–24.5s` 冲入 **11.19 峰值雷暴核心**（乌云、细丝闪电、斜雨丝，11.19 金色峰值能量柱放在侧后方烘托中心文字而不糊白），并在 local `20.5–24.5` 进入 **1·2·3 共鸣涟漪谜题**：3 个共鸣环清晰可点、编号清楚、hint 金色提示环，保留带类名 **`puzzle-auto-btn`** 的自动按钮，`triggerSolve` 幂等、互动模式只回调一次 `ctx.onPuzzleSolved()`。
4. **片尾锚点（local `25.5–27.5s`）**：巨鲸潜入/摆尾后在画面正中心 `(960, 540)` 激起一圈极亮的发光圆形涟漪，圆心对准 `(960,540)`、主发光环半径约 **`150px`**（外围水波细腻扩散），让引擎 Match Cut mode 3 把这圈圆环无缝凝固成金属雕花钟面。不要再用粗大白色水柱冲屏抢镜（`waterColumn` 保持低亮或收束进涟漪）。

自检（认真迭代至少 2 轮）：
- 专属端口 **4253**，临时脚本放 `/tmp`（不改 `tools/*`），截图放 `screenshots/v2_ocean/`。单浏览器串行、用完关闭并杀掉 4253 临时服务；不动 4188 端口；launch 参数带 `'--use-angle=metal'`。
- 横屏 16:9 逐张 ViewImage（`setTime` 传 `70 + local`，`forceScene:true`）：`local = 0.5`（浪脊与鲸背锚点）、`4.5`（低空滑行+270）、`10.0`（极光天桥+120）、`16.5`（巨鲸跃出环绕）、`18.0`（雷暴峰值 2.76亿 zh 与 en）、`22.0`（谜题，含 `{mode:'interactive',puzzleActive:true,hint:1}` 与 en 版）、`26.6`（中心发光涟漪锚点）。竖屏 9:16（`1080×1920`，`opts.ratio='9:16'`）拍 `4.5, 10.0, 18.0, 22.0` 的 zh/en，确认中心数字与标签完整在竖屏中央可见条带内、不碰顶栏字幕。拍一张 `T=96.5, forceScene:false` 看 Match Cut。
- 跑 `node --check src/scenes/ocean.js` 与 `python3.12 tools/qa_static.py` 确保本文件 0 问题（严禁 `Math.random` 字面量含注释、严禁「口径」）。
- 回复 <400 字中文说明改动、截图路径与遗留问题。
```

**给 gp-8 的提示词（resume: `agent-105694c4-6b51-47dd-b7c4-ffac35804e36`）：**

```text
导演级 V2 精修任务：重构终章 `src/scenes/agi.js`（场景 + 两张可导出分享图海报，只允许改 `src/scenes/agi.js` 这一个文件）。

必读（根目录 `token-yearbook-2026/`）：
1. `docs/V2-CONTRACT.md`（全文精读！新剧集顺序、禁报幕、居中与上下双语、机械滚轮、数字单位与币种切换、Match Cut 锚点、硬约束与测试选择器、截图方法）。
2. 读你现有的 `src/scenes/agi.js`。

背景变化：
- AGI 仍是最后一段（全局 `122.5–150s`，local `0–27.5`），前一幕已改成**算力机械钟表**（片尾是中心红宝石爆发的十字星芒），Match Cut mode 4 会把十字星芒展开成光网。所有虫洞隧道已删。
- 引擎现在调用你的导出函数为 `renderPosterDataURL(kind, data, lang, opts)`（**新增第 4 个可选参数 `opts`**，含 `opts.currency`（`'CNY'` 或 `'USD'`，默认 `'CNY'`）与 `opts.billing`（`data/billing.json` 对象；若缺省请 fallback 到 `import { BILLING_FALLBACK } from '../shared/billing-fallback.js'`））。`agi.js` 的类方法 `exportPoster` 与内部预览 canvas 绘制也要把 `ctx.currency` 和 `ctx.billing` 传进去。

V2 任务清单：
1. **场景清理与片头锚点**：
   - 删除所有「第五幕 / Act V / 第五幕…」报幕字样，标题用 `AGI 未来` / `AGI HORIZON` 上下双行（`ctx.biStack`）。Part A 你之前做好的深午夜靛蓝天空、超立方体、宽 ~570px 量子鹈鹕主体与光网保留优点。
   - **片头锚点（local `0–1.2s`）**：十字星芒从屏幕正中心 `(960, 540)` 绽放并展开为超立方体/光网线框（衔接钟表红宝石星芒 Match Cut mode 4），local 1.2s 后平滑过渡到正式 AGI 运镜，不要生硬跳切。量子鹈鹕继续放在偏右/侧翼位置当视觉引导，**中心标题/核心数据放在中央安全区 `x∈[700,1220]`（宽 ≤520px）不与鹈鹕重叠、不挡字**。
   - 若 Part A 还有展示大数字，尽量用 `createOdometer` 或清晰的居中大字 + `biStack` 上下双语标签。

2. **两张分享图「大刀阔斧做减法」**（Canvas 保持 `1600×2200`）：

   **A. 年度总账单 `receipt`（砍掉 ≥50% 冗余文案与装饰，大留白）**：
   - 只保留 **4–5 组核心指标**，大面积留白（深空哑光高级背景，只有极细微光点缀，删掉密集网格/满屏装饰框/长表格/长段落脚注）：
     1. 顶部极简品牌小字（`TOKEN YEARBOOK 2026` 小字）+ 居中大标题**上下双行**：中文主行更大更粗（如 `2026 年度算力账单`，zh 场景可显示 `2026 年度算力账单`，en 场景或双语模式下仍遵守中文在上英文在下），英文副行小一号、字距宽、`rgba(...,.72)`（`ANNUAL COMPUTE LEDGER`）；下面一行极小的统计日期 `2026.01.05 – 12.27`。
     2. **核心① 总 Token**：超大主数字 `126.8亿`（zh）/ `12.68B`（en）（建议 200–240px，高对比白/金），标签上下双行（中文 `年度 Token 总量` 在上，英文 `ANNUAL TOKENS` 在下）。
     3. **核心② 总调用（万为单位）**：大数字 `17.0万`（zh，**绝不能用 `0.2M` 或 `17.0万M`**）/ `170K`（en）（`formatCalls` 逻辑：zh ≥1万用 `万`，百万级用 `100万` 这种写法），旁边或下方带一组稍小的 `5,176`（标签中文 `年度会话` 上、英文 `SESSIONS` 下）。
     4. **核心③ 活跃日与最长连击**：`258` 与 `122` 两组大数字并排成一组（下方标签中文在上英文在下，如 `活跃日 / ACTIVE DAYS` 拆两行不写 `/`，`最长连击 / LONGEST STREAK` 拆两行）。
     5. **核心④ Top 3 模型色条**：从 `data.models` 里取真实排名前 3 的模型，用 `import { modelBrandColor } from '../shared/brand-colors.js'` 取色画 3 段或 3 条精致横色条（**GLM 色条必须是黑芯 `#090A0E` + 醒目白描边/白外发光 `#FFFFFF`**；其余如 Claude `#D97757`、DeepSeek `#4D6BFE`、Gemini 蓝紫渐变等按色表），色条下标注模型简称与其 Token 占比（字大清晰，上下双行或单模型名+百分比）。
     6. **核心⑤ 成本类型标注**：一组清晰大数字 + 上下双行标签显示 **API 刊例价折算价值**：随 `currency` 在人民币 `¥40,216`（或 `¥16,029.51`）与美元 `$5,999`（`$5,999.04`）之间切换（从 `billing.apiValue.totalCny / totalUsd` 读）。中文行写「API 刊例价折算价值」（可另起一小行中文或同一中文副句「订阅费用另计」，但**严禁出现禁用词「口径」**），英文行写 `API LIST-PRICE VALUE`（`Subscriptions billed separately` 可放更小副行英文，**不要中英左右用 `·` 拼**）。可选在极小注里保留原记录局部费用区分（随币种切 `¥579` 或 `$86.40`，字不必大，省得占版面；不想放可放底部说明行）。
   - **底部只留一行极小浅色字**（约 24–26px，低亮浅灰蓝）：一句话标注统计区间与数据覆盖/工作区 Agent 拆分按比例估算说明（按 `lang` 用对应语言，≤65 字，**不出现「口径」二字**）。
   - 主数字字号要夸张清晰、留白 ≥45%，手机小屏一眼读懂。

   **B. 算力星图 `starmap`（保留骨架，删减杂项，文字放大到 1.5–2 倍）**：
   - 保留当前 12 个月星环 + 7 月真实 0 缺口 + 中心 medallion 的核心星盘视觉骨架（现在星盘本身很好看）。
   - **删掉外圈琐碎刻度数字、弱关联小标签和多余装饰线**，只保留核心星团/峰值节点与主力模型节点（外圈来源节点最多保留 3–4 个核心的，且放大后引线互不交叉）。
   - **所有保留下来的文字字号放大至原来的 1.5x–2x**：
     - 顶部主标题改为**中文主行在上（约 72–84px 加粗）+ 英文副行在下（约 34–42px 字距宽 72% 透明）**（严禁 `·` 拼接）；日期行也放大到约 32–36px。
     - 月份标签（`1月`..`12月` 与对应英文，中英上下两行堆叠或直接当前 `lang` 的放大字号）放大到 **40–50px 加粗**，数值 `24.6亿`（zh）/`2.46B`（en，注意 en 用 `formatToken`）用**加粗 44–56px**。
     - 中心 medallion 主数字 `126.8亿` / `12.68B` 放大到 **130–160px**，中心上方标签用 `biStack` 风格上下双行（中文大英文小）且不压内部线条。
     - 峰值标签（10月 `24.6亿` / `$` 无关只是 Token）、7 月真实 0 标记、工作区 Agent `未覆盖` / `Uncovered` 标签都放大到 **40–52px 加粗**并放在不互相重叠的位置（上一轮已修过 `10月 24.6亿` 与 `OCT` 重叠，放大字号后请重新检查全部角度位置！）。
   - 用实际导出的 PNG 放大逐张检查：所有文字不重叠、不出画、不压中心数字，手机缩略图下也清晰。

3. **页面上预览与交互兼容性（千万别破坏）**：
   - 页面上两张预览 `<canvas>` 仍保持 `1600×2200` 像素；当 `ctx.currency` 变化时（在每帧 `update` 里对比 `this._lastPosterCurrency`）**自动重绘这两张预览 canvas**，使画廊展示的海报金额也随人民币/美元切换同步变化。
   - 保留按钮文案匹配正则 `/导出总账单|Receipt PNG/i` 与 `/导出星图|Star Map PNG/i`（建议直接用 `导出总账单 PNG` / `导出星图 PNG` 和英文 `Receipt PNG` / `Star Map PNG`），按钮里可注明当前币种（如 `导出总账单 PNG（¥）` / `导出总账单 PNG（$）`，注意仍匹配正则）。
   - 下载 PNG 文件名以 `.png` 结尾（可带 `-cny`/`-usd`）。保留 `.film-replay-btn` 类名、Replay 逻辑、`renderPosterDataURL(kind, data, lang, opts)` 具名导出（同步返回 dataURL，向后兼容 3 参数调用）。

自检要求：
- 专属端口 **4258**，临时脚本放 `/tmp`（不改 `tools/*`），截图放 `screenshots/v2_agi/`。单浏览器串行、用完关闭并杀掉 4258 临时服务；不动 4188 端口；用 `'--use-angle=metal'`。
- 横屏 16:9 场景截图（`setTime` 传 `122.5 + local`，`forceScene:true`）：`local = 0.5`（片头星芒展开锚点）、`6.0`（超立方体与光网）、`8.5`（量子鹈鹕 hero + 中心标题，zh 与 en）、`14.0`（终章画廊 CNY 与切到 USD 各一张，zh 与 en）。竖屏 9:16（`1080×1920`，`opts.ratio='9:16'`）拍 `8.5`（zh/en）与 `14.0`（zh/en），确认无文字被裁。拍 `T=121.8, forceScene:false` 看钟表星芒→AGI Match Cut 效果。
- 用 `window.__FILM__.exportPoster('receipt', 'zh', {currency:'CNY', billing: ...})`（或在页面 evaluate 里 fetch `./data/billing.json` 后传给 `window.__FILM__.exportPoster`）实际导出 **receipt zh CNY / zh USD / en CNY / en USD** 和 **starmap zh / en** 共 6 张 PNG 原图存到 `screenshots/v2_agi/posters/`，逐张用 ViewImage 检查字号、留白、重叠与币种符号正确。
- 在页面点真实下载按钮验证能触发 PNG 下载（或用 QA 脚本验证），确认 `.film-replay-btn` 点击回到 T<2s。
- 跑 `node --check src/scenes/agi.js` 与 `python3.12 tools/qa_static.py` 确认本文件 0 问题。回复 <400 字中文说明成果、截图与海报路径、遗留问题。
```

### 第二步：修 Match Cut 层序与引擎细节（小改动）
1. 按第 3 节第 3 条建议，把 `#match-cut-canvas` 放到 `#ui-root` 内部 `#scene-overlays` 与 `#global-hud` 之间（`z-index` 高于 `#scene-overlays`、低于 `#global-hud`），确保转场时旧/新场景 DOM 标签被 Match Cut 干净遮住、全局 HUD 依然可见。
2. 检查 `styles.css` 里 `#scene-overlays` / `#global-hud` 的层级（`#scene-overlays` 默认 `z-index:auto`，`#global-hud` 已是 `z-index:20`，给 `#scene-overlays` 显式设 `z-index:1` 更稳）。
3. 顺手 `grep -rn "第一幕\|第二幕\|第三幕\|第四幕\|第五幕\|ACT I\|ACT II\|ACT III\|Act I\|Chapter 1\|Chapter 2\|Prologue" src/`（排除注释）排查场景里残留的报幕字符串并清除（注意 `src/core/timeline.js` 里应该已无；场景 `keyZh` 若带报幕一并改净）。

### 第三步：更新 QA 脚本并做双画幅（16:9 与 9:16）全片验收
1. 改 `tools/qa_capture.mjs` 的 `ALL_SHOTS` 全局时间为新时间轴（用 `CHAPTERS` 起止 + local 计算更稳）：
   - 序幕建议点：`0.8`（线稿）、`3.2`（全息 zh/en）、`7.5`（点火后冲刺）、`11.0`（滚轮定格 zh/en）
   - 黑洞建议点（全局 = `15 + local`）：`15.5`（视界锚点）、`20.5`（`91.29%` 滚轮）、`26.0`（缓存读取 zh/en）、`31.0`（模型色标含 GLM）、`35.5`（暗区+谜题 interactive）、`41.8`（Match Cut）
   - 星系建议点（全局 = `42.5 + local`）：`43.0`（旋臂锚点）、`45.5`（3D 倾角逼近）、`51.0`（碰撞尾+星桥）、`56.0`（账单 CNY zh）、`56.0`（账单 USD + en）、`60.0`（星云标签）、`61.0`（风格闪切 2–3 个代表）、`63.5`（三星谜题）、`69.0`（星云尾锚点）
   - 海洋建议点（全局 = `70 + local`）：按 gp-3 完成后自检点（浪脊、低空 270、光桥 120、跃鲸、雷暴 2.76亿 zh/en、谜题、中心涟漪锚点）
   - 钟表建议点（全局 = `97.5 + local`）：`98.1`（金属圆环锚点）、`100.0`（微距地面）、`100.75`（巨轮落地）、`105.0`（`17.0万`）、`108.0`（`5,176`）、`111.0`（`126.8亿` zh/en）、`117.0`（谜题）、`120.5`（巨表拉远）、`122.1`（红宝石星芒）
   - AGI 建议点（全局 = `122.5 + local`）：`123.0`（星芒展开）、`128.5`（超立方体+光网）、`131.0`（量子鹈鹕 zh/en）、`138.0`（终章画廊 zh/en）
   - `qa_capture.mjs` 末尾的海报导出已通过 `window.__FILM__.exportPoster` 走 engine，拿到 CNY 默认；建议额外再导出 2 张 USD 海报（传 `opts` 或切 currency）核对。
2. 改 `tools/qa_functional.mjs`（参考第 3 节第 2 条）并跑通 **23+/23+**（含新增币种与 voiceMode 测试）。注意：
   - 四个谜题的测试顺序按新剧集顺序：`blackhole`（idx 1，puzzle 全局 `15+18.5=33.5`）、`galaxy`（idx 2，puzzle 全局 `42.5+20=62.5`）、`ocean`（idx 3，puzzle 全局 `70+20.5=90.5`）、`clockwork`（idx 4，puzzle 全局 `97.5+18=115.5`）。它们激活后点击 `.puzzle-auto-btn` 都会跳到下一个 `chapterIndex + 1`（钟表跳到 idx 5 AGI）。
   - FPS 采样用 `--use-angle=metal`（脚本已加），目标 60fps；黑洞 V2 用了光线追踪 RT（0.75x），若 FPS 掉到 45–55，把黑洞离屏 RT 分辨率系数降到 0.6x 或微调积分步数（找 gp-4 恢复帮忙调也可以）。
3. 跑 `python3.12 tools/qa_static.py`（确认 0 failures）和 `python3.12 tools/make_sheet.py final`（脚本已修过不会自拼 `sheet*.png`）。
4. **按用户指令第 5 节强制要求**：对核心模块（1.6s 全息开场、引力透镜黑洞、3D 倾角星系碰撞、华丽珠宝钟表微距与拉远、精简总账单与大字号星图海报、海洋长镜头）分别输出 **16:9 横屏（1920×1080）与 9:16 竖屏（1080×1920）** 关键帧与联系表，**在主会话里用汇报把图片路径列给用户核验画质与排版**（竖屏截图用 `opts.ratio:'9:16'`、viewport `1080×1920`）。

### 第四步：文档收尾
- 更新 `README.md` 与 `NOTES.md` 为 V2 内容（新幕序、Match Cut、voiceMode 双轨、Sarah 音色 + 中文 edge-tts→ElevenLabs STS 管线、人民币默认/美元切换与 6.704 汇率、新账单口径——文档正文可用正常术语但不要在 UI 里写禁用词、1600×2200 新海报、16:9 与 9:16 截图目录）。
- 若用户要求再做 git 提交（**未经用户明确要求不要擅自 commit**）。

---

## 5. 环境、工具与操作铁律（后续 Agent 必读）

### 5.1 硬红线（来自仓库 `AGENTS.md` 与本项目经验）
1. **Python 解释器**：macOS 默认 `python3` 是 3.14 有兼容问题，**一律使用 `python3.12`**。
   - 若要跑 `edge-tts`（`tools/gen_voice_v2.py`），用装好了 `edge_tts` 的虚拟环境：**`/tmp/edgevenv/bin/python`**（主控已创建并安装好）。若 `/tmp/edgevenv` 被系统清理，用 `python3.12 -m venv /tmp/edgevenv && /tmp/edgevenv/bin/pip install edge-tts` 重建。
   - 若脚本里需要同时用 numpy/PIL（如 `tools/make_sheet.py`、`tools/build_billing.py`），继续用 `python3.12`（`/tmp/edgevenv` 里没装 PIL/numpy）。
2. **Node 与 Playwright**：
   - Node：`node`（npm 在 `/opt/homebrew/bin/npm`）。项目无 `bun`，不要调用 `bun`。
   - Playwright 模块绝对路径：`<playwright>/index.mjs`（`import { chromium } from '<playwright>/index.mjs'`）。
   - 浏览器可执行文件：`<chrome-headless-shell>`（Playwright 默认缓存里可能没有它想要的 1254 版本，所以**必须显式传 `executablePath`**）。
   - 必传 launch args：`['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required']`。**不加 `--use-angle=metal` 会用 SwiftShader 软件渲染，帧率只有 3fps**；加上后在 Apple M2 上是真 GPU（60fps）。
3. **内存保护与并发**：本机内存有限。默认单进程单线程串行；**任何时刻只开一个 Chromium 实例，用完 `await browser.close()` 并 `server.kill()` 杀掉临时静态服务器子进程**；子 Agent 临时服务器绑定 `HOST=127.0.0.1` 和各自专属测试端口。**绝不要杀端口 4188 的对外服务**（PID 23545）。
4. **子 Agent 429 频限**：并行 4 个容易触发 429；**分批每批 2 个并行**最稳。若遇到 429 提示重置时间，可以主控自己直接改剩余小项（核心/QA 脚本都是主控侧文件，适合主控自己改），或等重置后再 resume。
5. **API Key 与余额安全**：
   - `ELEVENLABS_API_KEY` 只从 `.env` 读取，**绝不打印到日志/控制台、不写入任何源码/配置/文档/前端**。
   - 根目录 `all_agents_2026.json`、`api_cost_report.json`、`model_prices.json`、`data/yearbook.json` 均只读，不修改。
   - TTS 额度熔断：`tools/gen_voice_v2.py` 每次调用前查 `/v1/user/subscription` 剩余字符，`< 3,000` 字符熔断停跑。StepFun TTS 无额度，禁用。

### 5.2 常用验证与启动命令

```bash
ROOT=token-yearbook-2026
cd "$ROOT"

# 静态检查（密钥泄漏、禁用词、随机数/时钟调用、node --check、字幕单位）
python3.12 tools/qa_static.py

# 整机关键帧截图 + 海报导出（默认端口 4199，跑完自关；跑前先更新为 V2 时间点）
node tools/qa_capture.mjs final

# 生成联系表 screenshots/final/sheet.png
python3.12 tools/make_sheet.py final

# 端到端功能验收（先更新 V2 时间点）
node tools/qa_functional.mjs

# 局域网预览服务（当前已在 0.0.0.0:4188 运行）
# 手动重启方法：
# kill $(lsof -t -iTCP:4188 -sTCP:LISTEN)
# HOST=0.0.0.0 PORT=4188 node tools/serve.mjs
# 本机 http://localhost:4188/ ；局域网 http://192.168.124.206:4188/（若 DHCP 换了 IP，用 `ipconfig getifaddr en0` 查新 IP）
```

### 5.3 网页内调试 API（QA 用）
- `window.__FILM__`：
  - `ready`（布尔）
  - `setTime(T, opts)`：异步确定性定位并渲染（`opts` 支持 `{lang, mode, currency, voiceMode, ratio, puzzleActive, puzzleSolved, hint, idleSec, forceScene, subtitleOff, play}`）。**拍本场景仍传 `forceScene:true`**；拍 Match Cut 转场传 `forceScene:false` 并把 `T` 设在 `ch.end - 1.5 .. ch.end` 之间（例如 `14.35`、`41.8`、`69.2`、`96.5`、`121.8`）。
  - `setLang / setMode / setVoice / setBgm / setCurrency / setVoiceMode / setRatio / play / pause / replay / seek / solvePuzzle / unlockAudio / exportPoster(kind, lang, opts)` / `getState()`。
- `window.__ENGINE__`：原始引擎实例（QA 测提示时可调 `engine.puzzle.lastActionPerf -= 8500` 模拟 6s 闲置，因为引擎运行 RAF 会重算 `idleSec`）。

### 5.4 本轮涉及的新增/修改文件一览（相对 `ROOT`）
- **新增**：`data/billing.json`、`tools/build_billing.py`、`tools/narration_script.json`、`tools/gen_voice_v2.py`、`src/shared/brand-colors.js`、`src/shared/typo.js`、`src/shared/odometer.js`、`src/shared/billing-fallback.js`、`assets/audio/sfx/odo_lock.mp3`、`assets/audio/voice/personal_zh/s00..s19.mp3`、`assets/audio/voice/personal_en/s00..s19.mp3`、`assets/audio/voice/{zh,en}/s18..s19.mp3`、`docs/V2-CONTRACT.md`、`docs/subagent-briefs/`（V1 任务书备份与 `STATE-NOW.md`）、`HANDOFF-V2.md`（本文档）、`screenshots/v2_agent2/`、`v2_clockwork/`、`v2_blackhole/`、`v2_galaxy/`、`v2_smoke/`。
- **已修改**：`src/core/timeline.js`、`src/core/transition.js`、`src/core/engine.js`、`src/core/audio.js`、`src/core/i18n.js`、`src/ui/hud.js`、`index.html`、`styles.css`、`data/subtitles.json`、`assets/audio/manifest.json`、`assets/audio/voice/{zh,en}/s00..s17.mp3`（覆盖成新通用轨）、`src/scenes/prologue.js`、`src/scenes/clockwork.js`、`src/scenes/blackhole.js`、`src/scenes/galaxy.js`。
- **未改动（保持 V1/上轮版本）**：`src/scenes/ocean.js`、`src/scenes/agi.js`、`src/shared/pelican.js`、`src/shared/visual-kit.js`、`tools/qa_capture.mjs`（仅早前加了 metal 参数）、`tools/qa_functional.mjs`、`tools/make_sheet.py`（已修排除 sheet*.png）、`tools/serve.mjs`（默认 `0.0.0.0:4188`）。
