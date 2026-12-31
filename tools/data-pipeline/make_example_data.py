#!/usr/bin/env python3
"""生成模板仓自带的「脱敏示例数据」：data/yearbook.json + data/billing.json。

特点
- 完全编造：项目、用量、费用、来源均为示例，不对应任何真实个人或账号；
- 顶级旗舰模型：Claude / GPT / Gemini / DeepSeek / GLM / Qwen / Kimi / MiniMax；
- 内部自洽：日 → 月 → 年、来源 → 平台、模型 → 账单，所有汇总都能对上；
- 固定种子、可复现：重复运行得到完全相同的 JSON；
- 保留影片的设计前提：7 月为「真实 0」（海洋章不插值）。

用法：
    python3 tools/data-pipeline/make_example_data.py
"""
import json
import random
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_YEARBOOK = ROOT / "data" / "yearbook.json"
OUT_BILLING = ROOT / "data" / "billing.json"

SEED = 20261231
YEAR = 2026
FIRST = date(2026, 1, 5)
LAST = date(2026, 12, 27)
TARGET_TOTAL = 12_684_000_000  # 126.8亿 / 12.68B
USD_CNY = 6.704
NIGHT_HOURS = (22, 23, 0, 1, 2, 3, 4, 5)  # 22:00–05:59

rng = random.Random(SEED)

# --------------------------------------------------------------------------- #
# 1. 来源（示例为通用 Agent 形态，不指向具体商业产品）
# --------------------------------------------------------------------------- #
SOURCES = [
    # id, name, short, platform, color, weight, split, cache_hit%, out_ratio, reason_ratio, start, end, presence
    ("desktop_agent_mac", "桌面 Agent（Mac）", "Desktop Agent", "mac", "#2563eb", 0.19, True, 92.0, 0.0110, 0.0020, None, None, 0.82),
    ("ide_agent_mac", "编辑器 Agent（Mac）", "Editor Agent", "mac", "#7c3aed", 0.14, True, 94.0, 0.0090, 0.0015, None, date(2026, 11, 30), 0.76),
    ("cli_agent_mac", "CLI Agent（Mac）", "CLI Agent", "mac", "#0ea5e9", 0.11, True, 90.0, 0.0080, 0.0010, date(2026, 2, 10), None, 0.72),
    ("open_agent_mac", "开源 Agent（Mac）", "Open Agent", "mac", "#0f766e", 0.07, True, 86.0, 0.0130, 0.0008, None, date(2026, 9, 30), 0.62),
    ("web_agent_mac", "网页 Agent（Mac）", "Web Agent", "mac", "#0891b2", 0.05, True, 88.0, 0.0120, 0.0005, date(2026, 3, 15), None, 0.60),
    ("mobile_agent_mac", "移动端 Agent（Mac）", "Mobile Agent", "mac", "#059669", 0.02, True, 89.0, 0.0100, 0.0004, date(2026, 5, 1), None, 0.45),
    ("workspace_agent_mac", "工作区 Agent（Mac）", "Workspace Mac", "mac", "#c026d3", 0.06, False, None, None, None, None, None, 0.86),
    ("cloud_agent_win", "云端 Agent（Win）", "Cloud Agent", "win", "#d97706", 0.12, True, 93.0, 0.0100, 0.0020, None, None, 0.80),
    ("browser_agent_win", "浏览器 Agent（Win）", "Browser Agent", "win", "#16a34a", 0.08, True, 89.0, 0.0120, 0.0006, date(2026, 2, 1), date(2026, 12, 20), 0.70),
    ("cli_agent_win", "CLI Agent（Win）", "CLI Agent Win", "win", "#0284c7", 0.05, True, 91.0, 0.0080, 0.0010, date(2026, 4, 1), None, 0.62),
    ("team_agent_win", "团队 Agent（Win）", "Team Agent", "win", "#6366f1", 0.04, True, 87.0, 0.0140, 0.0008, date(2026, 8, 17), None, 0.60),
    ("workspace_agent_win", "工作区 Agent（Win）", "Workspace Win", "win", "#e11d48", 0.09, False, None, None, None, date(2026, 8, 24), None, 0.82),
]

