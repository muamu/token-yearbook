import { PROJECT_NAMES, familyColor } from '../shared/palette.js';

let lang = 'zh';
export function setLang(v) { lang = v === 'en' ? 'en' : 'zh'; }
export const t = (zh, en) => lang === 'en' ? en : zh;
export const int = (n) => Number(n || 0).toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN');
export const pct = (n, digits = 1) => `${Number(n || 0).toFixed(digits)}%`;
export const token = (n) => lang === 'en'
  ? `${(n/1e9).toFixed(2)}B`
  : `${(n/1e8).toFixed(1)}亿`;
export const tokenAuto = (n) => {
  if (lang === 'en') return n >= 1e9 ? `${(n/1e9).toFixed(2)}B` : `${(n/1e6).toFixed(0)}M`;
  return n >= 1e8 ? `${(n/1e8).toFixed(1)}亿` : `${(n/1e4).toFixed(1)}万`;
};
export const calls = (n) => lang === 'en'
  ? (n >= 1e6 ? `${(n/1e6).toFixed(2)}M` : `${Math.round(n/1e3)}K`)
  : `${(n/1e4).toFixed(1)}万`;
export const money = (billing, currency) => currency === 'USD'
  ? `$${int(Math.round(billing.apiValue.totalUsd))}`
  : `¥${int(Math.round(billing.apiValue.totalCny))}`;
export const projectName = (name) => PROJECT_NAMES[name]?.[lang] || name;
export const dateShort = (iso) => {
  const [y,m,d] = iso.split('-');
  return lang === 'en' ? `${m}.${d}` : `${Number(m)}月${Number(d)}日`;
};
export const note = () => t('API 官方标价折算 · 估算', 'API Official List Price · Est.');

// Families are grouped dynamically from models[] (family || vendor); share is relative to models[] total.
export function brandFamilies(models) {
  const list = models || [];
  const groups = new Map();
  for (const m of list) {
    const name = String(m?.family || m?.vendor || '').trim() || 'Other';
    groups.set(name, (groups.get(name) || 0) + Number(m.total || 0));
  }
  const totalModels = list.reduce((s, m) => s + Number(m.total || 0), 0) || 1;
  return [...groups]
    .map(([name, total]) => ({ name, total, value: total, pct: (total / totalModels) * 100 }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    .slice(0, 3)
    .map((f, i) => ({ ...f, color: familyColor(f.name, i) }));
}

export const format = { int, pct, token, tokenAuto, calls, money, projectName, dateShort, note };
