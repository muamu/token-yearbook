# Arena · 同题三产物对照评测

本目录是主仓 `token-yearbook` 的 **Code2Video 模型对比专区**：收录诊断报告、对照矩阵、轻量只读证据，以及两个已脱敏的一次性生成源码（`variants/oneshot-deepseek/` 与 `variants/oneshot-model-b/`，合计约 1.2 MB）。共享资源 `data/`、`assets/`、`vendor/` 仅在主仓根目录存一份，无需符号链接即可跨平台运行。

> 评测背景：同一份提示词（`PROMPT.md`）、同一份只读数据与音频，8 轮人机迭代成品（`iterative`，源码即主仓根目录） vs 两个模型各一次生成（`oneshot-deepseek` / `oneshot-model-b`）。

## 一键并排启动三个案例

在仓库根目录执行（可同时开三个端口对比）：

```bash
node tools/serve.mjs --port 4188                            # iterative（多轮迭代参考版）
node tools/serve.mjs --variant oneshot-deepseek --port 4189 # oneshot-deepseek
node tools/serve.mjs --variant oneshot-model-b --port 4190  # oneshot-model-b（匿名模型 B）
```

## 从这里读起

| 文件 | 内容 |
|---|---|
| [`REPORT.md`](./REPORT.md) | 完整诊断报告：D1–D5 五个系统性缺陷、方法论、给后训练/评测管线的 P0–P2 建议、局限声明 |
| [`MATRIX.md`](./MATRIX.md) | 量化对照矩阵：亮度/暗场/确定性/FPS/结构规模、提示词条款抽检、自检能力对照、生成协议元数据 |
| [`evidence/runtime/`](./evidence/runtime/) | 机器可读原始数字：`<variant>-frames.json`（191 帧亮度）、`<variant>-determinism.json`（跨 seek / 同 T 连拍）、`<variant>-fps.json`、`structure.json`、`<variant>.json` |
| [`evidence/contact/`](./evidence/contact/) | 16 个时间点三栏对照图 `pair-t*.jpg` + 三份单产物总览 `sheet-*.jpg` |
| [`evidence/showcase/`](./evidence/showcase/) | 最新脱敏数据实机渲染：`hero-iterative.jpg`（六章画廊）与 `compare-{blackhole,whale,clockwork,finale}.jpg`（三栏对比） |
| [`evidence/clips/`](./evidence/clips/) | **新**：`whale-compare.mp4` / `whale-compare.gif`（`58.5–65.5s` 鲸鱼跃海三画面同步对比）及分案例高清短片 `*-whale-58.5-65.5.mp4`（保留原 `79.5–82.5s` 暗场证据供报告引用） |
| [`evidence/logs/`](./evidence/logs/) | 生成协议与会话元数据（`PROTOCOL.md` / `PROTOCOL.json`） |

> 报告与矩阵正文中的 `evidence/...` 路径均相对于本目录，可直接在本目录下打开对应文件。
> `PROTOCOL.json` 的顶层键已从原始工作区路径脱敏为臂名（`iterative` / `oneshot-deepseek` / `oneshot-model-b`），数值未改动。

## 目录结构与说明

`iterative`（多轮迭代参考版）的脱敏源码即主仓根目录本身；`variants/` 下收录已脱敏的 `oneshot-deepseek` 与 `oneshot-model-b` 源码（`tools/serve.mjs --variant <name>` 会自动将 `/data/`、`/assets/`、`/vendor/` 映射至根目录，无需符号链接）：

```
arena/
├── README.md                  # 本说明与三案例启动命令
├── REPORT.md / MATRIX.md      # 诊断报告与量化矩阵
├── variants/
│   ├── oneshot-deepseek/      # DeepSeek 一次性生成源码（已脱敏，~900 KB）
│   └── oneshot-model-b/       # 匿名模型 B 一次性生成源码（已脱敏，~360 KB）
└── evidence/                  # runtime JSON / 三联对比截图 / 暗场短片 / 协议元数据
```

> 说明：报告正文中的「本仓 / 两个仓库」等措辞是评测当时的原始表述（评测工作区最初按双仓组织）；对外分发已收敛为**主仓 + Release 附件**，结论与数字不受影响。