# --------------------------------------------------------------------------- #
# 2. 顶级旗舰模型（家族 / 厂商 / 权重 / 使用窗口 / 价格 CNY per 1M）
# --------------------------------------------------------------------------- #
MODELS = [
    # model, family, vendor, weight, cache_hit%, out_ratio, reason_ratio, first_day, price_in, price_out, price_cache
    ("Claude Fable 5.2", "Claude", "Anthropic", 12.5, 95.0, 0.0100, 0.0030, date(2026, 9, 10), 14.0, 70.0, 1.4),
    ("Claude Opus 5.6", "Claude", "Anthropic", 6.5, 96.0, 0.0090, 0.0040, date(2026, 12, 21), 28.0, 140.0, 2.8),
    ("GPT-6.3 Astra", "GPT", "OpenAI", 7.2, 94.0, 0.0110, 0.0050, date(2026, 12, 11), 56.0, 280.0, 5.6),
    ("GPT-6.2 Astra", "GPT", "OpenAI", 6.2, 95.0, 0.0100, 0.0040, date(2026, 11, 17), 42.0, 210.0, 4.2),
    ("GPT-6.2 Sol", "GPT", "OpenAI", 3.4, 93.0, 0.0120, 0.0020, date(2026, 11, 18), 14.0, 70.0, 1.4),
    ("Gemini Helium", "Gemini", "Google", 6.0, 96.0, 0.0090, 0.0030, date(2026, 12, 18), 14.0, 70.0, 1.4),
    ("Gemini 4 Neon", "Gemini", "Google", 7.4, 94.0, 0.0100, 0.0020, date(2026, 1, 6), 7.0, 35.0, 0.7),
    ("DeepSeek V4.1", "DeepSeek", "DeepSeek", 10.2, 97.0, 0.0080, 0.0020, date(2026, 1, 6), 4.0, 16.0, 0.4),
    ("DeepSeek 1214", "DeepSeek", "DeepSeek", 3.0, 96.0, 0.0070, 0.0010, date(2026, 12, 14), 2.0, 8.0, 0.2),
    ("GLM-5.3", "GLM", "Z.ai / 智谱", 7.8, 94.0, 0.0100, 0.0020, date(2026, 2, 1), 6.0, 24.0, 0.6),
    ("Qwen4-Max", "Qwen", "Alibaba", 5.8, 93.0, 0.0090, 0.0020, date(2026, 3, 1), 8.0, 32.0, 0.8),
    ("Kimi K3.2", "Kimi", "Moonshot", 4.8, 92.0, 0.0100, 0.0020, date(2026, 10, 15), 5.0, 20.0, 0.5),
    ("MiniMax M4", "MiniMax", "MiniMax", 4.2, 90.0, 0.0110, 0.0010, date(2026, 12, 3), 3.0, 12.0, 0.3),
]

# --------------------------------------------------------------------------- #
# 3. 编造的项目（zh / en 为展示名，可选）
# --------------------------------------------------------------------------- #
PROJECTS = [
    # name, zh, en, weight(of total), origin
    ("nebula-studio", "星云工作台", "Nebula Studio", 0.072, "Desktop Agent"),
    ("quant-lab", "量化实验室", "Quant Lab", 0.055, "CLI Agent"),
    ("aurora-notes", "极光笔记", "Aurora Notes", 0.036, "Editor Agent"),
    ("pixel-forge", "像素工坊", "Pixel Forge", 0.028, "Desktop Agent"),
    ("memory-plugin", "记忆插件", "Memory Plugin", 0.023, "Editor Agent"),
    ("lingua-tutor", "口语教练", "Lingua Tutor", 0.019, "Web Agent"),
    ("travel-atlas", "旅行地图", "Travel Atlas", 0.014, "Mobile Agent"),
    ("home-dashboard", "家庭看板", "Home Dashboard", 0.012, "Desktop Agent"),
    ("podcast-studio", "播客工坊", "Podcast Studio", 0.010, "CLI Agent"),
    ("game-jam", "独立小游戏", "Game Jam", 0.008, "Editor Agent"),
    ("cli-toolkit", "命令行工具箱", "CLI Toolkit", 0.006, "CLI Agent"),
    ("reading-list", "阅读清单", "Reading List", 0.005, "Web Agent"),
]

SKILLS = [
    ("code-review", 0.30, "Claude Fable 5.2"),
    ("deep-research", 0.22, "GPT-6.2 Astra"),
    ("doc-writer", 0.16, "Claude Fable 5.2"),
    ("data-analyst", 0.11, "Gemini 4 Neon"),
    ("browser-task", 0.08, "GPT-6.2 Sol"),
    ("test-runner", 0.06, "DeepSeek V4.1"),
    ("refactor", 0.04, "GLM-5.3"),
    ("release-notes", 0.03, "Qwen4-Max"),
]


