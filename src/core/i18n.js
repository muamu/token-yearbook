// Bilingual strings and strict unit formatters.
// zh tokens: 亿 (>=1e8) and M (<1e8) only. en tokens: B (>=1e9) and M (<1e9) only.
// null/undefined -> 未覆盖 / Uncovered (never 0).
import { formatCalls, formatMoneyCny, USD_CNY } from '../shared/typo.js';
export { formatCalls, formatMoneyCny, USD_CNY };

export const API_LIST_LABEL_ZH = 'API 官方标价折算 · 估算';
export const API_LIST_LABEL_EN = 'API Official List Price · Est.';

export function formatCostPair(obj, currency = 'CNY', decimals = 0) {
  if (!obj) return currency === 'USD' ? '$—' : '¥—';
  if (currency === 'USD') {
    const v = obj.usd !== undefined && obj.usd !== null ? obj.usd : (obj.cny || 0) / USD_CNY;
    return '$' + (decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString('en-US'));
  }
  const v = obj.cny !== undefined && obj.cny !== null ? obj.cny : (obj.usd || 0) * USD_CNY;
  return '¥' + (decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString('en-US'));
}

export function formatToken(n, lang = 'zh') {
  if (n === null || n === undefined || Number.isNaN(Number(n))) {
    return lang === 'en' ? 'Uncovered' : '未覆盖';
  }
  const v = Number(n);
  const a = Math.abs(v);
  if (lang === 'en') {
    if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    return (v / 1e6).toFixed(2) + 'M';
  }
  if (a >= 1e8) {
    const y = v / 1e8;
    return y.toFixed(a >= 1e9 ? 1 : 2) + '亿';
  }
  return (v / 1e6).toFixed(2) + 'M';
}

export function formatInt(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return Math.round(Number(n)).toLocaleString('en-US');
}

export function formatCoverage(data, lang = 'zh') {
  const s = data?.summary || {};
  const fd = String(s.first_day || '').replace(/-/g, '.');
  const ld = String(s.last_day || '').slice(5).replace('-', '.');
  const range = fd && ld ? `${fd} – ${ld}` : '';
  const n = Number(s.source_count) || (Array.isArray(data?.sources) ? data.sources.length : 0);
  if (lang === 'en') return range ? `${range} · All ${n} sources` : `All ${n} sources`;
  return range ? `${range} · ${n} 个来源合计` : `${n} 个来源合计`;
}

export function formatTimecode(t) {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return String(m).padStart(2, '0') + ':' + sec.toFixed(1).padStart(4, '0');
}

export const STR = {
  zh: {
    brand: 'TOKEN YEARBOOK',
    yearTag: '2026 年度算力奇观',
    voice: '语音旁白',
    voiceShort: 'Voice',
    bgm: '背景音乐',
    bgmShort: 'BGM',
    on: '开',
    off: '关',
    cinema: '影院连播',
    interactive: '互动探索',
    unlock: '开启声音 · 聆听完整声画',
    unlockHint: '点击任意位置开启声音',
    unlockSub: '旁白 + 配乐 + 音效',
    soundOn: '声音已开启',
    play: '播放',
    pause: '暂停',
    next: '下一章',
    prev: '上一章',
    subtitleLabel: '字幕',
    coverage: '2026.01.05 – 12.27 · 12 个来源合计',
    coveredNote: '语音关闭时字幕保留 · 音效随背景音乐开关',
    currencyLabel: '货币：人民币 / 美元',
    voiceModeGeneric: '通用旁白',
    voiceModePersonal: '本人旁白',
    apiListLabel: API_LIST_LABEL_ZH,
  },
  en: {
    brand: 'TOKEN YEARBOOK',
    yearTag: '2026 Compute Spectacle',
    voice: 'Voice',
    voiceShort: 'Voice',
    bgm: 'Music (BGM)',
    bgmShort: 'BGM',
    on: 'ON',
    off: 'OFF',
    cinema: 'Cinema',
    interactive: 'Interactive',
    unlock: 'Enable Sound · Full Experience',
    unlockHint: 'Tap anywhere for sound',
    unlockSub: 'Voice + BGM + SFX',
    soundOn: 'Sound On',
    play: 'Play',
    pause: 'Pause',
    next: 'Next chapter',
    prev: 'Previous chapter',
    subtitleLabel: 'Subtitles',
    coverage: '2026.01.05 – 12.27 · All 12 sources',
    coveredNote: 'Subtitles stay when Voice is off · SFX follow BGM',
    currencyLabel: 'Currency: CNY / USD',
    voiceModeGeneric: 'Generic VO',
    voiceModePersonal: 'Personal VO',
    apiListLabel: API_LIST_LABEL_EN,
  },
};

export function makeT(langRef) {
  return (key) => (STR[langRef.lang] || STR.zh)[key] || STR.zh[key] || key;
}
