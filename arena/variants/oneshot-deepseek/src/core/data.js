// Runtime data loading and derivation. Read-only source files under ./data.

import { fmtToken, fmtCalls, fmtPct, fmtMoney, fmtHour, fmtDate, fmtDays, projectName, sourceName, monthLabel, t, formatInt } from './i18n.js';
import { mulberry32 } from '../shared/utils.js';

const JSON_PATHS = {
  yearbook: './data/yearbook.json',
  billing: './data/billing.json',
  subtitles: './data/subtitles.json',
  manifest: './assets/audio/manifest.json',
  audioFacts: './assets/audio/agi_dawn_facts.json',
};

async function fetchJson(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load ${path} (${res.status})`);
  return res.json();
}

export async function loadFilmData() {
  const [yearbook, billing, subtitles, manifest, audioFacts] = await Promise.all([
    fetchJson(JSON_PATHS.yearbook),
    fetchJson(JSON_PATHS.billing),
    fetchJson(JSON_PATHS.subtitles),
    fetchJson(JSON_PATHS.manifest),
    fetchJson(JSON_PATHS.audioFacts).catch(() => null),
  ]);
  const derived = deriveData(yearbook, billing);
  return { yearbook, billing, subtitles, manifest, audioFacts, derived };
}

// Brand family lookup: families come from the dataset (model.family || model.vendor),
// never from a hardcoded list. Known brands get a signature colour; anything else
// falls back to a deterministic palette so arbitrary datasets still render cleanly.
const FAMILY_BRAND_TABLE = [
  { match: /claude|anthropic/i, id: 'claude', color: '#D97757', color2: '#F0A98C' },
  { match: /gpt|openai/i, id: 'gpt', color: '#10A37F', color2: '#5FD8B8' },
  { match: /gemini|google/i, id: 'gemini', color: '#4285F4', color2: '#B48BFF' },
  { match: /deepseek/i, id: 'deepseek', color: '#4D6BFE', color2: '#7AA2FF' },
  { match: /glm|zhipu|z\.ai|智谱/i, id: 'glm', color: '#3B82F6', color2: '#93C5FD' },
  { match: /qwen|alibaba|通义/i, id: 'qwen', color: '#8B5CF6', color2: '#C4B5FD' },
  { match: /kimi|moonshot/i, id: 'kimi', color: '#0EA5E9', color2: '#7DD3FC' },
  { match: /minimax/i, id: 'minimax', color: '#FF5C8A', color2: '#FFA3BC' },
  { match: /step/i, id: 'stepfun', color: '#00D2FF', color2: '#59E3FF' },
];
const FAMILY_FALLBACK_PALETTE = ['#8AA4FF', '#FF9F6B', '#5EE6C4', '#C79BFF', '#FFD166', '#FF7A9C'];

function familyOf(model) {
  const raw = String(model?.family || model?.vendor || '').trim();
  return raw || 'Other';
}

function familyMeta(name, fallbackIndex = 0) {
  const hit = FAMILY_BRAND_TABLE.find((row) => row.match.test(name));
  if (hit) return { id: hit.id, color: hit.color, color2: hit.color2 };
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const color = FAMILY_FALLBACK_PALETTE[fallbackIndex % FAMILY_FALLBACK_PALETTE.length];
  return { id: slug || `family-${fallbackIndex}`, color, color2: color };
}

export function deriveData(yearbook, billing) {
  const yb = yearbook;
  const summary = yb.summary;
  const facts = yb.facts;

  // Brand families are grouped from models[] and normalised by the sum of models[].
  const modelTotal = (yb.models || []).reduce((s, m) => s + Number(m.total || 0), 0) || 1;
  const buckets = new Map();
  for (const m of yb.models || []) {
    const name = familyOf(m);
    let b = buckets.get(name);
    if (!b) {
      b = { name, total: 0, calls: 0, models: [] };
      buckets.set(name, b);
    }
    b.total += Number(m.total || 0);
    b.calls += Number(m.calls || 0);
    if (m.model) b.models.push(m.model);
  }
  const allFamilies = [...buckets.values()]
    .map((b, i) => {
      const meta = familyMeta(b.name, i);
      return {
        name: b.name,
        id: meta.id,
        labelZh: b.name,
        labelEn: b.name,
        color: meta.color,
        color2: meta.color2,
        total: b.total,
        calls: b.calls,
        models: b.models,
        share: modelTotal > 0 ? (b.total / modelTotal) * 100 : 0,
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const brandFamilies = allFamilies.slice(0, 3);
  const brandTotal = brandFamilies.reduce((s, f) => s + f.total, 0);
  const brandShareSum = brandFamilies.reduce((s, f) => s + f.share, 0);

  const projectRanked = [...yb.projects].sort((a, b) => b.total - a.total);
  const topProjects = projectRanked.slice(0, 3).map((p, i) => ({
    ...p,
    rank: i + 1,
    displayZh: projectName(p.name, 'zh'),
    displayEn: projectName(p.name, 'en'),
    display: { zh: projectName(p.name, 'zh'), en: projectName(p.name, 'en') },
  }));

  const sourceRanked = [...yb.sources].sort((a, b) => b.total - a.total);
  const topSources = sourceRanked.slice(0, 3).map((s, i) => ({
    ...s,
    rank: i + 1,
    displayZh: sourceName(s, 'zh'),
    displayEn: sourceName(s, 'en'),
    display: { zh: sourceName(s, 'zh'), en: sourceName(s, 'en') },
  }));

  const hours = [...yb.hours].sort((a, b) => a.hour - b.hour);
  const hoursTotal = hours.reduce((s, h) => s + h.total, 0) || 1;
  const peakHourRow = hours.reduce((best, h) => (h.total > best.total ? h : best), hours[0]);
  const lowHourRow = hours.reduce((low, h) => (h.total < low.total ? h : low), hours[0]);

  // 60 bezel gems: gem i sits at hour i * 24 / 60, values smoothly interpolated around 24h.
  const gemCount = 60;
  const gems = [];
  for (let i = 0; i < gemCount; i++) {
    const hourPos = (i / gemCount) * 24;
    const h0 = Math.floor(hourPos) % 24;
    const h1 = (h0 + 1) % 24;
    const frac = hourPos - Math.floor(hourPos);
    const v0 = hours[h0]?.total || 0;
    const v1 = hours[h1]?.total || 0;
    const value = v0 + (v1 - v0) * frac;
    let band = 'evening';
    if (hourPos >= 1 && hourPos < 6) band = 'deepNight';
    else if (hourPos >= 8 && hourPos < 17) band = 'dayLow';
    gems.push({ index: i, hourPos, value, norm: value / (peakHourRow?.total || 1), band });
  }
  const peakGemIndex = Math.round((Number(facts.peakHour || 0) / 24) * gemCount) % gemCount;

  const months = yb.months.map((m, i) => ({
    ...m,
    index: i,
    labelZh: m.label || monthLabel(m.month, 'zh', i),
    labelEn: monthLabel(m.month, 'en', i),
    valueAll: Number(m.total_all || 0),
  }));
  const maxMonth = months.reduce((best, m) => (m.valueAll > best.valueAll ? m : best), months[0]);

  const platformMac = Number(yb.platforms?.mac?.share_pct || 0);
  const platformWin = Number(yb.platforms?.win?.share_pct || 0);

  const peakDayDate = fmtDate(facts.peakDay);
  const moneyCny = fmtMoney('CNY', billing);
  const moneyUsd = fmtMoney('USD', billing);

  const derived = {
    summary,
    facts,
    hours,
    hoursTotal,
    peakHourRow,
    lowHourRow,
    gems,
    gemCount,
    peakGemIndex,
    months,
    maxMonth,
    brandFamilies,
    allFamilies,
    brandTotal,
    brandShareSum,
    modelTotal,
    topProjects,
    topSources,
    projectsByRank: projectRanked,
    platformMac,
    platformWin,
    peakDayDate,
    moneyCny,
    moneyUsd,
    billing,
    sourceCount: Number(summary.source_count || yb.sources.length),
    sources: yb.sources,
    models: yb.models,
    activeDays: yb.activeDays,
    calendar: yb.calendar,
  };

  // Convenience views used by scenes. All values are runtime strings.
  derived.view = (lang = 'zh') => ({
    totalToken: fmtToken(summary.total, lang),
    activeDays: String(summary.active_days),
    sessions: formatInt(summary.total_sessions),
    sessionsRaw: formatInt(summary.total_sessions),
    calls: fmtCalls(summary.calls, lang),
    streakDays: String(facts.streakDays),
    streakLabel: fmtDays(facts.streakDays, lang),
    peakDay: peakDayDate,
    peakDayToken: fmtToken(facts.peakDayTotal, lang),
    peakDayCalls: fmtCalls(facts.peakDayCalls, lang),
    peakDayCallsRaw: Number(facts.peakDayCalls).toLocaleString('en-US'),
    nightShare: fmtPct(facts.nightSharePct, 1),
    peakHour: fmtHour(facts.peakHour),
    money: (currency) => fmtMoney(currency, billing),
    platformMac: fmtPct(platformMac, 1),
    platformWin: fmtPct(platformWin, 1),
    brandFamilies: brandFamilies.map((f) => ({
      ...f,
      label: lang === 'zh' ? f.labelZh : f.labelEn,
      pct: fmtPct(f.share, 2),
      tokens: fmtToken(f.total, lang),
    })),
    brandShareSum: fmtPct(brandShareSum, 1),
    topProjects: topProjects.map((p) => ({
      ...p,
      name: lang === 'zh' ? p.displayZh : p.displayEn,
      tokens: fmtToken(p.total, lang),
    })),
    topSources: topSources.map((s) => ({
      ...s,
      name: lang === 'zh' ? s.displayZh : s.displayEn,
      tokens: fmtToken(s.total, lang),
    })),
    peakHourRow: {
      hour: fmtHour(peakHourRow?.hour ?? facts.peakHour),
      total: fmtToken(peakHourRow?.total ?? 0, lang),
    },
    lowHourRow: {
      hour: fmtHour(lowHourRow?.hour ?? 9),
      total: fmtToken(lowHourRow?.total ?? 0, lang),
    },
    apiNote: t('label_apiNote', lang),
  });

  return derived;
}

// Sample the interpolated 24h curve at any hour position (0..24), wrapping at 24.
export function sampleHours(hours, hourPos) {
  const h = ((hourPos % 24) + 24) % 24;
  const i0 = Math.floor(h) % 24;
  const i1 = (i0 + 1) % 24;
  const f = h - Math.floor(h);
  const v0 = hours[i0]?.total || 0;
  const v1 = hours[i1]?.total || 0;
  return v0 + (v1 - v0) * f;
}

// Fixed star field data for posters / canvas overlays (deterministic).
export function makePosterStars(seed = 2026, count = 140) {
  const rng = mulberry32(seed);
  const stars = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rng(),
      y: rng(),
      r: 0.5 + rng() * 1.9,
      a: 0.12 + rng() * 0.6,
      hue: rng(),
    });
  }
  return stars;
}