def split_int(total, weights):
    """把 total 按 weights 切成整数，和严格等于 total（余数给最大项）。"""
    s = sum(weights)
    if s <= 0:
        return [0] * len(weights)
    raw = [total * w / s for w in weights]
    out = [int(x) for x in raw]
    rem = total - sum(out)
    if rem:
        i = max(range(len(weights)), key=lambda k: weights[k])
        out[i] += rem
    return out


def token_split(total, cache_hit, out_ratio, reason_ratio):
    """把 total 拆成 input / output / cache_read / reasoning，四项和严格等于 total。"""
    reasoning = int(round(total * reason_ratio))
    output = int(round(total * out_ratio))
    rest = total - reasoning - output
    cache_read = int(round(rest * cache_hit / 100.0))
    input_ = rest - cache_read
    hit = round(cache_read / (input_ + cache_read) * 100.0, 2) if (input_ + cache_read) else 0.0
    return input_, output, cache_read, reasoning, hit


# --------------------------------------------------------------------------- #
# 4. 生成逐日 × 逐来源用量
# --------------------------------------------------------------------------- #
days = [FIRST + timedelta(days=i) for i in range((LAST - FIRST).days + 1)]
MONTH_FACTOR = {1: 0.55, 2: 0.62, 3: 0.78, 4: 0.85, 5: 0.88, 6: 0.70, 7: 0.0, 8: 0.80, 9: 1.00, 10: 1.28, 11: 1.42, 12: 1.30}
ACTIVE_P = {1: 0.62, 2: 0.72, 3: 0.78, 4: 0.76, 5: 0.72, 6: 0.85, 8: 0.74, 9: 0.80}
STREAK_START = date(2026, 9, 14)
STREAK_END = LAST
PEAK_DAY = date(2026, 11, 19)

active = {}
for d in days:
    m = d.month
    if d == FIRST:
        active[d] = True  # 起点必为活跃日
    elif m == 7:
        active[d] = False  # 7 月真实 0
    elif d >= date(2026, 6, 13) and d <= date(2026, 7, 31):
        active[d] = False  # 暑期空档
    elif STREAK_START <= d <= STREAK_END:
        active[d] = True  # 最长连续段
    elif d.month == 9:
        active[d] = rng.random() < ACTIVE_P[9]
    else:
        active[d] = rng.random() < ACTIVE_P.get(m, 0.7)

active_days = [d for d in days if active[d]]

# 每日权重（决定总量形状）
day_weight = {}
for d in active_days:
    w = MONTH_FACTOR[d.month] * rng.lognormvariate(0.0, 0.20)
    if STREAK_START <= d <= STREAK_END:
        prog = (d - STREAK_START).days / max(1, (STREAK_END - STREAK_START).days)
        w *= 0.88 + 0.40 * prog
    if d == PEAK_DAY:
        w *= 3.6
    day_weight[d] = w

# 归一到目标总量
wsum = sum(day_weight.values())
day_total = {}
acc = 0
ordered = sorted(active_days)
for i, d in enumerate(ordered):
    v = int(round(day_weight[d] / wsum * TARGET_TOTAL))
    day_total[d] = v
    acc += v
day_total[ordered[-1]] += TARGET_TOTAL - acc
TOTAL = sum(day_total.values())

# 逐日 × 逐来源
src_by_id = {s[0]: s for s in SOURCES}
day_src = {}   # day -> {source_id: tokens}
day_src_calls = {}
for d in ordered:
    weights = []
    for s in SOURCES:
        sid, _, _, _, _, w, _, _, _, _, start, end, presence = s
        ok = (start is None or d >= start) and (end is None or d <= end) and active[d]
        if ok and rng.random() > presence:
            ok = False
        weights.append(w * (1.0 + 0.10 * rng.random()) if ok else 0.0)
    parts = split_int(day_total[d], weights)
    day_src[d] = {SOURCES[i][0]: parts[i] for i in range(len(SOURCES))}
    # 调用次数：按 token 比例 × 每 M token 调用数（带噪声）
    cw = []
    for i, s in enumerate(SOURCES):
        if parts[i] <= 0:
            cw.append(0.0)
        else:
            cw.append(parts[i] * (1.0 + 0.22 * rng.random()))
    calls = split_int(int(round(day_total[d] / 1e6 * 13.4)), cw)
    day_src_calls[d] = {SOURCES[i][0]: calls[i] for i in range(len(SOURCES))}

