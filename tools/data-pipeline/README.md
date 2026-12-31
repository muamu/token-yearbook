# data-pipeline · 示例数据生成器

| 文件 | 作用 |
| --- | --- |
| `make_example_data.py` | 确定性生成模板仓自带的脱敏示例：`data/yearbook.json` + `data/billing.json` |

## 关于示例数据

- **完全编造**：项目（星云工作台 / 量化实验室 / 极光笔记 …）、用量、费用、来源（通用 Agent 形态）均为示例，不对应任何真实个人或账号。
- **顶级旗舰模型**：Claude / GPT / Gemini / DeepSeek / GLM / Qwen / Kimi / MiniMax，按家族汇总驱动黑洞章的光谱环与词标。
- **内部自洽**：逐日 × 逐来源 → 月 → 年、平台、小时、模型、账单全部可对上；7 月为「真实 0」（海洋章不插值）。
- **固定种子**：重复运行输出逐字节一致。

```bash
python3 tools/data-pipeline/make_example_data.py
```

换成你自己的数据：见 [`docs/TEMPLATE-GUIDE.md`](../../docs/TEMPLATE-GUIDE.md)。