# --------------------------------------------------------------------------- #
# 5. 来源汇总
# --------------------------------------------------------------------------- #
sources_out = []
src_totals = {}
src_calls = {}
for sid, name, short, platform, color, w, is_split, hit, out_r, rea_r, start, end, presence in SOURCES:
    total = sum(day_src[d][sid] for d in ordered)
    calls = sum(day_src_calls[d][sid] for d in ordered)
    src_totals[sid] = total
    src_calls[sid] = calls
    used_days = [d for d in ordered if day_src[d][sid] > 0]
    sessions = max(1, int(round(calls / (26 + 14 * rng.random()))))
    if is_split:
        input_, output, cache_read, reasoning, cache_hit = token_split(total, hit, out_r, rea_r)
        has_split = True
    else:
        input_ = output = cache_read = reasoning = None
        cache_hit = None
        has_split = False
    sources_out.append({
        "id": sid,
        "name": name,
        "short": short,
        "platform": platform,
        "color": color,
        "total": total,
        "calls": calls,
        "sessions": sessions,
        "active_days": len(used_days),
        "input": input_,
        "output": output,
        "cache_read": cache_read,
        "reasoning": reasoning,
        "cache_hit_rate": cache_hit,
        "has_split": has_split,
        "share_pct": round(total / TOTAL * 100.0, 2),
        "date_range": f"{used_days[0].isoformat()} ~ {used_days[-1].isoformat()}",
        "cost": 86.40 if sid == "desktop_agent_mac" else (0.0 if has_split else None),
        "cost_calls": 2318 if sid == "desktop_agent_mac" else 0,
    })
# 份额按从大到小排序，保证海报/列表稳定
sources_out.sort(key=lambda s: -s["total"])
# 修正 share_pct 使其精确合计 100.00
shares = [s["share_pct"] for s in sources_out]
diff = round(100.0 - sum(shares), 2)
sources_out[0]["share_pct"] = round(sources_out[0]["share_pct"] + diff, 2)

split_sources = [s for s in sources_out if s["has_split"]]
unsplit_sources = [s for s in sources_out if not s["has_split"]]

detail_total = sum(s["total"] for s in split_sources)
unsplit_total = sum(s["total"] for s in unsplit_sources)
detail_calls = sum(s["calls"] for s in split_sources)
summary_input = sum(s["input"] for s in split_sources)
summary_output = sum(s["output"] for s in split_sources)
summary_cache = sum(s["cache_read"] for s in split_sources)
summary_reasoning = sum(s["reasoning"] for s in split_sources)
summary_cache_hit = round(summary_cache / (summary_input + summary_cache) * 100.0, 2)
total_calls = sum(s["calls"] for s in sources_out)
total_sessions = sum(s["sessions"] for s in sources_out)
dedup = int(round(unsplit_total * 0.0085))

# 平台
platforms = {}
for pf, label in (("mac", "Mac 端"), ("win", "Windows 端")):
    rows = [s for s in sources_out if s["platform"] == pf]
    pt = sum(s["total"] for s in rows)
    pdetail = sum(s["total"] for s in rows if s["has_split"])
    pin = sum(s["input"] for s in rows if s["has_split"])
    pcache = sum(s["cache_read"] for s in rows if s["has_split"])
    platforms[pf] = {
        "label": f"{label}（{len(rows)} 源）",
        "total": pt,
        "calls": sum(s["calls"] for s in rows),
        "sessions": sum(s["sessions"] for s in rows),
        "share_pct": round(pt / TOTAL * 100.0, 2),
        "detail_total": pdetail,
        "detail_cache_hit_rate": round(pcache / (pin + pcache) * 100.0, 2) if (pin + pcache) else 0.0,
        "sources": [s["short"].replace(" (Mac)", "").replace(" (Win)", "") for s in rows],
    }

# --------------------------------------------------------------------------- #
# 6. 模型（只覆盖有明细的来源）
# --------------------------------------------------------------------------- #
detail_days = [d for d in ordered if any(src_by_id[s["id"]][6] for s in split_sources) and sum(
    day_src[d][s["id"]] for s in split_sources) > 0]
model_weights = [m[3] for m in MODELS]
model_totals = split_int(detail_total, model_weights)
model_calls = split_int(detail_calls, model_weights)

models_out = []
model_cost_rows = []
for i, m in enumerate(MODELS):
    name, family, vendor, w, hit, out_r, rea_r, first_day, pin, pout, pcache = m
    total = model_totals[i]
    input_, output, cache_read, reasoning, cache_hit = token_split(total, hit, out_r, rea_r)
    cost = (input_ * pin + output * pout + cache_read * pcache) / 1e6
    cache_saving = cache_read * (pin - pcache) / 1e6
    models_out.append({
        "model": name,
        "vendor": vendor,
        "family": family,
        "total": total,
        "calls": model_calls[i],
        "share_pct": round(total / TOTAL * 100.0, 2),
        "cache_hit_rate": cache_hit,
        "input": input_,
        "output": output,
        "cache_read": cache_read,
        "reasoning": reasoning,
        "first_day": max(first_day, FIRST).isoformat(),
        "last_day": LAST.isoformat(),
    })
    model_cost_rows.append({
        "model": name, "vendor": vendor, "family": family,
        "cost_cny": cost, "tokens": total, "calls": model_calls[i],
        "input": input_, "output": output, "cache_read": cache_read,
        "cache_saving": cache_saving, "price_in": pin, "price_out": pout, "price_cache": pcache,
        "price_basis": "official_usd" if vendor in ("Anthropic", "OpenAI", "Google") else "official_cn",
    })
models_out.sort(key=lambda m: -m["total"])
# 模型 share_pct 合计对齐 detail_share_pct
mshare_diff = round(round(detail_total / TOTAL * 100.0, 2) - sum(m["share_pct"] for m in models_out), 2)
models_out[0]["share_pct"] = round(models_out[0]["share_pct"] + mshare_diff, 2)

# 月度
MONTH_LABEL = {i: f"{i}月" for i in range(1, 13)}
months_out = []
for mo in range(1, 13):
    key = f"{YEAR}-{mo:02d}"
    mdays = [d for d in days if d.month == mo]
    m_total_all = sum(day_total.get(d, 0) for d in mdays)
    m_mac = sum(day_src.get(d, {}).get(s["id"], 0) for d in mdays for s in sources_out if s["platform"] == "mac")
    m_win = m_total_all - m_mac
    m_unsplit = sum(day_src.get(d, {}).get(s["id"], 0) for d in mdays for s in unsplit_sources)
    m_detail = m_total_all - m_unsplit
    m_calls_all = sum(sum(day_src_calls.get(d, {}).values()) for d in mdays)
    m_calls = sum(day_src_calls.get(d, {}).get(s["id"], 0) for d in mdays for s in split_sources)
    # 月度缓存命中：按明细 token 占比加权各来源 cache_hit
    if m_detail:
        num = 0.0
        den = 0.0
        for s in split_sources:
            st = sum(day_src.get(d, {}).get(s["id"], 0) for d in mdays)
            if st:
                hit_rate = s["cache_read"] / max(1, s["input"] + s["cache_read"])
                num += st * hit_rate
                den += st
        m_hit = round(num / den * 100.0, 2) if den else 0.0
    else:
        m_hit = 0.0
    # 月度 top model（只在该模型可用窗口内计权）
    active_models = []
    for i, m in enumerate(MODELS):
        name, family, vendor, w, hit, out_r, rea_r, first_day, *_ = m
        if first_day <= date(YEAR, mo, 28) and m_detail > 0:
            active_models.append((name, w))
    if active_models and m_detail:
        tw = sum(w for _, w in active_models)
        top_name, top_w = max(active_models, key=lambda x: x[1])
        top_tokens = int(round(m_detail * top_w / tw))
    else:
        top_name, top_tokens = "", 0
    months_out.append({
        "month": key,
        "label": MONTH_LABEL[mo],
        "total_all": m_total_all,
        "total": m_detail,
        "detail_total": m_detail,
        "unsplit_total": m_unsplit,
        "mac_total": m_mac,
        "win_total": m_win,
        "calls_all": m_calls_all,
        "calls": m_calls,
        "cache_hit_rate": m_hit,
        "share_all_pct": round(m_total_all / TOTAL * 100.0, 2),
        "top_model": top_name,
        "top_model_tokens": top_tokens,
    })
# 月度 share 对齐 100
mdiff = round(100.0 - sum(m["share_all_pct"] for m in months_out), 2)
peak_m = max(months_out, key=lambda m: m["total_all"])
peak_m["share_all_pct"] = round(peak_m["share_all_pct"] + mdiff, 2)

# 日 / 日历 / 小时
active_days_out = []
calendar_out = []
for d in days:
    iso = d.isoformat()
    t = day_total.get(d, 0)
    c = sum(day_src_calls.get(d, {}).values()) if t else 0
    mac = sum(day_src.get(d, {}).get(s["id"], 0) for s in sources_out if s["platform"] == "mac") if t else 0
    win = t - mac
    uns = sum(day_src.get(d, {}).get(s["id"], 0) for s in unsplit_sources) if t else 0
    if t:
        active_days_out.append({"day": iso, "total": t, "calls": c, "mac_total": mac, "win_total": win, "unsplit_total": uns})
    calendar_out.append({"day": iso, "month": iso[:7], "isActive": bool(t), "total": t, "calls": c})

hour_w = [4.6, 4.1, 3.6, 2.9, 2.2, 1.8, 1.9, 2.4, 3.1, 3.8, 4.2, 4.4, 4.0, 3.9, 4.3, 4.6, 4.8, 4.5, 3.9, 3.6, 4.0, 5.2, 6.9, 5.9]
hour_totals = split_int(TOTAL, hour_w)
hour_calls = split_int(total_calls, hour_w)
hours_out = [{
    "hour": h,
    "total": hour_totals[h],
    "calls": hour_calls[h],
    "share_pct": round(hour_totals[h] / TOTAL * 100.0, 2),
} for h in range(24)]
h_diff = round(100.0 - sum(h["share_pct"] for h in hours_out), 2)
peak_h = max(hours_out, key=lambda h: h["total"])
peak_h["share_pct"] = round(peak_h["share_pct"] + h_diff, 2)

# 事实
best_streak = (0, None, None)
cur = 0
cur_start = None
prev = None
for d in days:
    if active[d]:
        if cur == 0:
            cur_start = d
        cur += 1
        if cur > best_streak[0]:
            best_streak = (cur, cur_start, d)
    else:
        cur = 0
peak_day_row = max(active_days_out, key=lambda x: x["total"])
night_tokens = sum(h["total"] for h in hours_out if h["hour"] in NIGHT_HOURS)
night_calls = sum(h["calls"] for h in hours_out if h["hour"] in NIGHT_HOURS)
facts = {
    "streakDays": best_streak[0],
    "streakStart": best_streak[1].isoformat(),
    "streakEnd": best_streak[2].isoformat(),
    "peakMonth": peak_m["month"],
    "peakMonthTotal": peak_m["total_all"],
    "peakDay": peak_day_row["day"],
    "peakDayTotal": peak_day_row["total"],
    "peakDayCalls": peak_day_row["calls"],
    "peakHour": peak_h["hour"],
    "nightSharePct": round(night_tokens / TOTAL * 100.0, 2),
    "nightCalls": night_calls,
    "costSource": "按量计费通道",
    "costCalls": 2318,
    "costUSD": 86.40,
    "julyTotalAll": next(m["total_all"] for m in months_out if m["month"] == f"{YEAR}-07"),
}

summary = {
    "year": YEAR,
    "first_day": FIRST.isoformat(),
    "last_day": LAST.isoformat(),
    "active_days": len(active_days_out),
    "total": TOTAL,
    "total_after_dedup": TOTAL - dedup,
    "calls": total_calls,
    "total_sessions": total_sessions,
    "source_count": len(sources_out),
    "detail_source_count": len(split_sources),
    "detail_total": detail_total,
    "detail_share_pct": round(detail_total / TOTAL * 100.0, 2),
    "unsplit_total": unsplit_total,
    "input": summary_input,
    "output": summary_output,
    "cache_read": summary_cache,
    "reasoning": summary_reasoning,
    "cache_hit_rate": summary_cache_hit,
    "cost": 86.40,
}

# 项目 / 技能
proj_weights = [p[3] for p in PROJECTS]
proj_totals = split_int(int(round(TOTAL * sum(proj_weights))), proj_weights)
projects_out = []
for i, (name, zh, en, w, origin) in enumerate(PROJECTS):
    t = proj_totals[i]
    calls = max(1, int(round(t / 1e6 * (9 + 4 * rng.random()))))
    projects_out.append({
        "name": name, "zh": zh, "en": en, "total": t, "calls": calls,
        "sessions": max(1, int(round(calls / (24 + 16 * rng.random())))), "origin": origin,
    })
projects_out.sort(key=lambda p: -p["total"])

skill_totals = split_int(int(round(detail_total * 0.42)), [s[1] for s in SKILLS])
skills_out = []
for i, (name, w, top_model) in enumerate(SKILLS):
    t = skill_totals[i]
    calls = max(1, int(round(t / 1e6 * (10 + 4 * rng.random()))))
    skills_out.append({
        "name": name, "total": t, "calls": calls,
        "sessions": max(1, int(round(calls / (28 + 14 * rng.random())))),
        "topModel": top_model,
    })

yearbook = {
    "summary": summary,
    "months": months_out,
    "activeDays": active_days_out,
    "calendar": calendar_out,
    "hours": hours_out,
    "sources": sources_out,
    "models": models_out,
    "platforms": platforms,
    "projects": projects_out,
    "skills": skills_out,
    "facts": facts,
}

# --------------------------------------------------------------------------- #
# 7. 账单（官方标价折算，按模型价格 × 明细 Token 拆分）
# --------------------------------------------------------------------------- #
detail_cny = sum(r["cost_cny"] for r in model_cost_rows)
cache_saving_cny = sum(r["cache_saving"] for r in model_cost_rows)
effective_cny_per_m = detail_cny / detail_total * 1e6
unsplit_est_cny = unsplit_total / 1e6 * effective_cny_per_m
total_cny = detail_cny + unsplit_est_cny
free_nominal_cny = round(detail_cny * 0.045, 2)

cost_input = sum(r["input"] * r["price_in"] / 1e6 for r in model_cost_rows)
cost_output = sum(r["output"] * r["price_out"] / 1e6 for r in model_cost_rows)
cost_cache = sum(r["cache_read"] * r["price_cache"] / 1e6 for r in model_cost_rows)
split_cost_total = cost_input + cost_output + cost_cache

by_vendor = {}
for r in model_cost_rows:
    v = by_vendor.setdefault(r["vendor"], {"vendor": r["vendor"], "costCny": 0.0, "tokens": 0})
    v["costCny"] += r["cost_cny"]
    v["tokens"] += r["tokens"]
by_vendor_out = []
for v in sorted(by_vendor.values(), key=lambda x: -x["costCny"]):
    by_vendor_out.append({
        "vendor": v["vendor"],
        "costCny": round(v["costCny"], 2),
        "costUsd": round(v["costCny"] / USD_CNY, 2),
        "sharePct": round(v["costCny"] / total_cny * 100.0, 2),
        "tokens": v["tokens"],
    })

by_model_out = []
for r in sorted(model_cost_rows, key=lambda x: -x["cost_cny"]):
    by_model_out.append({
        "model": r["model"], "vendor": r["vendor"], "family": r["family"],
        "costCny": round(r["cost_cny"], 2),
        "costUsd": round(r["cost_cny"] / USD_CNY, 2),
        "nominalCostCny": round(r["cost_cny"], 2),
        "tokens": r["tokens"],
        "sharePct": round(r["cost_cny"] / total_cny * 100.0, 2),
        "calls": r["calls"],
        "priceBasis": r["price_basis"],
    })

billing = {
    "source": "make_example_data.py (synthetic example)",
    "asOf": LAST.isoformat(),
    "usdCny": USD_CNY,
    "apiValue": {
        "totalCny": round(total_cny, 2),
        "totalUsd": round(total_cny / USD_CNY, 2),
        "detailCny": round(detail_cny, 2),
        "detailUsd": round(detail_cny / USD_CNY, 2),
        "unsplitEstCny": round(unsplit_est_cny, 2),
        "unsplitEstUsd": round(unsplit_est_cny / USD_CNY, 2),
        "freeNominalCny": free_nominal_cny,
        "freeNominalUsd": round(free_nominal_cny / USD_CNY, 2),
        "unsplitSharePct": round(unsplit_est_cny / total_cny * 100.0, 2),
        "effectiveCnyPerM": round(effective_cny_per_m, 3),
        "effectiveUsdPerM": round(effective_cny_per_m / USD_CNY, 4),
        "cacheSavingCny": round(cache_saving_cny, 2),
        "cacheSavingUsd": round(cache_saving_cny / USD_CNY, 2),
    },
    "recordedCost": {
        "usd": 86.40,
        "cny": round(86.40 * USD_CNY, 2),
        "pricedCalls": 2318,
    },
    "tokenCostSplit": {
        "costCny": {
            "input": round(cost_input, 2),
            "output": round(cost_output, 2),
            "cache_read": round(cost_cache, 2),
            "cache_write": 0.0,
        },
        "sharePct": {
            "input": round(cost_input / total_cny * 100.0, 2),
            "output": round(cost_output / total_cny * 100.0, 2),
            "cache_read": round(cost_cache / total_cny * 100.0, 2),
            "cache_write": 0.0,
        },
        "unitCnyPerM": {
            "input": round(cost_input / max(1, summary_input) * 1e6, 4),
            "output": round(cost_output / max(1, summary_output) * 1e6, 4),
            "cache_read": round(cost_cache / max(1, summary_cache) * 1e6, 4),
            "cache_write": 0.0,
        },
    },
    "byVendor": by_vendor_out,
    "byModel": by_model_out,
    "subscriptionNote": {
        "zh": "订阅制计划费用另行支付，不包含在 API 刊例价折算价值内。",
        "en": "Subscription plan fees are billed separately and excluded from API list-price value.",
    },
    "estimateNote": {
        "zh": "刊例价折算：有明细的来源按真实 Token 拆分计价，未拆分明细的来源按明细均价估算；未覆盖 ≠ 0。已记录费用仅覆盖单个来源的部分调用。",
        "en": "List-price estimate: split sources use measured token splits; unsplit sources are estimated at the detail mix average. Uncovered ≠ 0. Recorded cost covers partial calls of one source only.",
    },
}

# --------------------------------------------------------------------------- #
# 8. 写出 + 自检
# --------------------------------------------------------------------------- #
OUT_YEARBOOK.write_text(json.dumps(yearbook, ensure_ascii=False, indent=2) + "\n")
OUT_BILLING.write_text(json.dumps(billing, ensure_ascii=False, indent=2) + "\n")

# 自检：关键恒等式
assert sum(s["total"] for s in sources_out) == TOTAL == summary["total"]
assert sum(m["total_all"] for m in months_out) == TOTAL
assert sum(m["total"] for m in months_out) == summary["detail_total"]
assert sum(m["unsplit_total"] for m in months_out) == summary["unsplit_total"]
assert sum(d["total"] for d in active_days_out) == TOTAL
assert sum(h["total"] for h in hours_out) == TOTAL
assert sum(m["total"] for m in models_out) == detail_total
assert sum(s["total"] for s in sources_out if s["has_split"]) == detail_total
assert summary["input"] + summary["output"] + summary["cache_read"] + summary["reasoning"] == detail_total
assert all(s["total"] == s["input"] + s["output"] + s["cache_read"] + s["reasoning"] for s in split_sources)
assert all(m["total"] == m["input"] + m["output"] + m["cache_read"] + m["reasoning"] for m in models_out)
assert platforms["mac"]["total"] + platforms["win"]["total"] == TOTAL
assert facts["julyTotalAll"] == 0
assert len(active_days_out) == summary["active_days"]

print("wrote", OUT_YEARBOOK.relative_to(ROOT), f"{OUT_YEARBOOK.stat().st_size:,} bytes")
print("wrote", OUT_BILLING.relative_to(ROOT), f"{OUT_BILLING.stat().st_size:,} bytes")
print(f"total={TOTAL:,} ({TOTAL/1e8:.1f}亿) calls={total_calls:,} sessions={total_sessions:,} active_days={len(active_days_out)}")
print("sources:", [(s["short"], round(s["share_pct"], 1)) for s in sources_out])
print("families:", [(f, round(sum(m["share_pct"] for m in models_out if m["family"] == f), 1)) for f in dict.fromkeys(m["family"] for m in models_out)])
print("top projects:", [(p["name"], p["zh"], round(p["total"] / 1e8, 2)) for p in projects_out[:4]])
print("facts:", {k: facts[k] for k in ("streakDays", "streakStart", "peakMonth", "peakDay", "peakHour", "nightSharePct", "julyTotalAll")})
print("billing:", {k: billing["apiValue"][k] for k in ("totalCny", "totalUsd", "detailCny", "unsplitEstCny", "effectiveCnyPerM", "cacheSavingCny")})
print("byVendor:", [(v["vendor"], v["costCny"], v["sharePct"]) for v in by_vendor_out])
