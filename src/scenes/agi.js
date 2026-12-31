import * as THREE from 'three';
import {
  mulberry32,
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  easeOutExpo,
  createStarfield,
  createGlowTexture,
  makeComposer,
} from '../shared/visual-kit.js';
import { createPelicanRig } from '../shared/pelican.js';
import { BAY_SCALE, BAY_SPEC } from '../shared/pelican-bay.js';
import { createOdometer, easeOutOdometer } from '../shared/odometer.js';
import { createHeroNumeral, heroSpeedRamp } from '../shared/hero-numerals.js';
import { modelBrandColor } from '../shared/brand-colors.js';
import { BILLING_FALLBACK } from '../shared/billing-fallback.js';
import { formatCalls as formatCallsUnit, biStackHTML } from '../shared/typo.js';

const W = 1600;
const H = 2200;
const FONT_SANS = "'Inter', -apple-system, 'SF Pro Display', 'PingFang SC', 'Noto Sans SC', sans-serif";
const FONT_MONO = "'SF Mono', 'Menlo', 'JetBrains Mono', monospace";
const FONT_SERIF = "'Songti SC', 'STSong', 'Noto Serif SC', Georgia, serif";

let _offscreenPosterCanvas = null;

function formatTokenLocal(n, lang = 'zh') {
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

function formatIntLocal(n, lang = 'zh') {
  if (n === null || n === undefined) return lang === 'zh' ? '未覆盖' : 'Uncovered';
  const v = Math.round(Number(n));
  const neg = v < 0 ? '-' : '';
  return `${neg}${String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

function totalMonthVal(months, i) {
  return Number(months[i] ? months[i].total_all || 0 : 0);
}

function hexWithAlpha(hex, alpha) {
  const h = String(hex || '#59e3ff').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(89,227,255,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function roundRectPath(g, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}

function fillRound(g, x, y, w, h, r, fill, stroke = null, lw = 1) {
  roundRectPath(g, x, y, w, h, r);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.stroke();
  }
}

function drawTracked(g, text, x, y, tracking = 4, align = 'center') {
  const chars = Array.from(text);
  let total = 0;
  for (const ch of chars) total += g.measureText(ch).width;
  total += tracking * Math.max(0, chars.length - 1);
  let cx = align === 'center' ? x - total * 0.5 : align === 'right' ? x - total : x;
  const prevAlign = g.textAlign;
  g.textAlign = 'left';
  for (const ch of chars) {
    g.fillText(ch, cx, y);
    cx += g.measureText(ch).width + tracking;
  }
  g.textAlign = prevAlign;
  return total;
}

function fitFont(g, text, x, y, maxWidth, size, weight = '400', family = FONT_SANS, minSize = 12, align = 'left') {
  let s = size;
  while (s > minSize) {
    g.font = `${weight} ${s}px ${family}`;
    if (g.measureText(text).width <= maxWidth) break;
    s -= 1;
  }
  g.font = `${weight} ${s}px ${family}`;
  g.textAlign = align;
  g.fillText(text, x, y);
  return s;
}

// Stacked bilingual label on canvas: Chinese above (bold), English below (tracked, 72% alpha).
function drawBiLabel(g, zhTxt, enTxt, cx, yZh, zhSize, enSize, zhColor = '#E6EEFB') {
  g.textAlign = 'center';
  g.fillStyle = zhColor;
  g.font = `700 ${zhSize}px ${FONT_SANS}`;
  g.fillText(zhTxt, cx, yZh);
  g.fillStyle = 'rgba(228,238,255,0.72)';
  g.font = `600 ${enSize}px ${FONT_SANS}`;
  drawTracked(g, enTxt, cx, yZh + zhSize * 1.36, enSize * 0.28, 'center');
}

// Big number with slightly smaller unit suffix, optically centered as one unit.
function drawUnitNumber(g, text, cx, baselineY, numSize, unitSize, fillStyle, unitColor = '#E8C67A') {
  const m = String(text).match(/^(.*?)(亿|万|B|M|K)?$/u);
  const num = m ? m[1] : String(text);
  const unit = m && m[2] ? m[2] : '';
  g.font = `850 ${numSize}px ${FONT_SANS}`;
  const nw = g.measureText(num).width;
  let uw = 0;
  if (unit) {
    g.font = `800 ${unitSize}px ${FONT_SANS}`;
    uw = g.measureText(unit).width;
  }
  const gap = unit ? unitSize * 0.14 : 0;
  const totalW = nw + uw + gap;
  const startX = cx - totalW * 0.5;
  g.textAlign = 'left';
  g.font = `850 ${numSize}px ${FONT_SANS}`;
  g.fillStyle = fillStyle;
  g.fillText(num, startX, baselineY);
  if (unit) {
    g.font = `800 ${unitSize}px ${FONT_SANS}`;
    g.fillStyle = unitColor;
    g.fillText(unit, startX + nw + gap, baselineY);
  }
  return totalW;
}

function drawBrandBar(g, x, y, w, h, brand, vertical = false) {
  g.save();
  roundRectPath(g, x, y, w, h, h * 0.5 > 6 ? 8 : h * 0.5);
  if (brand.gradient) {
    const grad = vertical
      ? g.createLinearGradient(x, y, x, y + h)
      : g.createLinearGradient(x, y, x + w, y);
    brand.gradient.forEach((c, i) => grad.addColorStop(i / (brand.gradient.length - 1), c));
    g.fillStyle = grad;
  } else {
    g.fillStyle = brand.core;
  }
  if (brand.dark) {
    g.shadowColor = '#FFFFFF';
    g.shadowBlur = 26;
  } else {
    g.shadowColor = brand.glow || brand.core;
    g.shadowBlur = 16;
  }
  g.fill();
  g.shadowBlur = 0;
  g.lineWidth = brand.dark ? 4.5 : 2.2;
  g.strokeStyle = brand.dark ? '#FFFFFF' : brand.rim;
  g.stroke();
  g.restore();
}

const MODEL_SHORT_NAMES = {
  glm: 'GLM',
  claude: 'Claude',
  deepseek: 'DeepSeek',
  gemini: 'Gemini',
  openai: 'OpenAI',
  qwen: 'Qwen',
  kimi: 'Kimi',
  minimax: 'MiniMax',
  stepfun: 'StepFun',
};

function modelShortLabel(m, brand) {
  return MODEL_SHORT_NAMES[brand.key] || String(m.model || m.name || '').slice(0, 14) || 'Model';
}

function drawStarIcon(g, cx, cy, rOuter, rInner, points = 4) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

// ---------------------------------------------------------------------------
// Poster 1: Annual Compute Ledger (1600 x 2200) — deep-space matte, high whitespace
// ---------------------------------------------------------------------------
function drawReceiptPoster(g, data, lang = 'zh', opts = {}) {
  const zh = lang !== 'en';
  const currency = String(opts.currency || 'CNY').toUpperCase() === 'USD' ? 'USD' : 'CNY';
  const billing = opts.billing || BILLING_FALLBACK;
  const apiVal = billing.apiValue || BILLING_FALLBACK.apiValue;
  const s = data.summary || {};
  const f = data.facts || {};
  const models = (data.models || []).slice(0, 3);

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  // Deep-space matte backdrop with faint ambient light only
  g.fillStyle = '#060B16';
  g.fillRect(0, 0, W, H);
  const baseGrad = g.createRadialGradient(800, 980, 60, 800, 1040, 1350);
  baseGrad.addColorStop(0, '#101D35');
  baseGrad.addColorStop(0.55, '#0A1324');
  baseGrad.addColorStop(1, '#050912');
  g.fillStyle = baseGrad;
  g.fillRect(0, 0, W, H);

  const glows = [
    [800, 250, 720, 'rgba(216,178,106,0.11)'],
    [800, 730, 680, 'rgba(72,150,255,0.08)'],
    [800, 1860, 560, 'rgba(216,178,106,0.06)'],
  ];
  for (const [gx, gy, gr, col] of glows) {
    const rg = g.createRadialGradient(gx, gy, 0, gx, gy, gr);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }

  // Sparse micro-stars (seeded, ultra subtle)
  const rand = mulberry32(20261220);
  for (let i = 0; i < 110; i++) {
    const x = 60 + rand() * (W - 120);
    const y = 50 + rand() * (H - 100);
    const r = 0.9 + rand() * 1.6;
    g.fillStyle = i % 6 === 0 ? `rgba(246,214,148,${(0.16 + rand() * 0.25).toFixed(3)})` : `rgba(180,214,255,${(0.10 + rand() * 0.22).toFixed(3)})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  // 1. Minimal brand + stacked bilingual title + date
  g.textAlign = 'center';
  g.fillStyle = 'rgba(216,178,106,0.88)';
  g.font = `600 26px ${FONT_SANS}`;
  drawTracked(g, 'TOKEN YEARBOOK 2026', 800, 168, 7, 'center');

  g.strokeStyle = 'rgba(216,178,106,0.45)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(768, 208);
  g.lineTo(832, 208);
  g.stroke();

  g.fillStyle = '#F8F5EE';
  fitFont(g, zh ? '2026 年度算力账单' : 'Ledger', 800, 306, 1240, zh ? 88 : 104, 800, FONT_SANS, 64, 'center');
  g.fillStyle = 'rgba(228,238,255,0.72)';
  g.font = `500 34px ${FONT_SANS}`;
  drawTracked(g, 'ANNUAL COMPUTE LEDGER', 800, 372, 8.5, 'center');
  g.fillStyle = 'rgba(184,200,226,0.78)';
  g.font = `500 28px ${FONT_MONO}`;
  const rangeStart = String(s.first_day || '2026-01-13').replace(/-/g, '.');
  const rangeEnd = String(s.last_day || '2026-12-27').slice(5).replace('-', '.');
  drawTracked(g, `${rangeStart} – ${rangeEnd}`, 800, 428, 3, 'center');

  // 2. Core 1: Total Tokens
  drawBiLabel(g, '年度 Token 总量', 'ANNUAL TOKENS', 800, 540, 28, 19, 'rgba(222,232,248,0.92)');
  const heroStr = formatTokenLocal(s.total, lang);
  const numGrad = g.createLinearGradient(0, 606, 0, 796);
  numGrad.addColorStop(0, '#FFFFFF');
  numGrad.addColorStop(1, '#F2E2BC');
  drawUnitNumber(g, heroStr, 800, 782, 224, 108, numGrad, '#E8C67A');

  // 3. Core 2: Sessions (centered cleanly)
  drawUnitNumber(g, formatIntLocal(s.total_sessions ?? 0, lang), 800, 1028, 144, 72, '#F6F9FF', '#E8C67A');
  drawBiLabel(g, '年度会话', 'SESSIONS', 800, 1090, 28, 18);

  // Subtle platform breakdown line (dynamic source_count + Mac / Win share_pct)
  const platMac = Number(data.platforms?.mac?.share_pct ?? 0).toFixed(1);
  const platWin = Number(data.platforms?.win?.share_pct ?? 0).toFixed(1);
  const srcCount = s.source_count ?? 18;
  g.textAlign = 'center';
  g.fillStyle = 'rgba(186,216,255,0.88)';
  const platLine = zh
    ? `${srcCount} Agent工具 · Mac ${platMac}% / Win ${platWin}%`
    : `${srcCount} Agent Tools · Mac ${platMac}% / Win ${platWin}%`;
  fitFont(g, platLine, 800, 1188, 1280, 27, 600, FONT_SANS, 21, 'center');

  g.strokeStyle = 'rgba(190,214,255,0.11)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(540, 1236);
  g.lineTo(1060, 1236);
  g.stroke();

  // 4. Core 3: Active days & longest streak
  drawUnitNumber(g, String(s.active_days ?? 0), 520, 1344, 132, 60, '#F6F9FF');
  drawBiLabel(g, '活跃日', 'ACTIVE DAYS', 520, 1406, 26, 17);

  drawUnitNumber(g, String(f.streakDays ?? 0), 1080, 1344, 132, 60, '#F6F9FF');
  drawBiLabel(g, '最长连击', 'LONGEST STREAK', 1080, 1406, 26, 17);

  // 5. Core 4: Top 3 model families (derived from data.models[] by family / vendor)
  drawBiLabel(g, '三大主力模型家族', 'TOP 3 MODEL FAMILIES', 800, 1522, 23, 15, 'rgba(216,178,106,0.9)');
  const allModels = Array.isArray(data.models) ? data.models : [];
  const famMap = new Map();
  for (const m of allModels) {
    const key = String(m.family || m.vendor || m.model || m.name || '').trim();
    if (!key) continue;
    const cur = famMap.get(key) || { key, total: 0, share: 0 };
    cur.total += Number(m.total || 0);
    cur.share += Number(m.share_pct || 0);
    famMap.set(key, cur);
  }
  const families = Array.from(famMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 3)
    .map((fam) => {
      const brand = modelBrandColor(fam.key, fam.key);
      return { ...fam, color: brand.core, rim: brand.rim, glow: brand.glow, dark: !!brand.dark, gradient: brand.gradient || null };
    });
  const colXs = [330, 800, 1270];
  for (let i = 0; i < 3; i++) {
    const fam = families[i];
    const colX = colXs[i];
    if (!fam) continue;
    const brandObj = { key: fam.key.toLowerCase(), core: fam.color, rim: fam.rim, glow: fam.glow, dark: fam.dark, gradient: fam.gradient };
    drawBrandBar(g, colX - 180, 1590, 360, 24, brandObj);
    g.textAlign = 'center';
    g.fillStyle = '#F6F9FF';
    fitFont(g, fam.key, colX, 1672, 380, 36, 700, FONT_SANS, 28, 'center');
    g.fillStyle = fam.rim;
    fitFont(g, `${fam.share.toFixed(1)}%`, colX, 1740, 380, 54, 800, FONT_SANS, 40, 'center');
  }

  // 6. Core 5: Simplified API official list-price estimate (CNY / USD switch, single concise label)
  const cny = apiVal.totalCny ?? BILLING_FALLBACK.apiValue.totalCny;
  const usd = apiVal.totalUsd ?? BILLING_FALLBACK.apiValue.totalUsd;
  const costStr = currency === 'USD'
    ? '$' + Math.round(usd).toLocaleString('en-US')
    : '¥' + Math.round(cny).toLocaleString('en-US');
  drawUnitNumber(g, costStr, 800, 1924, 126, 80, '#FFE3A3', '#FFE3A3');
  g.textAlign = 'center';
  g.fillStyle = 'rgba(237,243,255,0.92)';
  fitFont(
    g,
    zh ? 'API 官方标价折算 · 估算' : 'API Official List Price · Est.',
    800,
    1996,
    1200,
    30,
    600,
    FONT_SANS,
    24,
    'center',
  );

  // Bottom single fine-print line
  g.textAlign = 'center';
  g.fillStyle = 'rgba(168,190,220,0.72)';
  g.font = `400 24px ${FONT_SANS}`;
  const foot = zh
    ? `统计区间 ${rangeStart}–${rangeEnd}，共 ${srcCount} 源，未拆分明细的来源按比例估算`
    : `${rangeStart}–${rangeEnd}, ${srcCount} sources, unsplit sources prorated`;
  fitFont(g, foot, 800, 2138, 1380, 24, 400, FONT_SANS, 20, 'center');
  g.restore();
}

// ---------------------------------------------------------------------------
// Poster 2: Compute Star Map (1600 x 2200) — core astrolabe skeleton, big type
// ---------------------------------------------------------------------------
function drawStarmapPoster(g, data, lang = 'zh') {
  const zh = lang !== 'en';
  const s = data.summary || {};
  const f = data.facts || {};
  const months = data.months || [];
  const sources = data.sources || [];
  const models = (data.models || []).slice(0, 3);
  const fmt = (n) => formatTokenLocal(n, lang);

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  // Velvet midnight backdrop
  g.fillStyle = '#060B1A';
  g.fillRect(0, 0, W, H);
  const bgGrad = g.createRadialGradient(800, 1060, 40, 800, 1060, 1150);
  bgGrad.addColorStop(0, '#152850');
  bgGrad.addColorStop(0.5, '#0D1933');
  bgGrad.addColorStop(1, '#050915');
  g.fillStyle = bgGrad;
  g.fillRect(0, 0, W, H);

  for (const [nx, ny, nr, col] of [
    [420, 800, 460, 'rgba(56,189,248,0.08)'],
    [1180, 1160, 480, 'rgba(157,123,255,0.08)'],
    [800, 1060, 420, 'rgba(255,190,92,0.06)'],
  ]) {
    const rg = g.createRadialGradient(nx, ny, 0, nx, ny, nr);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(nx - nr, ny - nr, nr * 2, nr * 2);
  }

  const rand = mulberry32(88021);
  for (let i = 0; i < 700; i++) {
    const x = 50 + rand() * (W - 100);
    const y = 50 + rand() * (H - 100);
    const r = 0.6 + rand() * 1.5;
    g.fillStyle = i % 5 === 0 ? `rgba(255,214,140,${(0.12 + rand() * 0.42).toFixed(2)})` : `rgba(190,225,255,${(0.10 + rand() * 0.4).toFixed(2)})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  // Hairline outer frame
  g.strokeStyle = 'rgba(214,175,102,0.38)';
  g.lineWidth = 2;
  g.strokeRect(40, 40, W - 80, H - 80);
  for (const [cx2, cy2] of [[40, 40], [W - 40, 40], [40, H - 40], [W - 40, H - 40]]) {
    g.strokeStyle = 'rgba(214,175,102,0.55)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx2, cy2, 11, 0, Math.PI * 2);
    g.stroke();
  }

  // Top title block: Chinese above, English below, enlarged date
  g.textAlign = 'center';
  g.fillStyle = 'rgba(216,178,106,0.85)';
  g.font = `600 25px ${FONT_SANS}`;
  drawTracked(g, 'TOKEN YEARBOOK 2026', 800, 118, 6, 'center');

  const goldGrad = g.createLinearGradient(420, 140, 1180, 230);
  goldGrad.addColorStop(0, '#D8B26A');
  goldGrad.addColorStop(0.5, '#FFF0CC');
  goldGrad.addColorStop(1, '#D8B26A');
  g.fillStyle = goldGrad;
  fitFont(g, '2026 年度算力星图', 800, 212, 1380, 80, 800, FONT_SANS, 64, 'center');

  g.fillStyle = 'rgba(228,238,255,0.72)';
  g.font = `500 38px ${FONT_SANS}`;
  drawTracked(g, 'ANNUAL COMPUTE STAR MAP', 800, 272, 7.5, 'center');

  g.fillStyle = '#D3C08E';
  g.font = `500 34px ${FONT_MONO}`;
  const rangeStart = String(s.first_day || '2026-01-13').replace(/-/g, '.');
  const rangeEnd = String(s.last_day || '2026-12-27').slice(5).replace('-', '.');
  drawTracked(g, `${rangeStart} – ${rangeEnd}`, 800, 326, 3, 'center');

  // Astrolabe geometry
  const cx = 800;
  const cy = 1060;
  const R_MED = 258;
  const r0 = 272;
  const spokeSpan = 172;
  const peak = f.peakMonthTotal || 1;
  const step = (Math.PI * 2) / 12;

  // Outer clean rings (no degree numerals, no stray ellipses)
  for (const [rr, col, lw, dash] of [
    [460, 'rgba(214,175,102,0.38)', 1.4, [4, 8]],
    [448, 'rgba(230,196,124,0.85)', 2.2, null],
    [r0, 'rgba(125,232,255,0.40)', 1.5, [6, 5]],
  ]) {
    g.save();
    g.strokeStyle = col;
    g.lineWidth = lw;
    if (dash) g.setLineDash(dash);
    g.beginPath();
    g.arc(cx, cy, rr, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  // Minimal sector hairlines + short radial ticks toward month labels
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI / 2 + i * step;
    const b = a - step * 0.5;
    g.strokeStyle = 'rgba(170,205,255,0.09)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx + Math.cos(b) * r0, cy + Math.sin(b) * r0);
    g.lineTo(cx + Math.cos(b) * 448, cy + Math.sin(b) * 448);
    g.stroke();
    g.strokeStyle = 'rgba(230,196,124,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 448, cy + Math.sin(a) * 448);
    g.lineTo(cx + Math.cos(a) * 474, cy + Math.sin(a) * 474);
    g.stroke();
  }

  // Month colors & petal spokes
  const monthColors = [];
  for (let i = 0; i < 12; i++) {
    let col;
    if (i === 9) col = '#FFBE5C';
    else if (i === 8 || i === 10) col = i === 8 ? '#7AD9FF' : '#FFD27D';
    else if (i < 6) col = i / 5 < 0.5 ? '#5DB4FF' : '#4FD6C8';
    else col = '#6EC8FF';
    monthColors.push(col);
  }

  for (let i = 0; i < 12; i++) {
    const total = totalMonthVal(months, i);
    const a = -Math.PI / 2 + i * step;
    const col = monthColors[i];
    if (total === 0) {
      g.save();
      g.strokeStyle = 'rgba(125,232,255,0.85)';
      g.lineWidth = 2.6;
      g.setLineDash([8, 8]);
      for (const rr of [r0 + 10, r0 + 26, r0 + 42]) {
        g.beginPath();
        g.arc(cx, cy, rr, a - step * 0.42, a + step * 0.42);
        g.stroke();
      }
      g.restore();
      continue;
    }
    const norm = total / peak;
    // Soft colored sector fan backdrop so each month's petal cluster glows
    const aHalf = step * 0.42;
    const tipR = r0 + spokeSpan * norm;
    const grad = g.createRadialGradient(cx, cy, r0, cx, cy, tipR + 1);
    grad.addColorStop(0, hexWithAlpha(col, 0.17));
    grad.addColorStop(1, hexWithAlpha(col, 0.02));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(cx + Math.cos(a - aHalf) * r0, cy + Math.sin(a - aHalf) * r0);
    g.arc(cx, cy, r0, a - aHalf, a + aHalf);
    g.lineTo(cx + Math.cos(a + aHalf) * tipR, cy + Math.sin(a + aHalf) * tipR);
    g.arc(cx, cy, tipR, a + aHalf, a - aHalf, true);
    g.closePath();
    g.fill();

    const spokes = 13;
    for (let k = 0; k < spokes; k++) {
      const u = k / (spokes - 1) - 0.5;
      const sa = a + u * step * 0.86;
      const petal = 1 - Math.pow(Math.abs(u) * 1.8, 2) * 0.32;
      const rr = r0 + spokeSpan * norm * petal;
      const x1 = cx + Math.cos(sa) * r0;
      const y1 = cy + Math.sin(sa) * r0;
      const x2 = cx + Math.cos(sa) * rr;
      const y2 = cy + Math.sin(sa) * rr;
      g.lineCap = 'round';
      g.strokeStyle = hexWithAlpha(col, k === 6 ? 0.34 : 0.2);
      g.lineWidth = k === 6 ? 9 : 6;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
      g.strokeStyle = hexWithAlpha(col, k === 6 ? 0.98 : 0.74);
      g.lineWidth = k === 6 ? 2.6 : 1.5;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
      if (k === 6) {
        g.fillStyle = col;
        g.beginPath();
        g.arc(x2, y2, 6, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // Monthly trend star-polygon
  const pts = months.slice(0, 12).map((m, i) => {
    const a = -Math.PI / 2 + i * step;
    const rr = r0 + spokeSpan * (Number(m.total_all || 0) / peak);
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  });
  if (pts.length === 12) {
    g.save();
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < 12; i++) {
      const p0 = pts[(i + 11) % 12];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % 12];
      const p3 = pts[(i + 2) % 12];
      g.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
        p2[0], p2[1],
      );
    }
    g.closePath();
    g.fillStyle = 'rgba(255,190,92,0.07)';
    g.fill();
    for (const [lw, col] of [[12, 'rgba(255,190,92,0.10)'], [5, 'rgba(255,190,92,0.26)'], [2.6, '#FFD88A']]) {
      g.lineWidth = lw;
      g.strokeStyle = col;
      g.stroke();
    }
    g.restore();

    pts.forEach(([px2, py2], i) => {
      if (i === 6) return;
      g.fillStyle = i === 9 ? '#FFBE5C' : '#FFE3A3';
      g.beginPath();
      g.arc(px2, py2, i === 9 ? 9 : 5.5, 0, Math.PI * 2);
      g.fill();
    });
    g.fillStyle = '#081226';
    g.strokeStyle = '#7DE8FF';
    g.lineWidth = 2.8;
    g.beginPath();
    g.arc(pts[6][0], pts[6][1], 9, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  // Center Polaris medallion (solid fill covers inner line ends cleanly)
  const medGrad = g.createRadialGradient(cx, cy, 10, cx, cy, R_MED);
  medGrad.addColorStop(0, '#1E3A6E');
  medGrad.addColorStop(0.65, '#102142');
  medGrad.addColorStop(1, '#081326');
  g.fillStyle = medGrad;
  g.beginPath();
  g.arc(cx, cy, R_MED, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(216,178,106,0.85)';
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = 'rgba(125,232,255,0.30)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(cx, cy, R_MED - 12, 0, Math.PI * 2);
  g.stroke();

  g.save();
  g.strokeStyle = 'rgba(255,216,138,0.20)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rA = R_MED - 40;
    const rB = R_MED - (i % 3 === 0 ? 20 : 28);
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * rA, cy + Math.sin(a) * rA);
    g.lineTo(cx + Math.cos(a) * rB, cy + Math.sin(a) * rB);
    g.stroke();
  }
  g.restore();

  // Medallion biStack label (zh big above, en small below) + 136px hero number
  g.textAlign = 'center';
  g.fillStyle = '#F0D08A';
  g.font = `700 30px ${FONT_SANS}`;
  g.fillText('全年 Token 总量', cx, cy - 120);
  g.fillStyle = 'rgba(228,238,255,0.72)';
  g.font = `600 20px ${FONT_SANS}`;
  drawTracked(g, 'ANNUAL TOKENS', cx, cy - 86, 4, 'center');

  g.fillStyle = '#FFF2D4';
  fitFont(g, fmt(s.total), cx, cy + 40, 440, 138, 800, FONT_SANS, 116, 'center');

  g.fillStyle = '#FFD88A';
  drawStarIcon(g, cx, cy + 108, 16, 5, 4);
  g.fill();
  for (const sx of [-34, 34]) {
    g.globalAlpha = 0.6;
    drawStarIcon(g, cx + sx, cy + 108, 7, 2.4, 4);
    g.fill();
  }
  g.globalAlpha = 1;

  // Month labels & values outside outer ring (44px bold name, 46px bold value)
  const enM = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI / 2 + i * step;
    const total = totalMonthVal(months, i);
    const lx = cx + Math.cos(a) * 580;
    const ly = cy + Math.sin(a) * 580;
    g.textAlign = 'center';
    g.fillStyle = total === 0 ? '#8FEAFF' : i === 9 ? '#FFD88A' : '#EFE3C6';
    fitFont(g, zh ? `${i + 1}月` : enM[i], lx, ly - 6, 220, 44, 800, FONT_SANS, 40, 'center');
    g.fillStyle = total === 0 ? '#8FEAFF' : i === 9 ? '#FFD88A' : '#F6F9FF';
    fitFont(g, total === 0 ? '0' : fmt(total), lx, ly + 48, 220, 46, 800, FONT_SANS, 38, 'center');
  }

  // Peak callout (10月 59.9亿) at verified collision-free slot
  if (pts.length === 12) {
    const vx = pts[9][0];
    const vy = pts[9][1];
    const pa = (195 * Math.PI) / 180;
    const px = cx + Math.cos(pa) * 495;
    const py = cy + Math.sin(pa) * 495;
    g.strokeStyle = 'rgba(255,190,92,0.75)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(vx, vy);
    g.lineTo(px, py);
    g.stroke();

    const peakTxt = zh ? `峰值 ${fmt(totalMonthVal(months, 9))}` : `PEAK ${fmt(totalMonthVal(months, 9))}`;
    g.font = `800 44px ${FONT_SANS}`;
    const tw = g.measureText(peakTxt).width + 52;
    fillRound(g, px - tw * 0.5, py - 34, tw, 68, 34, 'rgba(12,24,48,0.96)', '#FFBE5C', 2.2);
    g.fillStyle = '#FFD88A';
    g.textAlign = 'center';
    g.font = `800 44px ${FONT_SANS}`;
    g.fillText(peakTxt, px, py + 15);
  }

  // 4 core source satellites on outer orbit r=655 + non-crossing short leaders to 4 perimeter cards
  const unsplitOf = (src) => src.has_split === false || src.input === null || src.input === undefined;
  const maxSrc = sources.reduce((mx, x) => Math.max(mx, Number(x.total || 0)), 1) || 1;
  const splitSorted = sources.filter((src) => !unsplitOf(src)).sort((a, b) => Number(b.total || 0) - Number(a.total || 0));
  const unsplitSorted = sources.filter((src) => unsplitOf(src)).sort((a, b) => Number(b.total || 0) - Number(a.total || 0));
  // Slots: NW (largest unsplit source), NE, SW, SE
  const slotSources = [unsplitSorted[0], splitSorted[0], splitSorted[1], splitSorted[2]];
  const slotAngles = [-110, -70, 110, 70];
  const slotCards = [
    { x: 250, y: 396, portX: 400, portY: 418 },
    { x: 1350, y: 396, portX: 1200, portY: 418 },
    { x: 250, y: 1740, portX: 400, portY: 1718 },
    { x: 1350, y: 1740, portX: 1200, portY: 1718 },
  ];

  for (let k = 0; k < 4; k++) {
    const src = slotSources[k];
    const card = slotCards[k];
    if (!src || !card) continue;
    const sa = (slotAngles[k] * Math.PI) / 180;
    const nx = cx + Math.cos(sa) * 655;
    const ny = cy + Math.sin(sa) * 655;
    const hasTotal = src.total !== null && src.total !== undefined;
    const showMissing = !hasTotal;
    const unsplit = unsplitOf(src);
    const col = unsplit ? '#FFBE5C' : (src.color || '#59E3FF');
    const displayName = String(src.short || src.name || '').replace(/\s*IDE\b/i, '').trim();

    // Leader first so card background covers its inner endpoint
    g.strokeStyle = unsplit ? 'rgba(255,190,92,0.72)' : 'rgba(216,178,106,0.58)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(nx, ny);
    g.lineTo(card.portX, card.portY);
    g.stroke();

    // Enlarged satellite node on orbit
    const rad = 16 + 10 * Math.sqrt(Number(src.total || 0) / maxSrc);
    g.fillStyle = hexWithAlpha(col, 0.22);
    g.beginPath();
    g.arc(nx, ny, rad + 14, 0, Math.PI * 2);
    g.fill();
    if (showMissing) {
      g.fillStyle = '#081226';
      g.beginPath();
      g.arc(nx, ny, rad, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#FFBE5C';
      g.lineWidth = 3;
      g.stroke();
      g.save();
      g.setLineDash([5, 5]);
      g.lineWidth = 2;
      g.beginPath();
      g.arc(nx, ny, rad + 8, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    } else {
      g.fillStyle = col;
      g.beginPath();
      g.arc(nx, ny, rad, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#F5F0E4';
      g.lineWidth = 2;
      g.stroke();
    }

    // Card (2 lines, all large type; always show real total when available)
    const cw = 320;
    const chH = 116;
    fillRound(g, card.x - cw * 0.5, card.y - chH * 0.5, cw, chH, 22, 'rgba(10,20,42,0.90)', unsplit ? 'rgba(255,190,92,0.48)' : 'rgba(216,178,106,0.36)', 1.8);
    g.textAlign = 'center';
    g.fillStyle = '#F3E7CB';
    fitFont(g, displayName, card.x, card.y - 10, cw - 28, 34, 700, FONT_SANS, 27, 'center');
    g.fillStyle = unsplit ? '#FFD88A' : '#8FEAFF';
    if (hasTotal) {
      fitFont(g, fmt(src.total), card.x, card.y + 38, cw - 28, 40, 800, FONT_SANS, 34, 'center');
    } else {
      fitFont(g, '—', card.x, card.y + 38, cw - 28, 40, 800, FONT_SANS, 34, 'center');
    }
  }

  // Bottom core model constellation (Top 3 models, brand colors, enlarged text)
  g.strokeStyle = 'rgba(216,178,106,0.32)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(140, 1810);
  g.lineTo(1460, 1810);
  g.stroke();

  g.textAlign = 'center';
  g.fillStyle = '#D8B26A';
  fitFont(g, zh ? '主力模型 Top 3' : 'TOP 3 MODELS', 800, 1864, 1200, 32, 700, FONT_SANS, 32, 'center');

  const mCardX = [100, 580, 1060];
  for (let i = 0; i < 3; i++) {
    const m = models[i];
    const x = mCardX[i];
    const y = 1896;
    const w = 440;
    const h = 148;
    const cg = g.createLinearGradient(x, y, x + w, y + h);
    cg.addColorStop(0, 'rgba(20,36,70,0.88)');
    cg.addColorStop(1, 'rgba(10,20,42,0.92)');
    fillRound(g, x, y, w, h, 20, cg, 'rgba(214,175,102,0.32)', 1.5);
    if (m) {
      const brand = modelBrandColor(m.model, m.vendor || '');
      drawBrandBar(g, x + 22, y + 26, 12, h - 52, brand, true);
      g.textAlign = 'left';
      g.fillStyle = '#F5ECD8';
      fitFont(g, modelShortLabel(m, brand), x + 52, y + 64, w - 76, 36, 700, FONT_SANS, 30, 'left');
      g.fillStyle = brand.dark ? '#FFFFFF' : brand.rim;
      fitFont(g, fmt(m.total), x + 52, y + 118, w - 76, 40, 800, FONT_SANS, 32, 'left');
    }
  }

  g.textAlign = 'center';
  g.fillStyle = 'rgba(199,183,143,0.88)';
  g.font = `500 26px ${FONT_SANS}`;
  g.fillText(
    zh ? `${s.active_days ?? 270} 个活跃日，${s.source_count || 18} 个数据来源` : `${s.active_days ?? 270} active days, ${s.source_count || 18} data sources`,
    800,
    2116,
  );
  g.restore();
}

export function renderPosterDataURL(kind, data, lang = 'zh', opts = {}) {
  if (typeof document === 'undefined') return '';
  if (!_offscreenPosterCanvas) {
    _offscreenPosterCanvas = document.createElement('canvas');
    _offscreenPosterCanvas.width = W;
    _offscreenPosterCanvas.height = H;
  }
  const canvas = _offscreenPosterCanvas;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, W, H);
  const currency = String(opts.currency || 'CNY').toUpperCase() === 'USD' ? 'USD' : 'CNY';
  const billing = opts.billing || BILLING_FALLBACK;
  if (kind === 'starmap') drawStarmapPoster(g, data, lang);
  else drawReceiptPoster(g, data, lang, { currency, billing });
  return canvas.toDataURL('image/png');
}

// ---------------------------------------------------------------------------
// GLSL Shaders (GLSL1 style: varying / attribute / gl_FragColor)
// ---------------------------------------------------------------------------

const DS_DEG = Math.PI / 180;

const SKY_VERT = `
varying vec3 vLocal;
void main() {
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Midnight indigo observatory sky. Horizon sits at dir.y = 0 (framed to screen y≈648 at the anchor).
// Dawn: sun disc clipped by the horizon, warm halo, crepuscular fan. Gallery: quiet museum wall.
const SKY_FRAG = `
uniform float uTime;
uniform float uDawn;
uniform float uGallery;
uniform float uSunAz;
uniform float uSunElev;
uniform float uSunR;
varying vec3 vLocal;

void main() {
  vec3 dir = normalize(vLocal);
  float h = dir.y;
  float az = atan(dir.x, -dir.z);

  // ---- deep midnight indigo ----
  vec3 zenith = vec3(0.0042, 0.0072, 0.0260);
  vec3 mid    = vec3(0.0085, 0.0175, 0.0580);
  vec3 low    = vec3(0.0260, 0.0500, 0.1320);
  vec3 col = mix(low, mid, smoothstep(0.0, 0.17, h));
  col = mix(col, zenith, smoothstep(0.15, 0.74, h));
  float above = smoothstep(-0.0022, 0.0030, h);
  // hairline blue horizon glow, then dark ground silhouette below
  col += vec3(0.040, 0.070, 0.170) * exp(-max(h, 0.0) / 0.024) * above;
  col += vec3(0.30, 0.42, 0.70) * exp(-max(h, 0.0) / 0.0022) * above * 0.16;
  vec3 ground = vec3(0.0050, 0.0075, 0.0150);
  col = mix(ground, col, above);

  // ---- golden dawn ----
  float dAz = az - uSunAz;
  dAz = atan(sin(dAz), cos(dAz));
  float ce = cos(clamp(uSunElev, -0.30, 0.30));
  vec2 sp = vec2(dAz * ce, h - uSunElev);
  float sr = length(sp);
  float sun = smoothstep(uSunR * 1.05, uSunR * 0.80, sr) * above;
  float halo = exp(-sr * sr / 0.030) * 0.44 + exp(-sr * sr / 0.40) * 0.18;
  float _bw = (h - max(uSunElev, 0.0) * 0.45) / 0.075;
  float bandWarm = exp(-_bw * _bw) * exp(-abs(dAz) * 2.1);
  // crepuscular rays fanning upward from the sunrise point
  float ra = dAz * 13.0;
  float raysA = pow(max(1e-4, sin(ra + sin(ra * 0.37 + 1.7 + uTime * 0.05) * 1.9)), 7.0);
  float raysB = pow(max(1e-4, sin(dAz * 27.0 + 2.1 - uTime * 0.03)), 12.0);
  float rayMask = exp(-max(h - max(uSunElev, 0.0), 0.0) * 5.4) * smoothstep(uSunElev - 0.02, uSunElev + 0.05, h);
  float fan = (raysA * 0.62 + raysB * 0.38) * rayMask * exp(-abs(dAz) * 2.0);
  vec3 cHot = vec3(1.16, 0.76, 0.34);
  vec3 cRose = vec3(0.76, 0.32, 0.26);
  vec3 cRay = vec3(0.92, 0.52, 0.24);
  vec3 dawn = cHot * (sun * 0.68 + halo * 0.38) + cRose * bandWarm * 0.24 + cRay * fan * 0.26;
  float dawnOn = uDawn * (1.0 - uGallery);
  col += dawn * dawnOn * above;
  // atmospheric bleed over the silhouette edge
  col += (vec3(0.96, 0.58, 0.26) * halo * 0.22 + vec3(0.68, 0.28, 0.22) * bandWarm * 0.12) * dawnOn * (1.0 - above);

  // ---- quiet midnight gallery wall ----
  float aur = 0.5 + 0.5 * sin(dir.x * 2.2 + uTime * 0.022) * sin(dir.y * 3.4 - uTime * 0.016 + dir.z * 1.2);
  vec3 museum = vec3(0.0038, 0.0068, 0.0190) + vec3(0.0036, 0.0056, 0.0120) * aur * smoothstep(0.35, 0.95, h + 0.25);
  float _mh = (h - 0.40) / 0.22;
  museum += vec3(0.0090, 0.0125, 0.0210) * exp(-_mh * _mh) * (0.55 + 0.45 * exp(-dir.x * dir.x * 5.0));
  col = mix(col, museum, uGallery);
  gl_FragColor = vec4(col, 1.0);
}
`;

const FLOOR_VERT = `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FLOOR_FRAG = `
uniform float uTime;
uniform float uDawn;
uniform float uGallery;
uniform float uNet;
uniform vec2 uSunDir;
varying vec3 vWorld;

void main() {
  vec3 base = mix(vec3(0.0048, 0.0072, 0.0155), vec3(0.0034, 0.0052, 0.0125), uGallery);
  vec2 gp = vWorld.xz;
  float dist = length(vWorld - cameraPosition);
  float fade = exp(-max(dist - 16.0, 0.0) * 0.0135);

  // fine perspective data lattice on the ground
  vec2 cell = abs(fract(gp / 7.0 + 0.5) - 0.5) * 7.0;
  float _cx = cell.x / 0.052;
  float _cz = cell.y / 0.052;
  float lx = exp(-_cx * _cx);
  float lz = exp(-_cz * _cz);
  float lattice = (lx + lz) * fade * (1.0 - 0.55 * uGallery);

  // dawn glare: long warm reflection column toward the sun azimuth
  vec2 toF = normalize(gp - cameraPosition.xz + vec2(1e-5));
  float toward = max(1e-4, dot(toF, uSunDir));
  float far = smoothstep(26.0, 150.0, dist);
  float streak = pow(toward, 34.0) * (0.05 + 0.95 * far) + pow(toward, 7.0) * far * 0.12;
  float dawnOn = uDawn * (1.0 - uGallery);
  vec3 col = base;
  col += vec3(0.26, 0.52, 0.92) * lattice * 0.050;
  col += vec3(0.85, 0.62, 0.34) * lattice * 0.022 * (0.4 + 0.6 * uNet);
  col += vec3(0.95, 0.54, 0.24) * streak * 0.16 * dawnOn;
  // gallery: faint champagne sheen so the floor reads as a polished dark stage
  float sheen = exp(-length(gp * vec2(0.010, 0.020) - vec2(0.02, -0.35)) * 1.4) * 0.55 + 0.45;
  col += vec3(0.034, 0.040, 0.058) * sheen * uGallery * (0.6 + 0.4 * exp(-dist * 0.012));
  // distance fog into the horizon colour
  float fog = 1.0 - exp(-max(dist - 40.0, 0.0) * 0.0046);
  vec3 horizonCol = mix(vec3(0.012, 0.020, 0.048), vec3(0.016, 0.030, 0.070), dawnOn);
  col = mix(col, horizonCol, clamp(fog, 0.0, 0.92));
  gl_FragColor = vec4(col, 1.0);
}
`;

// Synaptic web line: hairline filaments with two travelling pulses.
const WEB_LINE_VERT = `
uniform float uAwake;
attribute float aProg;
attribute float aSeed;
varying float vProg;
varying float vSeed;
varying float vAwake;
void main() {
  vProg = aProg;
  vSeed = aSeed;
  float h = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vAwake = mix(1.0, smoothstep(h * 0.80, h * 0.80 + 0.20, uAwake), step(0.0001, uAwake));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WEB_LINE_FRAG = `
uniform float uTime;
uniform float uOpacity;
varying float vProg;
varying float vSeed;
varying float vAwake;
void main() {
  float baseA = 0.10 + 0.05 * sin(vSeed * 80.0);
  float head1 = fract(uTime * 0.20 + vSeed * 7.31);
  float d1 = head1 - vProg;
  if (d1 < 0.0) d1 += 1.0;
  float p1 = exp(-d1 * 8.5) * 0.95;
  float head2 = fract(-uTime * 0.125 + vSeed * 3.17);
  float d2 = head2 - vProg;
  if (d2 < 0.0) d2 += 1.0;
  float p2 = exp(-d2 * 13.0) * 0.52;
  float pulse = p1 + p2;
  vec3 baseCol = mix(vec3(0.14, 0.38, 0.86), vec3(0.80, 0.54, 0.27), vSeed);
  vec3 hotCol = mix(vec3(0.38, 0.86, 1.24), vec3(1.28, 0.94, 0.50), step(0.68, fract(vSeed * 5.3)));
  vec3 col = baseCol * baseA + hotCol * pulse * 0.95;
  float a = (baseA * 0.34 + pulse * 0.58) * vAwake * uOpacity;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`;

// Data particles streaming along the neural fibers (analytic, pure function of uTime).
const WEB_FLOW_VERT = `
uniform float uTime;
uniform float uAwake;
uniform float uPixelRatio;
attribute vec3 aStart;
attribute vec3 aEnd;
attribute float aPhase;
attribute float aSeed;
varying float vAlpha;
varying float vHue;
void main() {
  float sp = 0.07 + 0.16 * aSeed;
  float u = fract(aPhase + uTime * sp);
  vec3 p = mix(aStart, aEnd, u);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float vis = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.88, 1.0, u));
  gl_PointSize = (1.3 + 2.1 * aSeed) * uPixelRatio * clamp(42.0 / max(-mv.z, 1.0), 0.45, 2.3);
  vAlpha = vis * (0.55 + 0.45 * sin(uTime * 2.6 + aPhase * 40.0));
  vHue = aSeed;
}
`;

const WEB_FLOW_FRAG = `
uniform float uOpacity;
varying float vAlpha;
varying float vHue;
void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (d > 1.0) discard;
  float glow = pow(max(1.0 - d, 1e-4), 2.2);
  vec3 col = mix(vec3(0.50, 1.00, 1.40), vec3(1.55, 1.12, 0.55), smoothstep(0.55, 0.95, vHue));
  gl_FragColor = vec4(col * (0.9 + glow), glow * vAlpha * uOpacity);
}
`;

const WEB_NODE_VERT = `
uniform float uTime;
uniform float uAwake;
uniform float uPixelRatio;
attribute float aSeed;
varying float vAlpha;
varying float vHue;
void main() {
  float awake = smoothstep(aSeed * 0.80, aSeed * 0.80 + 0.20, uAwake);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float twinkle = 0.62 + 0.38 * sin(uTime * 2.1 + aSeed * 40.0);
  float beat = pow(max(0.5 + 0.5 * sin(uTime * 1.15 + aSeed * 63.0), 1e-4), 6.0);
  gl_PointSize = (2.6 + 4.2 * aSeed + 3.4 * beat) * uPixelRatio * clamp(38.0 / max(-mv.z, 1.0), 0.42, 2.4);
  vAlpha = awake * (0.55 * twinkle + 0.75 * beat);
  vHue = fract(aSeed * 13.7);
}
`;

const WEB_NODE_FRAG = `
uniform float uOpacity;
varying float vAlpha;
varying float vHue;
void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (d > 1.0) discard;
  float glow = pow(max(1.0 - d, 1e-4), 2.4);
  vec3 col = mix(vec3(0.42, 0.95, 1.35), vec3(1.45, 1.06, 0.52), smoothstep(0.40, 0.82, vHue));
  gl_FragColor = vec4(col * (0.8 + glow), glow * vAlpha * uOpacity);
}
`;

const DUST_VERT = `
uniform float uTime;
uniform float uPixelRatio;
attribute float aSeed;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.19 + aSeed * 17.0) * 1.3;
  p.y += cos(uTime * 0.15 + aSeed * 23.0) * 1.0 + mod(uTime * 0.05 * (0.4 + aSeed), 4.0);
  p.z += sin(uTime * 0.12 + aSeed * 31.0) * 0.9;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (1.5 + aSeed * 2.4) * uPixelRatio * clamp(30.0 / max(-mv.z, 1.0), 0.5, 2.0);
  vAlpha = 0.25 + 0.45 * sin(uTime * 0.55 + aSeed * 50.0);
}
`;

const DUST_FRAG = `
uniform float uOpacity;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (d > 1.0) discard;
  float glow = pow(max(1.0 - d, 1e-4), 2.0);
  gl_FragColor = vec4(1.22, 0.94, 0.55, glow * vAlpha * uOpacity);
}
`;

// Stardust burst (origins centred at the pelican dissolve point, set via mesh position).
const BURST_VERT = `
uniform float uProgress;
uniform float uPixelRatio;
attribute vec4 aDir;
attribute vec3 aOrigin;
varying float vAlpha;
varying float vMix;
void main() {
  float ease = 1.0 - pow(max(1.0 - uProgress, 1e-4), 3.0);
  vec3 p = aOrigin + aDir.xyz * aDir.w * ease;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (2.6 + aDir.w * 0.22) * uPixelRatio * clamp(38.0 / max(-mv.z, 1.0), 0.3, 2.6) * (1.0 - uProgress * 0.55);
  vAlpha = smoothstep(0.0, 0.07, uProgress) * (1.0 - smoothstep(0.28, 1.0, uProgress));
  vMix = fract(aDir.w * 0.37);
}
`;

const BURST_FRAG = `
varying float vAlpha;
varying float vMix;
void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (d > 1.0) discard;
  float glow = pow(max(1.0 - d, 1e-4), 2.2);
  vec3 col = mix(vec3(0.45, 0.95, 1.40), vec3(1.65, 1.18, 0.52), vMix);
  gl_FragColor = vec4(col, glow * vAlpha);
}
`;

const HALO_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HALO_FRAG = `
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float _hr = (r - 0.68) / 0.09;
  float ring = exp(-_hr * _hr) * 0.5;
  float inner = exp(-r * r * 4.5) * 0.24;
  vec3 gold = vec3(1.15, 0.84, 0.42);
  gl_FragColor = vec4(gold, (ring + inner) * uOpacity);
}
`;

const BACKLIGHT_FRAG = `
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float _gr = (r - 0.62) / 0.008;
  float _cr = (r - 0.655) / 0.0045;
  float _og = (r - 0.62) / 0.07;
  float _dc = r / 0.30;
  float goldRing = exp(-_gr * _gr) * 0.85;
  float cyanRing = exp(-_cr * _cr) * 0.5;
  float outerGlow = exp(-_og * _og) * 0.11;
  float disc = exp(-_dc * _dc) * 0.10;
  float pulse = 0.88 + 0.12 * sin(uTime * 1.4);
  vec3 col = vec3(1.1, 0.78, 0.34) * (goldRing + outerGlow + disc) + vec3(0.25, 0.85, 1.15) * cyanRing;
  gl_FragColor = vec4(col * pulse, clamp((goldRing + cyanRing + outerGlow + disc) * uOpacity, 0.0, 1.0));
}
`;

const RIBBON_VERT = `
uniform float uTime;
uniform float uPhase;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  float u = uv.x; // 0 at attachment (rear), 1 at tail tip
  float amp = u * 0.26;
  p.y += sin(u * 7.5 - uTime * 3.4 + uPhase) * amp + u * u * 0.32;
  p.z += cos(u * 6.0 - uTime * 2.6 + uPhase * 1.7) * amp * 1.2 - u * 0.55;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const RIBBON_FRAG = `
uniform float uTime;
uniform float uPhase;
uniform float uOpacity;
uniform vec3 uColA;
uniform vec3 uColB;
varying vec2 vUv;
void main() {
  float u = vUv.x;
  float d = abs(vUv.y - 0.5) * 2.0;
  float core = exp(-d * d * 34.0);
  float halo = exp(-d * d * 6.0) * 0.28;
  float flow = 0.68 + 0.32 * sin(u * 20.0 - uTime * 6.5 + uPhase);
  float taper = smoothstep(0.0, 0.05, u) * pow(max(1.0 - u, 1e-4), 1.75);
  vec3 col = mix(uColA, uColB, smoothstep(0.1, 0.95, u));
  float a = (core + halo) * flow * taper * uOpacity;
  gl_FragColor = vec4(col * (1.1 + core * 0.55), clamp(a, 0.0, 1.0));
}
`;

// Soft warm horizon bloom behind the ridge line.
const HORIZON_GLOW_FRAG = `
uniform float uOpacity;
uniform float uTime;
uniform float uSunU;
varying vec2 vUv;
void main() {
  float x = vUv.x;
  float y = vUv.y;
  float _gy = (y - 0.44) / 0.22;
  float _gx = (x - uSunU) / 0.24;
  float _cx = (x - uSunU) / 0.075;
  float _cy = (y - 0.42) / 0.11;
  float gy = exp(-_gy * _gy);
  float gx = exp(-_gx * _gx);
  float core = exp(-_cx * _cx) * exp(-_cy * _cy);
  float shimmer = 0.88 + 0.12 * sin(x * 46.0 + uTime * 0.55);
  vec3 warm = vec3(0.92, 0.52, 0.22) * gx * gy * 0.30 + vec3(1.12, 0.74, 0.34) * core * 0.34;
  float ex = smoothstep(0.0, 0.12, x) * (1.0 - smoothstep(0.88, 1.0, x));
  float ey = smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.88, 1.0, y));
  gl_FragColor = vec4(warm * shimmer, uOpacity * ex * ey);
}
`;

const CLOUD_FRAG = `
uniform float uOpacity;
uniform float uTime;
uniform float uSunU;
uniform float uSeed;
uniform float uWarm;
uniform float uScaleX;
uniform float uScaleY;
varying vec2 vUv;

float cHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.7);
  return fract(p.x * p.y);
}
float cNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = cHash(i);
  float b = cHash(i + vec2(1.0, 0.0));
  float c = cHash(i + vec2(0.0, 1.0));
  float d = cHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float cFbm(vec2 p) {
  float v = 0.0;
  float amp = 0.56;
  for (int i = 0; i < 3; i++) {
    v += amp * cNoise(p);
    p = p * 2.07 + vec2(13.1, 7.7);
    amp *= 0.46;
  }
  return v;
}

void main() {
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * uScaleX + uTime * 0.005 + uSeed * 7.3, uv.y * uScaleY + uSeed * 3.1);
  float n = cFbm(p + vec2(cNoise(p * 0.6 + 4.0) * 0.9, 0.0));
  float dens = smoothstep(0.40, 0.62, n);
  float band = smoothstep(0.03, 0.24, uv.y) * (1.0 - smoothstep(0.50, 0.98, uv.y));
  float xedge = smoothstep(0.0, 0.16, uv.x) * (1.0 - smoothstep(0.84, 1.0, uv.x));
  float a = dens * band * xedge * uOpacity;
  float _ss = (uv.x - uSunU) / 0.23;
  float _un = (uv.y - 0.27) / 0.16;
  float sunSide = exp(-_ss * _ss);
  float under = exp(-_un * _un);
  float rimm = smoothstep(0.40, 0.50, n) * (1.0 - smoothstep(0.50, 0.66, n));
  vec3 body = mix(vec3(0.010, 0.018, 0.046), vec3(0.040, 0.056, 0.112), n);
  vec3 warm = vec3(1.05, 0.62, 0.30) * (rimm * 0.92 + under * dens * 0.30) * sunSide * uWarm;
  vec3 rose = vec3(0.66, 0.30, 0.30) * rimm * sunSide * 0.22 * uWarm;
  gl_FragColor = vec4(body + warm + rose, clamp(a, 0.0, 0.90));
}
`;

// Distant mountain ridge silhouette with thin rim light + haze.
const RIDGE_FRAG = `
uniform float uBase;
uniform float uAmp;
uniform float uFreq;
uniform float uPhase;
uniform float uNotch;
uniform float uNotchX;
uniform float uNotchW;
uniform vec3 uCol;
uniform vec3 uRim;
uniform float uWarm;
uniform float uSunX;
uniform float uOpacity;
varying vec3 vWorld;

void main() {
  float x = vWorld.x;
  float n = sin(x * uFreq + uPhase) * 0.50
          + sin(x * uFreq * 2.17 + uPhase * 1.7) * 0.30
          + sin(x * uFreq * 4.6 + uPhase * 2.9) * 0.18
          + sin(x * uFreq * 9.3 + uPhase * 0.6) * 0.09;
  float _nx = (x - uNotchX) / uNotchW;
  float ridge = uBase + uAmp * n - uNotch * exp(-_nx * _nx);
  float y = vWorld.y;
  float inside = smoothstep(ridge + 0.16, ridge - 0.20, y);
  if (inside <= 0.002) discard;
  float under = max(ridge - y, 0.0);
  float rim = exp(-under / 0.95) * 0.85 + exp(-under / 3.6) * 0.18;
  float _sx = (x - uSunX) / 40.0;
  float sunSide = exp(-_sx * _sx);
  float high = smoothstep(uBase - uAmp * 1.5, uBase + uAmp * 0.3, y);
  vec3 col = uCol + uRim * rim * (0.22 + 0.78 * sunSide) * uWarm + vec3(0.0048, 0.0075, 0.0160) * (1.0 - high);
  gl_FragColor = vec4(col, inside * uOpacity);
}
`;

const RIDGE_VERT = `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// ---------------------------------------------------------------------------
// Math helpers: Hermite camera / pelican cue tracks, 2D anchor geometry
// ---------------------------------------------------------------------------
function sampleTrack(keys, t) {
  if (t <= keys[0].t) return keys[0];
  const last = keys[keys.length - 1];
  if (t >= last.t) return last;
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[Math.max(0, i - 1)];
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const k3 = keys[Math.min(keys.length - 1, i + 2)];
  const dt = k2.t - k1.t;
  const u = clamp((t - k1.t) / dt, 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  const out = { t };
  const fields = Object.keys(k1).filter((key) => key !== 't');
  for (const f of fields) {
    const p0 = k0[f];
    const p1 = k1[f];
    const p2 = k2[f];
    const p3 = k3[f];
    if (typeof p1 === 'number' && typeof p2 === 'number') {
      const m1 = ((p2 - p0) / Math.max(k2.t - k0.t, 1e-4)) * dt;
      const m2 = ((p3 - p1) / Math.max(k3.t - k1.t, 1e-4)) * dt;
      out[f] = h00 * p1 + h10 * m1 + h01 * p2 + h11 * m2;
    } else if (Array.isArray(p1)) {
      out[f] = p1.map((v, idx) => {
        const a0 = k0[f][idx];
        const a2 = p2[idx];
        const a3 = k3[f][idx];
        const m1 = ((a2 - a0) / Math.max(k2.t - k0.t, 1e-4)) * dt;
        const m2 = ((a3 - v) / Math.max(k3.t - k1.t, 1e-4)) * dt;
        return h00 * v + h10 * m1 + h01 * a2 + h11 * m2;
      });
    }
  }
  return out;
}

function setText(el, str) {
  if (el && el.textContent !== str) el.textContent = str;
}

function camKey(t, pos, yawDeg, pitchDeg, fov, roll, lookDist = 30) {
  const y = yawDeg * DS_DEG;
  const p = pitchDeg * DS_DEG;
  const fx = Math.sin(y) * Math.cos(p);
  const fy = Math.sin(p);
  const fz = -Math.cos(y) * Math.cos(p);
  return {
    t,
    p: pos,
    target: [pos[0] + fx * lookDist, pos[1] + fy * lookDist, pos[2] + fz * lookDist],
    fov,
    roll: roll * DS_DEG,
  };
}

// MC4 anchor geometry (logical px at 1920x1080) — star rays ±430 (thin at 50%), ruby core r=14,
// nested tesseract squares 280 / 140 (outer rotated 45deg, corners joined), horizon y≈648.
const ANCHOR = {
  x: 960,
  y: 540,
  ray: 430,
  waist: 3.4,
  diag: 132,
  ruby: 14,
  outer: 280,
  inner: 140,
};

const TESS_CENTER = [0, 9.17, 4.17];
const TESS_A_OUT = 4.136;
const TESS_A_IN = 2.068;

const CUBE_VERTS = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
const CUBE_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];
const QUAD_ORDER = [0, 1, 2, 0, 2, 3];

const OCTA_VERTS = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
const OCTA_EDGES = [
  [0, 2], [2, 1], [1, 3], [3, 0],
  [4, 0], [4, 2], [4, 1], [4, 3],
  [5, 0], [5, 2], [5, 1], [5, 3],
];

// Procedural cross-flare corona texture for the tesseract gateway center.
function createCrossFlareTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rad = g.createRadialGradient(cx, cy, 0, cx, cy, cx);
  rad.addColorStop(0.0, 'rgba(255,252,240,0.95)');
  rad.addColorStop(0.14, 'rgba(255,228,162,0.52)');
  rad.addColorStop(0.42, 'rgba(116,226,255,0.16)');
  rad.addColorStop(1.0, 'rgba(80,180,255,0.0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, size, size);

  const drawSpindle = (angle, len, width, color) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(angle);
    const grad = g.createLinearGradient(-len, 0, len, 0);
    grad.addColorStop(0.0, 'rgba(255,232,178,0)');
    grad.addColorStop(0.32, color);
    grad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.68, color);
    grad.addColorStop(1.0, 'rgba(255,232,178,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-len, 0);
    g.quadraticCurveTo(0, -width, len, 0);
    g.quadraticCurveTo(0, width, -len, 0);
    g.closePath();
    g.fill();
    g.restore();
  };
  drawSpindle(0, cx * 0.96, 4.5, 'rgba(255,216,132,0.55)');
  drawSpindle(Math.PI * 0.5, cx * 0.96, 4.5, 'rgba(255,216,132,0.55)');
  drawSpindle(Math.PI * 0.25, cx * 0.62, 2.5, 'rgba(128,236,255,0.42)');
  drawSpindle(-Math.PI * 0.25, cx * 0.62, 2.5, 'rgba(128,236,255,0.42)');
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// Uniform perimeter coordinate along a rounded rectangle (0 <= u < 1).
function pointOnRoundedRect(x, y, w, h, r, u) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  const topLen = Math.max(0, w - 2 * rr);
  const sideLen = Math.max(0, h - 2 * rr);
  const arcLen = Math.PI * 0.5 * rr;
  const total = 2 * (topLen + sideLen) + 4 * arcLen;
  let s = (((u % 1) + 1) % 1) * total;

  if (s < topLen) return { x: x + rr + s, y, nx: 0, ny: -1 };
  s -= topLen;
  if (s < arcLen) {
    const a = -Math.PI * 0.5 + s / rr;
    return { x: x + w - rr + Math.cos(a) * rr, y: y + rr + Math.sin(a) * rr, nx: Math.cos(a), ny: Math.sin(a) };
  }
  s -= arcLen;
  if (s < sideLen) return { x: x + w, y: y + rr + s, nx: 1, ny: 0 };
  s -= sideLen;
  if (s < arcLen) {
    const a = s / rr;
    return { x: x + w - rr + Math.cos(a) * rr, y: y + h - rr + Math.sin(a) * rr, nx: Math.cos(a), ny: Math.sin(a) };
  }
  s -= arcLen;
  if (s < topLen) return { x: x + w - rr - s, y: y + h, nx: 0, ny: 1 };
  s -= topLen;
  if (s < arcLen) {
    const a = Math.PI * 0.5 + s / rr;
    return { x: x + rr + Math.cos(a) * rr, y: y + h - rr + Math.sin(a) * rr, nx: Math.cos(a), ny: Math.sin(a) };
  }
  s -= arcLen;
  if (s < sideLen) return { x, y: y + h - rr - s, nx: -1, ny: 0 };
  s -= sideLen;
  const a = Math.PI + s / Math.max(rr, 1e-4);
  return { x: x + rr + Math.cos(a) * rr, y: y + rr + Math.sin(a) * rr, nx: Math.cos(a), ny: Math.sin(a) };
}

// Anchor tesseract rotation: held at exactly 45deg through t<=0.85 (MC4 fade window), then spins on.
function anchorTheta(t, deg = true) {
  const v = 45 + 52 * smootherstep(0.85, 1.95, t);
  return deg ? v * DS_DEG : v;
}

// 15.47s Camera track (global 79.38–94.85s):
// 0.00–4.46s 4D hypercube light-net push -> 5.62s dawn monument + 3D cost -> 9.87–15.47s dual posters locked.
const CAM_KEYS = [
  // MC4 entry anchor (horizon y≈648 at fov 56 / pitch 6.07deg)
  camKey(0.0, [0.0, 6.0, 34.0], 0.0, 6.07, 56, 0.0),
  camKey(0.45, [0.0, 6.0, 33.95], 0.0, 6.07, 56, 0.0),
  camKey(0.85, [0.0, 6.0, 33.6], 0.05, 6.07, 56, 0.1),
  // dense push through the 4D hypercube light net (0.85–4.46s)
  camKey(1.55, [0.18, 6.18, 28.4], 1.1, 5.85, 59, 3.2),
  camKey(2.35, [0.54, 6.55, 20.2], 2.5, 5.45, 64, 7.2),
  camKey(3.15, [0.76, 7.25, 11.4], 2.6, 5.05, 69, 8.2),
  camKey(3.85, [0.28, 7.75, 4.0], 0.2, 4.70, 70, 3.6),
  camKey(4.46, [-0.55, 7.10, -2.4], -1.8, 4.50, 61, 0.4),
  // dawn monument bloom at 5.62s (global 85.00s) + 3D cost sculpture clear hero framing through 8.8s (incl. local 7.62s!)
  camKey(5.15, [-4.8, 3.45, -11.8], 10.6, 7.0, 53, -1.0),
  camKey(5.62, [-2.2, 3.85, -9.8], 3.8, 5.0, 51, 0.0),
  camKey(6.65, [-0.2, 4.65, -6.2], -2.0, 2.5, 50, 0.3),
  camKey(7.62, [0.65, 5.15, -3.4], -3.2, 1.5, 50, 0.0),
  camKey(8.45, [1.20, 5.75, -1.0], -3.4, 0.8, 50, 0.0),
  // sweeping pull-back into midnight gallery as dual posters unfold at 9.87s
  camKey(9.15, [1.95, 8.40, 4.8], -2.1, -0.8, 51, 0.0),
  camKey(9.87, [2.15, 7.35, 22.8], 0.08, -1.92, 49, 0.0),
  camKey(10.65, [2.05, 7.05, 25.7], 0.0, -1.9, 48, 0.0),
  camKey(12.8, [2.16, 7.08, 25.6], 0.05, -1.88, 48, 0.0),
  camKey(15.47, [2.28, 7.14, 25.4], 0.10, -1.85, 48, 0.0),
];

// Pelican cues in CAMERA space (right third, alongside dawn monument & 3D cost sculpture)
const PELICAN_CUES = [
  { t: 4.95, xc: 13.8, yc: -0.60, zc: 19.6, yaw: -0.62, w: 280, spread: 0.44, flap: 0.34 },
  { t: 5.62, xc: 9.8, yc: -0.56, zc: 18.8, yaw: -0.48, w: 306, spread: 0.40, flap: 0.28 },
  { t: 6.60, xc: 7.9, yc: -0.50, zc: 18.0, yaw: -0.38, w: 328, spread: 0.36, flap: 0.22 },
  { t: 7.62, xc: 7.4, yc: -0.44, zc: 17.6, yaw: -0.32, w: 340, spread: 0.35, flap: 0.18 },
  { t: 8.40, xc: 7.5, yc: -0.26, zc: 18.8, yaw: -0.36, w: 318, spread: 0.48, flap: 0.28 },
  { t: 9.15, xc: 7.2, yc: 0.18, zc: 23.6, yaw: -0.50, w: 250, spread: 0.62, flap: 0.38 },
  { t: 9.85, xc: 6.4, yc: 0.36, zc: 30.0, yaw: -0.62, w: 172, spread: 0.68, flap: 0.36 },
];

// Two-crosshair ray polygon: spindle that narrows to a hairline at 50% reach.
function rayPolygon(axis, reach, waist, halfThin = 0.14) {
  const r50 = reach * 0.5;
  const w50 = waist * halfThin;
  if (axis === 'h') {
    return `${-reach},0 ${-r50},${-w50} 0,${-waist} ${r50},${-w50} ${reach},0 ${r50},${w50} 0,${waist} ${-r50},${w50}`;
  }
  return `0,${-reach} ${w50},${-r50} ${waist},0 ${w50},${r50} 0,${reach} ${-w50},${r50} ${-waist},0 ${-w50},${-r50}`;
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
export default class AgiFinaleScene {
  static id = 'agi';
  static duration = 15.47;
  static puzzleStart = null;
  static solveAt = null;

  constructor(ctx) {
    this.ctx = ctx;
    this.lang = ctx.lang || 'zh';
    this.selectedPoster = 'receipt';
    this._prevT = null;
    this._finaleDrawn = false;
    this._lastPosterLang = null;
    this._lastPosterCurrency = null;
    this._lightboxOpen = false;
    this._lightboxKind = 'receipt';
    this._disposables = [];
    this._portrait = false;

    this.root = document.createElement('div');
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5;';
  }

  async init() {
    const { ctx } = this;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03060f);
    this.camera = new THREE.PerspectiveCamera(56, (ctx.width || 1920) / (ctx.height || 1080), 0.05, 900);
    this.camera.position.set(0, 6, 34);

    this._camFwd = new THREE.Vector3(0, 0, -1);
    this._vRight = new THREE.Vector3();
    this._vUp = new THREE.Vector3();
    this._vFwd = new THREE.Vector3();
    this._vTmpA = new THREE.Vector3();
    this._vTmpB = new THREE.Vector3();
    this._vTmpC = new THREE.Vector3();

    this.scene.add(new THREE.HemisphereLight(0xc4dcff, 0x1a2244, 1.0));
    const keyLight = new THREE.DirectionalLight(0xffd9a0, 2.5);
    keyLight.position.set(-16, 20, -18);
    this.scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x63e0ff, 1.9);
    rimLight.position.set(16, 10, 14);
    this.scene.add(rimLight);
    if (ctx.assets && ctx.assets.envMap) this.scene.environment = ctx.assets.envMap;

    this.fx = makeComposer(ctx.renderer, this.scene, this.camera, {
      width: ctx.width || 1920,
      height: ctx.height || 1080,
      bloomStrength: 0.24,
      bloomRadius: 0.40,
      bloomThreshold: 1.0,
      exposure: 0.82,
    });

    this._buildEnvironment();
    this._buildDawn();
    this._buildArmillary();
    this._buildGroundNet();
    this._buildTesseract();
    this._buildConsciousnessWeb();
    this._buildHeroMonument();
    this._buildPelicanAndBurst();
    this._buildGalleryBackdrop();
    this._buildDOM();
    this._buildAnchorFX();

    if (!this.root.parentNode && ctx.overlay) ctx.overlay.appendChild(this.root);
    this._applyTexts();
    this._drawVisiblePosters(true);
    this.selectPoster('receipt');
  }

  _own(obj) {
    this._disposables.push(obj);
    return obj;
  }

  // -------------------------------------------------------------------------
  // Sky dome, starfield, infinite-feel obsidian floor
  // -------------------------------------------------------------------------
  _buildEnvironment() {
    this.skyMat = this._own(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDawn: { value: 0 },
        uGallery: { value: 0 },
        uSunAz: { value: -0.33 },
        uSunElev: { value: -0.09 },
        uSunR: { value: 0.056 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    }));
    const skyGeo = this._own(new THREE.SphereGeometry(300, 48, 32));
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyDome.renderOrder = -10;
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    this.starfield = createStarfield({
      count: 4600,
      radius: 190,
      innerRadius: 28,
      seed: 42,
      colorA: 0x86d6ff,
      colorB: 0xffcb88,
      size: 0.40,
    });
    if (this.starfield.material?.uniforms?.uScale) this.starfield.material.uniforms.uScale.value = 320;
    this.scene.add(this.starfield);

    this.glowTex = this._own(createGlowTexture(128));

    this.floorMat = this._own(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDawn: { value: 0 },
        uGallery: { value: 0 },
        uNet: { value: 0 },
        uSunDir: { value: new THREE.Vector2(-0.324, -0.946) },
      },
      vertexShader: FLOOR_VERT,
      fragmentShader: FLOOR_FRAG,
      fog: false,
    }));
    const floorGeo = this._own(new THREE.PlaneGeometry(3400, 3400, 1, 1));
    this.floor = new THREE.Mesh(floorGeo, this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(0, -16, -700);
    this.floor.renderOrder = -5;
    this.scene.add(this.floor);
  }

  // -------------------------------------------------------------------------
  // Golden dawn: horizon bloom, layered cloud banks, distant ridge silhouettes
  // -------------------------------------------------------------------------
  _buildDawn() {
    this.dawnGroup = new THREE.Group();
    this.scene.add(this.dawnGroup);

    this.horizonGlowMat = this._own(new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 }, uSunU: { value: 0.393 } },
      vertexShader: HALO_VERT,
      fragmentShader: HORIZON_GLOW_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    const glowPlane = new THREE.Mesh(this._own(new THREE.PlaneGeometry(320, 36)), this.horizonGlowMat);
    glowPlane.position.set(-22, 3.4, -146);
    glowPlane.renderOrder = 2;
    this.dawnGroup.add(glowPlane);

    const mkCloud = (x, y, z, w, h, seed, sx, sy, sunU, baseOp, order) => {
      const mat = this._own(new THREE.ShaderMaterial({
        uniforms: {
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uSunU: { value: sunU },
          uSeed: { value: seed },
          uWarm: { value: 0 },
          uScaleX: { value: sx },
          uScaleY: { value: sy },
        },
        vertexShader: HALO_VERT,
        fragmentShader: CLOUD_FRAG,
        transparent: true,
        depthWrite: false,
        fog: false,
      }));
      const mesh = new THREE.Mesh(this._own(new THREE.PlaneGeometry(w, h)), mat);
      mesh.position.set(x, y, z);
      mesh.renderOrder = order;
      this.dawnGroup.add(mesh);
      return { mat, baseOp };
    };
    this.cloudLayers = [
      // high far cirrus deck catching the first rose-gold light
      mkCloud(0, 30, -152, 460, 70, 0.13, 7.5, 2.4, 0.38, 0.54, 3),
      // low warm bank just above the ridge line
      mkCloud(-6, 15, -118, 320, 40, 0.47, 6.0, 2.6, 0.395, 0.64, 5),
      // thin foreground haze
      mkCloud(-2, 5.2, -97, 240, 15, 0.71, 5.0, 2.0, 0.37, 0.32, 8),
    ];

    const mkRidge = (z, yBot, yTop, w, base, amp, freq, phase, notchX, notchW, col, rim, sunX, order) => {
      const mat = this._own(new THREE.ShaderMaterial({
        uniforms: {
          uBase: { value: base },
          uAmp: { value: amp },
          uFreq: { value: freq },
          uPhase: { value: phase },
          uNotch: { value: 6.2 },
          uNotchX: { value: notchX },
          uNotchW: { value: notchW },
          uCol: { value: new THREE.Vector3(col[0], col[1], col[2]) },
          uRim: { value: new THREE.Vector3(rim[0], rim[1], rim[2]) },
          uWarm: { value: 0 },
          uSunX: { value: sunX },
          uOpacity: { value: 0 },
        },
        vertexShader: RIDGE_VERT,
        fragmentShader: RIDGE_FRAG,
        transparent: true,
        depthWrite: false,
        fog: false,
      }));
      const mesh = new THREE.Mesh(this._own(new THREE.PlaneGeometry(w, yTop - yBot)), mat);
      mesh.position.set(0, (yTop + yBot) * 0.5, z);
      mesh.renderOrder = order;
      this.dawnGroup.add(mesh);
      return mat;
    };
    this.ridgeLayers = [
      mkRidge(-162, -16, 52, 780, 20.5, 8.6, 0.020, 1.3, -60, 30, [0.0125, 0.0230, 0.0520], [0.46, 0.27, 0.13], -59, 4),
      mkRidge(-130, -16, 44, 560, 15.0, 6.6, 0.028, 4.1, -48, 24, [0.0062, 0.0120, 0.0280], [0.66, 0.39, 0.18], -46, 6),
      mkRidge(-105, -16, 36, 420, 9.5, 4.8, 0.040, 0.7, -38, 18, [0.0030, 0.0060, 0.0145], [0.86, 0.52, 0.25], -36, 9),
    ];
  }

  // -------------------------------------------------------------------------
  // Celestial astrolabe armillary rising behind the dawn (star-chart ticks)
  // -------------------------------------------------------------------------
  _buildArmillary() {
    const pos = [];
    const col = [];
    const goldB = [0.95, 0.70, 0.34];
    const goldD = [0.46, 0.33, 0.16];
    const cyanD = [0.22, 0.50, 0.68];
    const seg = (a, b, c) => {
      pos.push(a[0], a[1], 0, b[0], b[1], 0);
      col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
    };
    const arc = (r, a0, a1, n, c) => {
      let prev = [Math.cos(a0) * r, Math.sin(a0) * r];
      for (let i = 1; i <= n; i++) {
        const a = a0 + ((a1 - a0) * i) / n;
        const p = [Math.cos(a) * r, Math.sin(a) * r];
        seg(prev, p, c);
        prev = p;
      }
    };
    const R = 42;
    // rings
    arc(R, -0.12, Math.PI + 0.12, 110, goldB);
    for (let i = 0; i < 96; i += 2) {
      arc(R - 2.2, (i / 96) * Math.PI * 2, ((i + 1.15) / 96) * Math.PI * 2, 2, cyanD);
    }
    arc(R - 8.2, -0.06, Math.PI + 0.06, 96, goldD);
    arc(R + 7.5, -0.05, Math.PI + 0.05, 96, [0.30, 0.42, 0.66]);
    // ticks every 5deg (minor) and 30deg (major)
    for (let d = 0; d <= 180; d += 5) {
      const a = d * DS_DEG;
      const major = d % 30 === 0;
      const r0 = R + 0.6;
      const r1 = R + (major ? 5.2 : 2.6);
      seg([Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1], major ? goldB : goldD);
      if (major) {
        seg([Math.cos(a) * (R - 8.2), Math.sin(a) * (R - 8.2)], [Math.cos(a) * (R - 4.6), Math.sin(a) * (R - 4.6)], cyanD);
        seg([Math.cos(a) * (R - 1.4), Math.sin(a) * (R - 1.4)], [Math.cos(a) * (R + 0.6), Math.sin(a) * (R + 0.6)], goldB);
      }
    }
    // inner dashed ecliptic chord + 12 month pearls
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI + 0.08;
      arc(R - 14.5, a, a + Math.PI / 12 * 0.55, 4, goldD);
      const px = Math.cos(a + 0.14) * R;
      const py = Math.sin(a + 0.14) * R;
      const d = 0.75;
      seg([px - d, py], [px + d, py], goldB);
      seg([px, py - d], [px, py + d], goldB);
    }
    const geo = this._own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    this.armillaryMat = this._own(new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
    }));
    this.armillary = new THREE.LineSegments(geo, this.armillaryMat);
    this.armillary.frustumCulled = false;
    this.armillary.position.set(0, 10.5, -92);
    this.armillary.rotation.x = -0.10;
    this.armillary.renderOrder = 10;
    this.scene.add(this.armillary);
  }

  // -------------------------------------------------------------------------
  // Ground light network woven into the annual star map (real monthly data)
  // -------------------------------------------------------------------------
  _buildGroundNet() {
    // Ground light network woven into the annual star map (real monthly data).
    // Built from smooth bezier threads + glowing node motes; restrained opacity, no stiff random polylines.
    const pos = [];
    const col = [];
    const nodes = [];
    const pushSeg = (a, b, c) => {
      pos.push(a[0], a[1], 0, b[0], b[1], 0);
      col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
    };
    const goldB = [0.96, 0.70, 0.34];
    const goldD = [0.44, 0.32, 0.15];
    const cyanB = [0.30, 0.72, 0.95];
    const cyanD = [0.13, 0.32, 0.46];
    const arc = (r, a0, a1, n, c) => {
      let prev = [Math.cos(a0) * r, Math.sin(a0) * r];
      for (let i = 1; i <= n; i++) {
        const a = a0 + ((a1 - a0) * i) / n;
        const p = [Math.cos(a) * r, Math.sin(a) * r];
        pushSeg(prev, p, c);
        prev = p;
      }
    };
    // quadratic bezier thread (bulged toward `ctrl`), used for every curved link
    const curve = (a, b, ctrl, c, n = 7) => {
      let prev = a;
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const it = 1 - t;
        const p = [it * it * a[0] + 2 * it * t * ctrl[0] + t * t * b[0], it * it * a[1] + 2 * it * t * ctrl[1] + t * t * b[1]];
        pushSeg(prev, p, c);
        prev = p;
      }
    };
    const mote = (p, s = 1.0, warm = true) => {
      nodes.push(p[0], p[1], 0, warm ? 1.0 * s : 0.42 * s, warm ? 0.74 * s : 0.86 * s, warm ? 0.40 * s : 1.0 * s);
    };

    // concentric astrolabe rings (bright outer rim, quiet inner rings)
    arc(60, 0, Math.PI * 2, 144, goldB);
    arc(50, 0, Math.PI * 2, 120, [0.32, 0.50, 0.74]);
    for (let i = 0; i < 96; i += 2) arc(64.5, (i / 96) * Math.PI * 2, ((i + 1.12) / 96) * Math.PI * 2, 2, cyanD);
    arc(27, 0, Math.PI * 2, 80, goldD);
    // rim ticks every 5deg, longer majors every 30deg
    for (let d = 0; d < 360; d += 5) {
      const a = d * DS_DEG;
      const major = d % 30 === 0;
      const r0 = 60;
      const r1 = 60 + (major ? 5.2 : 2.2);
      pushSeg([Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1], major ? goldB : goldD);
    }
    // 12 spokes (gently bowed) + crosshair motes at r=55.5
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + (i / 12) * Math.PI * 2;
      const c = i === 9 ? goldB : i === 6 ? cyanB : goldD;
      const a2 = -Math.PI / 2 + ((i + 0.16) / 12) * Math.PI * 2;
      curve([Math.cos(a) * 27, Math.sin(a) * 27], [Math.cos(a) * 50, Math.sin(a) * 50], [Math.cos(a2) * 39, Math.sin(a2) * 39], c, 5);
      const nx = Math.cos(a) * 55.5;
      const ny = Math.sin(a) * 55.5;
      const d = 1.25;
      pushSeg([nx - d, ny], [nx + d, ny], goldB);
      pushSeg([nx, ny - d], [nx, ny + d], goldB);
      mote([nx, ny], i === 9 ? 1.35 : i === 6 ? 1.1 : 0.8, i !== 6);
    }

    // monthly trend constellation from real data — smooth curved threads; July true 0 keeps the gap
    const months = (this.ctx.data && this.ctx.data.months) || [];
    const peak = (this.ctx.data && this.ctx.data.facts && this.ctx.data.facts.peakMonthTotal) || 1;
    if (months.length >= 12) {
      const pts = [];
      for (let i = 0; i < 12; i++) {
        const a = -Math.PI / 2 + (i / 12) * Math.PI * 2;
        const tot = Number(months[i] ? months[i].total_all || 0 : 0);
        const r = 26 + 24 * Math.sqrt(clamp(tot / peak, 0, 1));
        pts.push([Math.cos(a) * r, Math.sin(a) * r, tot]);
      }
      for (let i = 0; i < 12; i++) {
        const j = (i + 1) % 12;
        if (i === 6 || j === 6) continue; // July true 0 — keep the open gap
        const a = pts[i];
        const b = pts[j];
        const mx = (a[0] + b[0]) * 0.5;
        const my = (a[1] + b[1]) * 0.5;
        const bul = 1.10; // bow each chord gently outward
        const ctrl = [mx * bul, my * bul];
        const c = i === 9 ? goldB : [0.56, 0.44, 0.24];
        curve(a, b, ctrl, c, 6);
        curve(a, b, [mx * 1.05, my * 1.05], [c[0] * 0.34, c[1] * 0.34, c[2] * 0.34], 4);
      }
      pts.forEach((p, i) => {
        if (i === 6) return;
        const d = i === 9 ? 1.9 : 1.0;
        const c = i === 9 ? goldB : goldD;
        pushSeg([p[0] - d, p[1]], [p[0] + d, p[1]], c);
        pushSeg([p[0], p[1] - d], [p[0], p[1] + d], c);
        mote(p, i === 9 ? 1.6 : 0.95, i !== 6);
        if (i === 9) {
          // peak callout thread + glyph node (echoes the poster peak badge)
          const lx = p[0] + Math.cos(0.55) * 22;
          const ly = p[1] + Math.sin(0.55) * 22;
          pushSeg([p[0], p[1]], [lx, ly], goldB);
          pushSeg([lx - 4, ly], [lx + 4, ly], goldB);
          pushSeg([lx, ly - 4], [lx, ly + 4], goldB);
          mote([lx, ly], 1.7, true);
        }
      });
      // July true-zero: three soft dashed arcs inside its sector (no solid thread)
      const aJul = -Math.PI / 2 + (6 / 12) * Math.PI * 2;
      for (const rr of [32, 37.5, 43]) {
        for (let k = 0; k < 3; k++) {
          const a0 = aJul - 0.17 + k * 0.12;
          pushSeg([Math.cos(a0) * rr, Math.sin(a0) * rr], [Math.cos(a0 + 0.065) * rr, Math.sin(a0 + 0.065) * rr], cyanB);
        }
      }
      mote([Math.cos(aJul) * 47, Math.sin(aJul) * 47], 0.9, false);
    }

    // outward light threads: gently winding bezier tendrils fading with distance
    const rand = mulberry32(90210);
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + (i / 12) * Math.PI * 2 + 0.26;
      const a0 = [Math.cos(a) * 66, Math.sin(a) * 66];
      let prev = a0;
      for (let k = 1; k <= 3; k++) {
        const rr = 66 + k * 22;
        const wob = 0.085 * Math.sin(k * 1.6 + i * 1.3);
        const a2 = a + wob + 0.06 * k * Math.sin(i + k);
        const end = [Math.cos(a2) * rr, Math.sin(a2) * rr];
        const mid = [(prev[0] + end[0]) * 0.5 + Math.cos(a + 0.4) * 2.4, (prev[1] + end[1]) * 0.5 + Math.sin(a + 0.4) * 2.4];
        const f = 1 - k * 0.24;
        curve(prev, end, mid, [0.26 * f, 0.21 * f, 0.115 * f], 5);
        prev = end;
      }
    }

    // outer constellation: 34 motes linked by soft bowed gossamer threads (nearest 2, max length gated)
    const mn = [];
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + (rand() - 0.5) * 0.16;
      const r = 78 + rand() * 44 + (i % 3 === 0 ? 16 : 0);
      mn.push([Math.cos(a) * r, Math.sin(a) * r + 10]);
    }
    const seen = new Set();
    for (let i = 0; i < mn.length; i++) {
      const d = [];
      for (let j = 0; j < mn.length; j++) {
        if (i === j) continue;
        const dx = mn[i][0] - mn[j][0];
        const dy = mn[i][1] - mn[j][1];
        d.push([dx * dx + dy * dy, j]);
      }
      d.sort((a, b) => a[0] - b[0]);
      for (let k = 0; k < 2; k++) {
        const j = d[k][1];
        if (d[k][0] > 42 * 42) continue;
        const key = i < j ? `${i}_${j}` : `${j}_${i}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const a = mn[i];
        const b = mn[j];
        const mx = (a[0] + b[0]) * 0.5;
        const my = (a[1] + b[1]) * 0.5;
        const s = 1.16 + rand() * 0.12;
        const k2 = 0.5 + 0.5 * rand();
        curve(a, b, [mx * s, my * s], [0.10 * k2, 0.23 * k2, 0.34 * k2], 6);
      }
      mote(mn[i], 0.55 + 0.3 * rand(), i % 4 === 0);
    }

    const geo = this._own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    this.groundNetMat = this._own(new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
    }));
    this.groundNetLines = new THREE.LineSegments(geo, this.groundNetMat);
    this.groundNetLines.frustumCulled = false;
    this.groundNetLines.renderOrder = 1;

    // node motes: soft glowing points hovering a hair above the floor
    const nGeo = this._own(new THREE.BufferGeometry());
    nGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nodes.filter((_, i) => i % 6 < 3)), 3));
    nGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nodes.filter((_, i) => i % 6 >= 3)), 3));
    this.groundNetPointMat = this._own(new THREE.PointsMaterial({
      size: 2.4,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
    }));
    this.groundNetPoints = new THREE.Points(nGeo, this.groundNetPointMat);
    this.groundNetPoints.frustumCulled = false;
    this.groundNetPoints.renderOrder = 2;

    this.groundNetGroup = new THREE.Group();
    this.groundNetGroup.position.set(0.5, -15.86, -92);
    this.groundNetGroup.rotation.x = -Math.PI / 2;
    this.groundNetGroup.add(this.groundNetLines);
    this.groundNetGroup.add(this.groundNetPoints);
    this.scene.add(this.groundNetGroup);
  }

  // -------------------------------------------------------------------------
  // 4D hypercube (tesseract): nested counter-rotating cubes + w-projection
  // -------------------------------------------------------------------------
  _buildTesseract() {
    this.tesseractGroup = new THREE.Group();
    this.tesseractGroup.position.set(TESS_CENTER[0], TESS_CENTER[1], TESS_CENTER[2]);
    this.scene.add(this.tesseractGroup);

    const mkLineGeo = (segCount, withColor = false) => {
      const geo = this._own(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segCount * 2 * 3), 3));
      if (withColor) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(segCount * 2 * 3), 3));
      return geo;
    };
    this.tessOuterGeo = mkLineGeo(12);
    this.tessInnerGeo = mkLineGeo(12);
    this.tessConnGeo = mkLineGeo(8);

    this.tessOuterMat = this._own(new THREE.LineBasicMaterial({
      color: new THREE.Color(1.34, 1.02, 0.54),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.tessInnerMat = this._own(new THREE.LineBasicMaterial({
      color: new THREE.Color(0.50, 1.08, 1.38),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.tessConnMat = this._own(new THREE.LineBasicMaterial({
      color: new THREE.Color(0.92, 0.86, 0.68),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    // NOTE: no filled membranes on the hypercube — luminous wireframe only (clean fly-through).
    const mkLines = (geo, mat, order) => {
      const m = new THREE.LineSegments(geo, mat);
      m.frustumCulled = false;
      m.renderOrder = order;
      this.tesseractGroup.add(m);
      return m;
    };
    this.tessOuterObj = mkLines(this.tessOuterGeo, this.tessOuterMat, 12);
    this.tessInnerObj = mkLines(this.tessInnerGeo, this.tessInnerMat, 12);
    this.tessConnObj = mkLines(this.tessConnGeo, this.tessConnMat, 12);

    const nodeGeo = this._own(new THREE.SphereGeometry(1, 10, 8));
    this.tessNodeOuterMat = this._own(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.10, 0.56), fog: false }));
    this.tessNodeInnerMat = this._own(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.15, 1.45), fog: false }));
    this.tessNodesOuter = new THREE.InstancedMesh(nodeGeo, this.tessNodeOuterMat, 8);
    this.tessNodesInner = new THREE.InstancedMesh(nodeGeo, this.tessNodeInnerMat, 8);
    this.tessNodesOuter.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tessNodesInner.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tessNodesOuter.frustumCulled = false;
    this.tessNodesInner.frustumCulled = false;
    this.tesseractGroup.add(this.tessNodesOuter, this.tessNodesInner);

    // Subtle inner rotating diamond/octahedron crystalline wireframe core
    this.tessCoreGeo = mkLineGeo(OCTA_EDGES.length);
    this.tessCoreMat = this._own(new THREE.LineBasicMaterial({
      color: new THREE.Color(1.42, 1.18, 0.72),
      transparent: true,
      opacity: 0.76,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.tessCoreObj = mkLines(this.tessCoreGeo, this.tessCoreMat, 13);

    // Additive glow halo sprites at every outer & inner vertex (reusing this.glowTex)
    this.tessHaloOuter = [];
    this.tessHaloInner = [];
    this.tessHaloOuterMat = this._own(new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffdf96,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.tessHaloInnerMat = this._own(new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0x76e8ff,
      transparent: true,
      opacity: 0.80,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    for (let i = 0; i < 8; i++) {
      const sOut = new THREE.Sprite(this.tessHaloOuterMat);
      sOut.renderOrder = 14;
      this.tesseractGroup.add(sOut);
      this.tessHaloOuter.push(sOut);

      const sIn = new THREE.Sprite(this.tessHaloInnerMat);
      sIn.renderOrder = 14;
      this.tesseractGroup.add(sIn);
      this.tessHaloInner.push(sIn);
    }

    // Inner "singularity" glow + soft cross-flare corona blooming as the camera dives through
    this.gateGlowMat = this._own(new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffe6b8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
    }));
    this.gateGlow = new THREE.Sprite(this.gateGlowMat);
    this.gateGlow.position.set(TESS_CENTER[0], TESS_CENTER[1], TESS_CENTER[2]);
    this.gateGlow.renderOrder = 13;
    this.scene.add(this.gateGlow);

    this.gateFlareTex = this._own(createCrossFlareTexture(256));
    this.gateFlareMat = this._own(new THREE.SpriteMaterial({
      map: this.gateFlareTex,
      color: 0xfff0cc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      fog: false,
    }));
    this.gateFlare = new THREE.Sprite(this.gateFlareMat);
    this.gateFlare.position.set(TESS_CENTER[0], TESS_CENTER[1], TESS_CENTER[2]);
    this.gateFlare.renderOrder = 15;
    this.scene.add(this.gateFlare);

    this._tessOutP = new Float32Array(8 * 3);
    this._tessInP = new Float32Array(8 * 3);
    this._tessCoreP = new Float32Array(OCTA_VERTS.length * 3);
    this._tessM4 = new THREE.Matrix4();
    this._tessDummyM = new THREE.Matrix4();
    this._tessS = new THREE.Vector3();
    this._tessQ = new THREE.Quaternion();
    this._tqA = new THREE.Quaternion();
    this._tqB = new THREE.Quaternion();
    this._tqC = new THREE.Quaternion();
    this._tqTmp = new THREE.Quaternion();
    this._tAxisX = new THREE.Vector3(1, 0, 0);
    this._tAxisY = new THREE.Vector3(0, 1, 0);
    this._tAxisZ = new THREE.Vector3(0, 0, 1);
  }

  // -------------------------------------------------------------------------
  // Consciousness web (neural firmament sphere) + near flight-corridor filaments
  // -------------------------------------------------------------------------
  _buildConsciousnessWeb() {
    this.webGroup = new THREE.Group();
    this.webGroup.position.set(1.5, 12.0, -58);
    this.scene.add(this.webGroup);

    const N = 300;
    const R = 25;
    const nodes = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const th = goldenAngle * i;
      nodes.push(new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r).multiplyScalar(R));
    }
    const edgeSet = new Set();
    for (let i = 0; i < N; i++) {
      const dists = [];
      for (let j = 0; j < N; j++) {
        if (i === j) continue;
        dists.push([i < j ? i : j, i < j ? j : i, nodes[i].distanceToSquared(nodes[j])]);
      }
      dists.sort((a, b) => a[2] - b[2]);
      for (let k = 0; k < 4; k++) {
        const [a, b] = dists[k];
        edgeSet.add(`${a}_${b}`);
      }
    }
    const pairs = Array.from(edgeSet).map((s) => s.split('_').map(Number));
    const pos = new Float32Array(pairs.length * 2 * 3);
    const progs = new Float32Array(pairs.length * 2);
    const seeds = new Float32Array(pairs.length * 2);
    const rand = mulberry32(7781);
    pairs.forEach(([a, b], e) => {
      const sd = rand();
      for (let end = 0; end < 2; end++) {
        const n = nodes[end === 0 ? a : b];
        const vi = e * 2 + end;
        pos[vi * 3] = n.x;
        pos[vi * 3 + 1] = n.y;
        pos[vi * 3 + 2] = n.z;
        progs[vi] = end;
        seeds[vi] = sd;
      }
    });
    const lineGeo = this._own(new THREE.BufferGeometry());
    lineGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    lineGeo.setAttribute('aProg', new THREE.BufferAttribute(progs, 1));
    lineGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.webLineMat = this._own(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAwake: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: WEB_LINE_VERT,
      fragmentShader: WEB_LINE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.webLines = new THREE.LineSegments(lineGeo, this.webLineMat);
    this.webLines.frustumCulled = false;
    this.webLines.renderOrder = 12;
    this.webGroup.add(this.webLines);

    // data particles streaming along the fibers
    const perEdge = 2;
    const P = pairs.length * perEdge;
    const fStart = new Float32Array(P * 3);
    const fEnd = new Float32Array(P * 3);
    const fPhase = new Float32Array(P);
    const fSeed = new Float32Array(P);
    for (let e = 0; e < pairs.length; e++) {
      const a = nodes[pairs[e][0]];
      const b = nodes[pairs[e][1]];
      for (let k = 0; k < perEdge; k++) {
        const idx = e * perEdge + k;
        fStart[idx * 3] = a.x;
        fStart[idx * 3 + 1] = a.y;
        fStart[idx * 3 + 2] = a.z;
        fEnd[idx * 3] = b.x;
        fEnd[idx * 3 + 1] = b.y;
        fEnd[idx * 3 + 2] = b.z;
        fPhase[idx] = rand();
        fSeed[idx] = rand();
      }
    }
    const flowGeo = this._own(new THREE.BufferGeometry());
    flowGeo.setAttribute('position', new THREE.BufferAttribute(fStart, 3));
    flowGeo.setAttribute('aStart', new THREE.BufferAttribute(fStart, 3));
    flowGeo.setAttribute('aEnd', new THREE.BufferAttribute(fEnd, 3));
    flowGeo.setAttribute('aPhase', new THREE.BufferAttribute(fPhase, 1));
    flowGeo.setAttribute('aSeed', new THREE.BufferAttribute(fSeed, 1));
    this.webFlowMat = this._own(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAwake: { value: 0 },
        uOpacity: { value: 0 },
        uPixelRatio: { value: this.ctx.renderer ? this.ctx.renderer.getPixelRatio() : 1 },
      },
      vertexShader: WEB_FLOW_VERT,
      fragmentShader: WEB_FLOW_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.webFlow = new THREE.Points(flowGeo, this.webFlowMat);
    this.webFlow.frustumCulled = false;
    this.webFlow.renderOrder = 12;
    this.webGroup.add(this.webFlow);

    const nodePos = new Float32Array(N * 3);
    const nodeSeed = new Float32Array(N);
    nodes.forEach((n, i) => {
      nodePos[i * 3] = n.x;
      nodePos[i * 3 + 1] = n.y;
      nodePos[i * 3 + 2] = n.z;
      nodeSeed[i] = rand();
    });
    const nodeGeo = this._own(new THREE.BufferGeometry());
    nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
    nodeGeo.setAttribute('aSeed', new THREE.BufferAttribute(nodeSeed, 1));
    this.webNodeMat = this._own(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAwake: { value: 0 },
        uOpacity: { value: 0 },
        uPixelRatio: { value: this.ctx.renderer ? this.ctx.renderer.getPixelRatio() : 1 },
      },
      vertexShader: WEB_NODE_VERT,
      fragmentShader: WEB_NODE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.webPoints = new THREE.Points(nodeGeo, this.webNodeMat);
    this.webPoints.frustumCulled = false;
    this.webPoints.renderOrder = 12;
    this.webGroup.add(this.webPoints);

    // ——— near neural filaments lining the flight corridor (parallax during the push-in) ———
    const frand = mulberry32(424242);
    const fpos = [];
    const fprog = [];
    const fseed = [];
    const corridorCenter = (z) => [0.2 + 0.012 * (z - 10), 7.0 + 0.006 * (z - 12), z];
    for (let f = 0; f < 30; f++) {
      const seed = frand();
      const z0 = 22 - frand() * 10;
      const z1 = -28 - frand() * 8;
      const segs = 8 + Math.floor(frand() * 4);
      const ang = frand() * Math.PI * 2;
      const rad0 = 4.6 + frand() * 6.4;
      const rad1 = 3.6 + frand() * 7.2;
      const twist = (frand() - 0.5) * 2.6 + 0.85;
      const pts = [];
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const z = lerp(z0, z1, u);
        const c = corridorCenter(z);
        const th = ang + twist * Math.PI * 2 * u;
        const rr = lerp(rad0, rad1, u) * (0.72 + 0.28 * Math.sin(u * Math.PI));
        pts.push([c[0] + Math.cos(th) * rr, Math.max(0.6, c[1] + Math.sin(th) * rr * 0.82), c[2]]);
      }
      for (let s = 0; s < segs; s++) {
        fpos.push(...pts[s], ...pts[s + 1]);
        fprog.push(s / segs, (s + 1) / segs);
        fseed.push(seed, seed);
      }
    }
    const filGeo = this._own(new THREE.BufferGeometry());
    filGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(fpos), 3));
    filGeo.setAttribute('aProg', new THREE.BufferAttribute(new Float32Array(fprog), 1));
    filGeo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(fseed), 1));
    this.filMat = this._own(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAwake: { value: 1 }, uOpacity: { value: 0 } },
      vertexShader: WEB_LINE_VERT,
      fragmentShader: WEB_LINE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.filaments = new THREE.LineSegments(filGeo, this.filMat);
    this.filaments.frustumCulled = false;
    this.filaments.renderOrder = 13;
    this.scene.add(this.filaments);
  }

  // -------------------------------------------------------------------------
  // Monumental 3D total token sculpture rising before the golden dawn horizon
  // -------------------------------------------------------------------------
  _heroMonumentText() {
    const total = this.ctx.data?.summary?.total ?? 0;
    return this.lang === 'en' ? `${(total / 1e9).toFixed(2)}B` : `${(total / 1e8).toFixed(1)}亿`;
  }

  _heroCostText(currencyOverride = null) {
    const cur = (currencyOverride || this.ctx.currency || 'CNY') === 'USD' ? 'USD' : 'CNY';
    const av = (this.ctx.billing || BILLING_FALLBACK).apiValue || BILLING_FALLBACK.apiValue;
    return cur === 'USD'
      ? '$' + Math.round(av.totalUsd ?? BILLING_FALLBACK.apiValue.totalUsd).toLocaleString('en-US')
      : '¥' + Math.round(av.totalCny ?? BILLING_FALLBACK.apiValue.totalCny).toLocaleString('en-US');
  }

  _buildHeroMonument() {
    this.monumentGroup = new THREE.Group();
    this.monumentGroup.position.set(-2.6, 4.45, -25.5);
    this.monumentGroup.visible = false;
    this.scene.add(this.monumentGroup);

    this.heroMonument = createHeroNumeral(this._heroMonumentText(), {
      size: 3.05,
      depth: 0.74,
      bevel: 0.085,
      tracking: 0.082,
      faceColor: 0xfff6e2,
      sideColor: 0xdea14d,
      edgeColor: 0xffe4a8,
      emissiveColor: 0xffba58,
      emissiveIntensity: 0.16,
      edgeOpacity: 0.88,
      withDust: true,
      dustCount: 240,
      seed: 202699,
      envMap: this.ctx.assets?.envMap || null,
      perGlyphGlow: true,
      withLandingLamps: true,
      landingY: -1.662,
    });
    this.heroMonument.group.renderOrder = 14;
    this.monumentGroup.add(this.heroMonument.group);

    // Architectural stepped obsidian & champagne-gold monument plinth underneath the numerals
    this.plinthMat = this._own(new THREE.MeshStandardMaterial({
      color: 0x0d1628,
      metalness: 0.82,
      roughness: 0.28,
      envMapIntensity: 0.65,
      transparent: true,
      opacity: 0,
    }));
    this.plinthGoldMat = this._own(new THREE.MeshStandardMaterial({
      color: 0xe6b262,
      metalness: 0.96,
      roughness: 0.2,
      emissive: 0xc27c28,
      emissiveIntensity: 0.24,
      transparent: true,
      opacity: 0,
    }));
    const upperStep = new THREE.Mesh(this._own(new THREE.BoxGeometry(14.8, 0.44, 2.35)), this.plinthMat);
    upperStep.position.set(0, -1.92, 0);
    const lowerStep = new THREE.Mesh(this._own(new THREE.BoxGeometry(17.8, 0.62, 3.35)), this.plinthMat);
    lowerStep.position.set(0, -2.45, 0);
    const trimTop = new THREE.Mesh(this._own(new THREE.BoxGeometry(14.92, 0.065, 2.45)), this.plinthGoldMat);
    trimTop.position.set(0, -1.70, 0);
    const trimMid = new THREE.Mesh(this._own(new THREE.BoxGeometry(17.92, 0.06, 3.45)), this.plinthGoldMat);
    trimMid.position.set(0, -2.14, 0);
    // Warm architectural light strip along the base front edge
    this.plinthGlowMat = this._own(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.68, 0.45, 0.20),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const glowBar = new THREE.Mesh(this._own(new THREE.PlaneGeometry(18.6, 0.26)), this.plinthGlowMat);
    glowBar.position.set(0, -1.70, 1.24);
    this.monumentGroup.add(upperStep, lowerStep, trimTop, trimMid, glowBar);

    // Concise 3D API official list-price estimate sculpture nestled gracefully below-front of the monument plinth
    this.heroCost = createHeroNumeral(this._heroCostText(), {
      size: 1.24,
      depth: 0.28,
      bevel: 0.032,
      tracking: 0.06,
      faceColor: 0xfff7e6,
      sideColor: 0xdca454,
      edgeColor: 0xffe4a8,
      emissiveColor: 0xffbe62,
      emissiveIntensity: 0.22,
      edgeOpacity: 0.85,
      withDust: true,
      dustCount: 90,
      seed: 202688,
      envMap: this.ctx.assets?.envMap || null,
    });
    this.heroCost.group.position.set(-0.6, -3.45, 2.2);
    this.heroCost.group.renderOrder = 15;
    this.heroCost.group.visible = false;
    this.monumentGroup.add(this.heroCost.group);

    // Subtle monumental uplight grazing the bevelled gold faces from below
    this.monumentKeyLight = new THREE.PointLight(0xffcb78, 0, 56, 1.45);
    this.monumentKeyLight.position.set(-10.0, 9.5, -14.5);
    this.monumentRimLight = new THREE.PointLight(0x70e0ff, 0, 48, 1.55);
    this.monumentRimLight.position.set(8.2, 8.0, -19.5);
    this.scene.add(this.monumentKeyLight, this.monumentRimLight);
  }

  // -------------------------------------------------------------------------
  // Quantum light-stream pelican, back halo, ribbons, stardust burst
  // -------------------------------------------------------------------------
  // Stylized high-speed pedaling & spoke motion-blur arcs (mounted directly to bike axles & crank BB!)
  _buildMotionBlurSpinFX() {
    this._spinBlurUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uSpin: { value: 0 },
    };
    const mkBlurDisc = (radius, innerR, hueA, hueB, phaseOff, blades) => {
      const geo = new THREE.PlaneGeometry(radius * 2.2, radius * 2.2);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: this._spinBlurUniforms.uTime,
          uOpacity: this._spinBlurUniforms.uOpacity,
          uSpin: this._spinBlurUniforms.uSpin,
          uInner: { value: innerR },
          uPhase: { value: phaseOff },
          uBlades: { value: blades },
          uColA: { value: new THREE.Color(hueA) },
          uColB: { value: new THREE.Color(hueB) },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 vUvB;
          void main() { vUvB = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uOpacity;
          uniform float uSpin;
          uniform float uInner;
          uniform float uPhase;
          uniform float uBlades;
          uniform vec3 uColA;
          uniform vec3 uColB;
          varying vec2 vUvB;
          void main() {
            vec2 q = (vUvB - 0.5) * 2.2;
            float r = length(q);
            if (r > 1.02 || r < uInner * 0.65) discard;
            float ang = atan(q.y, q.x);
            // Sweeping motion-blur ghost streaks rotating forward (CW, matching -wheelAngle!)
            float w = ang + uSpin * uBlades + uPhase;
            float streak1 = pow(max(0.5 + 0.5 * cos(w), 1e-4), 3.0);
            float streak2 = pow(max(0.5 + 0.5 * cos(w * 2.0 + 1.15), 1e-4), 4.2) * 0.72;
            float streak3 = pow(max(0.5 + 0.5 * cos(w * 3.0 - 0.8), 1e-4), 5.0) * 0.45;
            float ring = smoothstep(uInner * 0.65, uInner + 0.07, r) * (1.0 - smoothstep(0.84, 1.0, r));
            float rimHighlight = exp(-pow((r - 0.86) / 0.068, 2.0));
            float radialBlur = streak1 * 0.72 + streak2 * 0.56 + streak3 * 0.34 + rimHighlight * 0.42;
            vec3 col = mix(uColA, uColB, smoothstep(uInner, 0.92, r));
            float a = radialBlur * ring * uOpacity * 0.78;
            if (a < 0.004) discard;
            gl_FragColor = vec4(col * (1.15 + 0.55 * streak1), a);
          }
        `,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 16;
      mesh.frustumCulled = false;
      mesh.visible = false;
      return mesh;
    };

    this._spinBlurGroup = new THREE.Group();
    this._spinBlurGroup.name = 'AgiSpinBlurFX';
    const rWheel = BAY_SPEC.H * BAY_SCALE;
    const xWheel = BAY_SPEC.R * BAY_SCALE;
    const bbX = BAY_SPEC.bbX * BAY_SCALE;
    const bbY = BAY_SPEC.bbY * BAY_SCALE;
    const rCrank = BAY_SPEC.crankLen * BAY_SCALE * 1.56;
    const zSide = 0.34 * BAY_SCALE;

    const wRear = mkBlurDisc(rWheel * 0.96, 0.22, '#6eeaff', '#ffe29a', 0.4, 2.0);
    wRear.position.set(-xWheel, rWheel, 0.01);
    const wFront = mkBlurDisc(rWheel * 0.96, 0.22, '#6eeaff', '#ffe29a', 1.7, 2.0);
    wFront.position.set(xWheel, rWheel, 0.01);

    const pNear = mkBlurDisc(rCrank, 0.16, '#ffb35c', '#fff0c4', 0.0, 1.0);
    pNear.position.set(bbX, bbY, zSide);
    const pFar = mkBlurDisc(rCrank * 0.94, 0.16, '#ff922b', '#ffd485', 3.14, 1.0);
    pFar.position.set(bbX, bbY, -zSide);

    this._spinBlurGroup.add(wRear, wFront, pNear, pFar);
    (this.rig.pivot || this.rig.group).add(this._spinBlurGroup);
    this._spinBlurMeshes = [wRear, wFront, pNear, pFar];
  }

  _agiBikeSpeed(t) {
    // Strictly monotonic gentle acceleration capped at a believable brisk pace (NEVER reverses!)
    const u = smoothstep(4.95, 8.65, t);
    return lerp(2.15, 6.20, u);
  }

  _agiBikeTravel(t) {
    // Seek-safe deterministic integral of _agiBikeSpeed(s) from t0 = 4.85s (d/dt > 0 everywhere!)
    const t0 = 4.85;
    if (t <= t0) return 0;
    const steps = 32;
    const span = t - t0;
    const h = span / steps;
    let acc = 0;
    for (let i = 0; i < steps; i++) {
      acc += this._agiBikeSpeed(t0 + (i + 0.5) * h) * h;
    }
    return acc;
  }

  _buildPelicanAndBurst() {
    this.rig = createPelicanRig({ stage: 'quantum', vehicle: 'bicycle', envMap: this.ctx.assets?.envMap || null });
    this.rig.setVehicle?.('bicycle');
    this.rig.setBlend({ lowpoly: 0, pbr: 0.48, quantum: 0.52 });
    this.scene.add(this.rig.group);
    this.rig.group.visible = false;

    // measure the physical body footprint once (local units) so cues can place it by on-screen centre & width
    this.rig.group.position.set(0, 0, 0);
    this.rig.group.rotation.set(0, 0, 0);
    this.rig.group.scale.setScalar(1);
    this.rig.group.updateMatrixWorld(true);
    const bb = new THREE.Box3();
    const tb = new THREE.Box3();
    this.rig.group.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.material || !o.material.isMeshPhysicalMaterial) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      tb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      bb.union(tb);
    });
    if (bb.isEmpty()) bb.setFromObject(this.rig.group);
    this.pelicanLocalCenter = bb.getCenter(new THREE.Vector3());
    this.pelicanLocalWidth = Math.max(0.6, bb.max.x - bb.min.x);

    // Collect rig material references so scene-local overrides never touch pelican.js
    this.pelicanPhysMats = new Set();
    this.pelicanEdgeLines = [];
    this.pelicanEdgeMat = null;
    this.pelicanSpokeMat = null;
    this.pelicanAuraMat = null;
    this.pelicanTrailMat = this.rig.trail?.material || null;
    this.rig.group.traverse((o) => {
      if (o.isMesh && o.material?.isMeshPhysicalMaterial) this.pelicanPhysMats.add(o.material);
      if (o.isLineSegments) {
        if (o.material?.blending === THREE.AdditiveBlending) {
          this.pelicanEdgeLines.push(o);
          this.pelicanEdgeMat = o.material;
        } else if (!this.pelicanSpokeMat) {
          this.pelicanSpokeMat = o.material;
        }
      }
      if (o.isMesh && o.material?.isShaderMaterial && o.material.uniforms?.uOpacity && o.material.uniforms?.uTime && !this.pelicanAuraMat) {
        this.pelicanAuraMat = o.material;
      }
    });

    this._buildMotionBlurSpinFX();
    this._buildPelicanHeroFX();

    // Golden-cyan stardust burst where the pelican dissolves into the star map
    const N = 2600;
    const pos = new Float32Array(N * 3);
    const dirs = new Float32Array(N * 4);
    const origins = new Float32Array(N * 3);
    const rand = mulberry32(123456);
    for (let i = 0; i < N; i++) {
      const u = rand() * 2 - 1;
      const th = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const speed = 2.2 + Math.pow(rand(), 0.6) * 11.0;
      dirs[i * 4] = Math.cos(th) * r;
      dirs[i * 4 + 1] = u * 0.8 + 0.42;
      dirs[i * 4 + 2] = Math.sin(th) * r * 0.6 - 0.35;
      dirs[i * 4 + 3] = speed;
      origins[i * 3] = (rand() - 0.5) * 2.4;
      origins[i * 3 + 1] = (rand() - 0.5) * 1.8;
      origins[i * 3 + 2] = (rand() - 0.5) * 2.4;
    }
    const burstGeo = this._own(new THREE.BufferGeometry());
    burstGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    burstGeo.setAttribute('aDir', new THREE.BufferAttribute(dirs, 4));
    burstGeo.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
    this.burstMat = this._own(new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uPixelRatio: { value: this.ctx.renderer ? this.ctx.renderer.getPixelRatio() : 1 },
      },
      vertexShader: BURST_VERT,
      fragmentShader: BURST_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.burst = new THREE.Points(burstGeo, this.burstMat);
    this.burst.frustumCulled = false;
    this.burst.renderOrder = 15;
    this.burst.visible = false;
    this.scene.add(this.burst);
  }

  _buildPelicanHeroFX() {
    // Tracking warm gold key + cyan fill lights (relit every frame in camera space)
    this.heroGoldLight = new THREE.PointLight(0xffc46b, 0, 70, 2);
    this.heroCyanLight = new THREE.PointLight(0x4de3ff, 0, 60, 2);
    this.scene.add(this.heroGoldLight, this.heroCyanLight);

    // Sacred thin gold/cyan backlight halo ring behind the pelican
    this.backlightMat = this._own(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: HALO_VERT,
      fragmentShader: BACKLIGHT_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }));
    const blGeo = this._own(new THREE.PlaneGeometry(12.5, 12.5));
    this.backlightMesh = new THREE.Mesh(blGeo, this.backlightMat);
    this.backlightMesh.visible = false;
    this.backlightMesh.renderOrder = 11;
    this.scene.add(this.backlightMesh);

    // Silky quantum light-fluid ribbons trailing from the rear wheel (parented to rig group)
    this.ribbonRoot = new THREE.Group();
    this.rig.group.add(this.ribbonRoot);
    this.ribbonMats = [];
    const ribbonSpecs = [
      { y: 0.34, z: 0.08, len: 1.0, w: 0.15, phase: 0.0, colA: [0.22, 0.95, 1.3], colB: [0.65, 0.42, 1.25] },
      { y: 0.42, z: -0.08, len: 1.2, w: 0.12, phase: 2.1, colA: [1.25, 0.9, 0.38], colB: [1.0, 0.48, 0.78] },
      { y: 0.25, z: 0.0, len: 0.9, w: 0.1, phase: 4.2, colA: [0.35, 0.8, 1.3], colB: [1.1, 0.82, 0.4] },
    ];
    for (const spec of ribbonSpecs) {
      const geo = this._own(new THREE.PlaneGeometry(spec.len, spec.w, 80, 1));
      geo.translate(-spec.len * 0.5, 0, 0);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      const mat = this._own(new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: spec.phase },
          uOpacity: { value: 0 },
          uColA: { value: new THREE.Vector3(...spec.colA) },
          uColB: { value: new THREE.Vector3(...spec.colB) },
        },
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(-0.56, spec.y, spec.z);
      mesh.frustumCulled = false;
      this.ribbonRoot.add(mesh);
      this.ribbonMats.push(mat);
    }

    // Warm/cyan light pool reflected on the dark floor below the hero
    this.floorGlowMat = this._own(new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: HALO_VERT,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r2 = dot(p, p);
          float glow = exp(-r2 * 3.6) * 0.55;
          float _fr = (sqrt(r2) - 0.42) / 0.05;
          float ring = exp(-_fr * _fr) * 0.2;
          vec3 col = mix(vec3(0.2, 0.75, 1.1), vec3(1.05, 0.74, 0.32), 0.65);
          gl_FragColor = vec4(col, (glow + ring) * uOpacity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    const fgGeo = this._own(new THREE.PlaneGeometry(38, 24));
    this.floorGlow = new THREE.Mesh(fgGeo, this.floorGlowMat);
    this.floorGlow.rotation.x = -Math.PI / 2;
    this.floorGlow.renderOrder = 3;
    this.floorGlow.visible = false;
    this.scene.add(this.floorGlow);
  }

  // -------------------------------------------------------------------------
  // Quiet night gallery: drifting dust, soft halo, fine gold architectural lines
  // -------------------------------------------------------------------------
  _buildGalleryBackdrop() {
    const N = 860;
    const pos = new Float32Array(N * 3);
    const seeds = new Float32Array(N);
    const rand = mulberry32(5150);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rand() - 0.5) * 60;
      pos[i * 3 + 1] = -9 + rand() * 30;
      pos[i * 3 + 2] = -30 + rand() * 52;
      seeds[i] = rand();
    }
    const geo = this._own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.dustMat = this._own(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPixelRatio: { value: this.ctx.renderer ? this.ctx.renderer.getPixelRatio() : 1 },
      },
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.dust = new THREE.Points(geo, this.dustMat);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 20;
    this.scene.add(this.dust);

    this.haloMat = this._own(new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: HALO_VERT,
      fragmentShader: HALO_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }));
    const haloGeo = this._own(new THREE.PlaneGeometry(52, 52));
    this.haloPlane = new THREE.Mesh(haloGeo, this.haloMat);
    this.haloPlane.position.set(2.4, 6.4, -24);
    this.haloPlane.renderOrder = 21;
    this.scene.add(this.haloPlane);

    // fine gold architectural lines: far wall verticals + floor perspective threads
    const p = [];
    const c = [];
    const seg = (a, b, col) => {
      p.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      c.push(col[0], col[1], col[2], col[0], col[1], col[2]);
    };
    const lrand = mulberry32(2026);
    for (let i = 0; i < 26; i++) {
      const x = -78 + i * 6.24 + (lrand() - 0.5) * 1.6;
      const z = -44 - lrand() * 26;
      const top = 14 + lrand() * 34;
      const gold = lrand() > 0.3;
      const k = 0.55 + lrand() * 0.45;
      seg([x, -16, z], [x, top, z], gold ? [0.42 * k, 0.32 * k, 0.17 * k] : [0.13 * k, 0.28 * k, 0.40 * k]);
    }
    for (const z of [-34, -48, -66, -88, -116, -150]) {
      const k = 0.5 + 0.5 * Math.exp(-Math.abs(z + 48) * 0.02);
      seg([-110, -15.96, z], [110, -15.96, z], [0.34 * k, 0.26 * k, 0.14 * k]);
    }
    for (const x of [-48, -30, -15, 15, 30, 48]) {
      seg([x, -15.95, -26], [x, -15.95, -150], [0.24, 0.19, 0.11]);
    }
    // a single crisp horizon rail just below the poster wall
    seg([-120, -15.94, -30], [120, -15.94, -30], [0.60, 0.46, 0.26]);
    const lgeo = this._own(new THREE.BufferGeometry());
    lgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
    lgeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c), 3));
    this.galleryLineMat = this._own(new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    this.galleryLines = new THREE.LineSegments(lgeo, this.galleryLineMat);
    this.galleryLines.frustumCulled = false;
    this.galleryLines.renderOrder = 22;
    this.scene.add(this.galleryLines);
  }

  // -------------------------------------------------------------------------
  // MC4 incoming anchor: SVG starburst + nested tesseract, pixel-exact at (960,540)
  // -------------------------------------------------------------------------
  _buildAnchorFX() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 1920 1080');
    svg.setAttribute('width', '1920');
    svg.setAttribute('height', '1080');
    svg.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px;pointer-events:none;overflow:visible;z-index:8;';
    svg.innerHTML = `
      <defs>
        <radialGradient id="agiStarHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#FFF7E0" stop-opacity="0.92"/>
          <stop offset="16%" stop-color="#FFD487" stop-opacity="0.55"/>
          <stop offset="38%" stop-color="#FF9E58" stop-opacity="0.22"/>
          <stop offset="66%" stop-color="#FF6E5A" stop-opacity="0.075"/>
          <stop offset="100%" stop-color="#59E3FF" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="agiRuby" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="1"/>
          <stop offset="22%" stop-color="#FFE9C6" stop-opacity="1"/>
          <stop offset="42%" stop-color="#FF7A78" stop-opacity="0.98"/>
          <stop offset="66%" stop-color="#E0243F" stop-opacity="0.90"/>
          <stop offset="88%" stop-color="#A8122B" stop-opacity="0.36"/>
          <stop offset="100%" stop-color="#7E0D20" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="agiRubyAura" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#FF5E6A" stop-opacity="0.55"/>
          <stop offset="55%" stop-color="#E0243F" stop-opacity="0.20"/>
          <stop offset="100%" stop-color="#A8122B" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="agiRayH" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#FFC463" stop-opacity="0"/>
          <stop offset="10%" stop-color="#FFD486" stop-opacity="0.34"/>
          <stop offset="34%" stop-color="#FFE7B0" stop-opacity="0.82"/>
          <stop offset="46%" stop-color="#FFFFFF" stop-opacity="1"/>
          <stop offset="54%" stop-color="#FFFFFF" stop-opacity="1"/>
          <stop offset="66%" stop-color="#FFE7B0" stop-opacity="0.82"/>
          <stop offset="90%" stop-color="#FFD486" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#FFC463" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="agiRayV" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FFC463" stop-opacity="0"/>
          <stop offset="10%" stop-color="#FFD486" stop-opacity="0.34"/>
          <stop offset="34%" stop-color="#FFE7B0" stop-opacity="0.82"/>
          <stop offset="46%" stop-color="#FFFFFF" stop-opacity="1"/>
          <stop offset="54%" stop-color="#FFFFFF" stop-opacity="1"/>
          <stop offset="66%" stop-color="#FFE7B0" stop-opacity="0.82"/>
          <stop offset="90%" stop-color="#FFD486" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#FFC463" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="agiRayHalo" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#FFB95A" stop-opacity="0"/>
          <stop offset="22%" stop-color="#FFC86C" stop-opacity="0.26"/>
          <stop offset="50%" stop-color="#FFE3A8" stop-opacity="0.62"/>
          <stop offset="78%" stop-color="#FFC86C" stop-opacity="0.26"/>
          <stop offset="100%" stop-color="#FFB95A" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="agiRayVHalo" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FFB95A" stop-opacity="0"/>
          <stop offset="22%" stop-color="#FFC86C" stop-opacity="0.26"/>
          <stop offset="50%" stop-color="#FFE3A8" stop-opacity="0.62"/>
          <stop offset="78%" stop-color="#FFC86C" stop-opacity="0.26"/>
          <stop offset="100%" stop-color="#FFB95A" stop-opacity="0"/>
        </linearGradient>
        <filter id="agiBloomSoft" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="8.5" result="blur"/>
          <feMerge>
            <feMergeNode in="blur"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
        <filter id="agiBloomCrisp" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="2.8" result="blur"/>
          <feMerge>
            <feMergeNode in="blur"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>
      <g class="anchor-root" transform="translate(960 540)">
        <circle class="a-halo" cx="0" cy="0" r="165" fill="url(#agiStarHalo)"/>
        <g class="a-diag" opacity="0.56">
          <polygon class="a-diag-1" points="-1,0 0,-1 1,0 0,1" transform="rotate(45) scale(132 1.5)" fill="#FFD88A"/>
          <polygon class="a-diag-2" points="-1,0 0,-1 1,0 0,1" transform="rotate(-45) scale(132 1.5)" fill="#FFD88A"/>
        </g>
        <polygon class="a-ray-hg" fill="url(#agiRayHalo)"/>
        <polygon class="a-ray-vg" fill="url(#agiRayVHalo)"/>
        <polygon class="a-ray-h" fill="url(#agiRayH)"/>
        <polygon class="a-ray-v" fill="url(#agiRayV)"/>
        <g class="a-tess" fill="none" stroke-linecap="round" stroke-linejoin="round">
          <polygon class="a-echo-gold" stroke="#FFD076" stroke-width="1.4" opacity="0.34"/>
          <polygon class="a-echo-cyan" stroke="#62E8FF" stroke-width="1.3" opacity="0.38"/>
          <polygon class="a-sq-out-bloom" stroke="#FFD98E" stroke-width="6.5" opacity="0.46" filter="url(#agiBloomSoft)"/>
          <polygon class="a-sq-in-bloom" stroke="#6CEBFF" stroke-width="5.0" opacity="0.48" filter="url(#agiBloomSoft)"/>
          <g class="a-prism" stroke-width="0.95" opacity="0.62">
            <line class="a-kite" stroke="#FFE9B8"/><line class="a-kite" stroke="#FFE9B8"/>
            <line class="a-kite" stroke="#FFE9B8"/><line class="a-kite" stroke="#FFE9B8"/>
            <line class="a-facet" stroke="#8CEEFF"/><line class="a-facet" stroke="#8CEEFF"/>
            <line class="a-facet" stroke="#8CEEFF"/><line class="a-facet" stroke="#8CEEFF"/>
            <polygon class="a-mid-diamond" stroke="#FFE0A6" stroke-width="1.05" opacity="0.58"/>
          </g>
          <g class="a-ticks" stroke="#FFE8B6" stroke-width="1.1" opacity="0.72"></g>
          <polygon class="a-sq-out" stroke="#FFF6DF" stroke-width="2.4" filter="url(#agiBloomCrisp)"/>
          <polygon class="a-sq-in" stroke="#D2F8FF" stroke-width="1.9" filter="url(#agiBloomCrisp)"/>
          <g class="a-struts" stroke="#F8ECCB" stroke-width="1.5" opacity="0.92">
            <line class="a-strut"/><line class="a-strut"/><line class="a-strut"/><line class="a-strut"/>
          </g>
          <g class="a-node-out-halo" fill="#FFD888" opacity="0.52" filter="url(#agiBloomCrisp)">
            <circle r="7.4"/><circle r="7.4"/><circle r="7.4"/><circle r="7.4"/>
          </g>
          <g class="a-node-out" fill="#FFFDF4">
            <circle r="3.4"/><circle r="3.4"/><circle r="3.4"/><circle r="3.4"/>
          </g>
          <g class="a-node-in-halo" fill="#6EEBFF" opacity="0.56" filter="url(#agiBloomCrisp)">
            <circle r="5.6"/><circle r="5.6"/><circle r="5.6"/><circle r="5.6"/>
          </g>
          <g class="a-node-in" fill="#F0FCFF">
            <circle r="2.3"/><circle r="2.3"/><circle r="2.3"/><circle r="2.3"/>
          </g>
        </g>
        <circle class="a-ruby-aura" cx="0" cy="0" r="34" fill="url(#agiRubyAura)"/>
        <circle class="a-ruby" cx="0" cy="0" r="14" fill="url(#agiRuby)"/>
        <circle class="a-ruby-ring" cx="0" cy="0" r="12.6" fill="none" stroke="#FFA6A0" stroke-width="0.9" opacity="0.55"/>
        <circle class="a-core" cx="0" cy="0" r="4.2" fill="#FFFFFF"/>
        <circle class="a-glint" cx="-3.4" cy="-4.2" r="1.5" fill="#FFFFFF" opacity="0.9"/>
      </g>
    `;
    this.root.appendChild(svg);
    this.anchorSvg = svg;
    this._aRoot = svg.querySelector('.anchor-root');
    this._aHalo = svg.querySelector('.a-halo');
    this._aHEl = svg.querySelector('.a-ray-h');
    this._aVEl = svg.querySelector('.a-ray-v');
    this._aHElGlow = svg.querySelector('.a-ray-hg');
    this._aVElGlow = svg.querySelector('.a-ray-vg');
    this._aDiagGroup = svg.querySelector('.a-diag');
    this._aDiag1 = svg.querySelector('.a-diag-1');
    this._aDiag2 = svg.querySelector('.a-diag-2');
    this._aTess = svg.querySelector('.a-tess');
    this._aEchoGold = svg.querySelector('.a-echo-gold');
    this._aEchoCyan = svg.querySelector('.a-echo-cyan');
    this._aSqOutBloom = svg.querySelector('.a-sq-out-bloom');
    this._aSqInBloom = svg.querySelector('.a-sq-in-bloom');
    this._aSqOut = svg.querySelector('.a-sq-out');
    this._aSqIn = svg.querySelector('.a-sq-in');
    this._aMidDiamond = svg.querySelector('.a-mid-diamond');
    this._aKites = Array.from(svg.querySelectorAll('.a-kite'));
    this._aFacets = Array.from(svg.querySelectorAll('.a-facet'));
    this._aTicksGroup = svg.querySelector('.a-ticks');
    this._aTicks = [];
    for (let i = 0; i < 20; i++) {
      const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      this._aTicksGroup.appendChild(ln);
      this._aTicks.push(ln);
    }
    this._aStruts = Array.from(svg.querySelectorAll('.a-strut'));
    this._aNodeOutHalo = Array.from(svg.querySelectorAll('.a-node-out-halo circle'));
    this._aNodeOut = Array.from(svg.querySelectorAll('.a-node-out circle'));
    this._aNodeInHalo = Array.from(svg.querySelectorAll('.a-node-in-halo circle'));
    this._aNodeIn = Array.from(svg.querySelectorAll('.a-node-in circle'));
    this._aRuby = svg.querySelector('.a-ruby');
    this._aRubyAura = svg.querySelector('.a-ruby-aura');
    this._aRubyRing = svg.querySelector('.a-ruby-ring');
    this._aCore = svg.querySelector('.a-core');
    this._aGlint = svg.querySelector('.a-glint');
    // paint first frame immediately (t=0 anchor is fully static until 0.55s)
    this._updateAnchor(0);
    // Build deterministic 2D particle morph canvas (pelican -> both card borders match cut)
    this._buildMorphFX();
  }

  _updateAnchor(t) {
    // Hold the MC4 anchor rock-steady through t<=0.85s (transition overlap fade),
    // then gently retract / spin into the 3D hypercube fly-through.
    const starA = 1 - smoothstep(0.88, 1.56, t);
    if (!this.anchorSvg) return;
    this.anchorSvg.style.opacity = starA.toFixed(4);
    this.anchorSvg.style.visibility = starA > 0.002 ? 'visible' : 'hidden';
    if (starA <= 0.002) return;
    const retract = 1 - smoothstep(0.88, 1.50, t);
    const reach = ANCHOR.ray * retract;
    const waist = ANCHOR.waist * (0.3 + 0.7 * retract);
    // 0..0.38s exact anchor values; 0.38..0.64s subtle breathing; afterwards rays retract
    const breath = 1 + 0.004 * Math.sin((t - 0.38) * 5.2) * smoothstep(0.38, 0.56, t);
    this._aHEl.setAttribute('points', rayPolygon('h', reach * breath, waist));
    this._aVEl.setAttribute('points', rayPolygon('v', reach * breath, waist));
    this._aHElGlow.setAttribute('points', rayPolygon('h', reach * breath, waist * 4.4, 0.10));
    this._aVElGlow.setAttribute('points', rayPolygon('v', reach * breath, waist * 4.4, 0.10));
    this._aHElGlow.setAttribute('opacity', (0.9 * retract).toFixed(3));
    this._aVElGlow.setAttribute('opacity', (0.9 * retract).toFixed(3));
    const dLen = ANCHOR.diag * retract * breath;
    this._aDiag1.setAttribute('transform', `rotate(45) scale(${dLen.toFixed(1)} ${(1.5 * (0.35 + 0.65 * retract)).toFixed(2)})`);
    this._aDiag2.setAttribute('transform', `rotate(-45) scale(${dLen.toFixed(1)} ${(1.5 * (0.35 + 0.65 * retract)).toFixed(2)})`);
    this._aDiagGroup.setAttribute('opacity', (0.56 * (0.35 + 0.65 * retract)).toFixed(3));
    const corePulse = 1 + 0.02 * Math.sin((t - 0.38) * 6.4) * smoothstep(0.38, 0.56, t);
    const rubyR = ANCHOR.ruby * (0.35 + 0.65 * retract) * corePulse;
    this._aRuby.setAttribute('r', rubyR.toFixed(2));
    this._aRubyRing.setAttribute('r', (rubyR * 0.9).toFixed(2));
    this._aRubyRing.setAttribute('opacity', (0.55 * retract).toFixed(3));
    this._aRubyAura.setAttribute('r', (rubyR * 2.4).toFixed(2));
    this._aCore.setAttribute('r', (4.2 * retract * corePulse).toFixed(2));
    this._aGlint.setAttribute('opacity', (0.9 * retract).toFixed(3));
    this._aHalo.setAttribute('r', (165 * (0.42 + 0.58 * retract)).toFixed(1));

    // nested tesseract diamonds: 280 (outer, 45deg at anchor) / 140 (inner), corners joined + prism facets + ticks
    const th = anchorTheta(t, false) * DS_DEG;
    const ho = ANCHOR.outer * 0.5;
    const hi = ANCHOR.inner * 0.5;
    const makeRot = (ang, h) => {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      return [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => [x * c - y * s, x * s + y * c]);
    };
    const oc = makeRot(th, ho);
    const ic = makeRot(th, hi);
    const echoDrift = 0.032 + 0.012 * Math.sin(t * 2.6);
    const echoGold = makeRot(th + echoDrift, ho * 1.045);
    const echoCyan = makeRot(th - echoDrift * 1.15, ho * 0.955);
    const midPts = [0, 1, 2, 3].map((i) => {
      const j = (i + 1) % 4;
      return [(oc[i][0] + oc[j][0]) * 0.5, (oc[i][1] + oc[j][1]) * 0.5];
    });
    const fmt = (pt) => `${pt[0].toFixed(2)},${pt[1].toFixed(2)}`;
    const ocPts = oc.map(fmt).join(' ');
    const icPts = ic.map(fmt).join(' ');
    this._aSqOut.setAttribute('points', ocPts);
    this._aSqOutBloom.setAttribute('points', ocPts);
    this._aSqIn.setAttribute('points', icPts);
    this._aSqInBloom.setAttribute('points', icPts);
    this._aEchoGold.setAttribute('points', echoGold.map(fmt).join(' '));
    this._aEchoCyan.setAttribute('points', echoCyan.map(fmt).join(' '));
    this._aMidDiamond.setAttribute('points', midPts.map(fmt).join(' '));

    const rInner = Math.max(2, rubyR * 0.95);
    for (let i = 0; i < 4; i++) {
      const ln = this._aStruts[i];
      if (ln) {
        ln.setAttribute('x1', oc[i][0].toFixed(2));
        ln.setAttribute('y1', oc[i][1].toFixed(2));
        ln.setAttribute('x2', ic[i][0].toFixed(2));
        ln.setAttribute('y2', ic[i][1].toFixed(2));
      }
      // Internal prism kite rays connecting inner vertices to the ruby edge
      const kt = this._aKites[i];
      if (kt) {
        const len = Math.hypot(ic[i][0], ic[i][1]) || 1;
        kt.setAttribute('x1', ic[i][0].toFixed(2));
        kt.setAttribute('y1', ic[i][1].toFixed(2));
        kt.setAttribute('x2', ((ic[i][0] / len) * rInner).toFixed(2));
        kt.setAttribute('y2', ((ic[i][1] / len) * rInner).toFixed(2));
      }
      // Delicate diagonal prism facets linking outer mid-edges to inner vertices
      const fc = this._aFacets[i];
      if (fc) {
        fc.setAttribute('x1', midPts[i][0].toFixed(2));
        fc.setAttribute('y1', midPts[i][1].toFixed(2));
        fc.setAttribute('x2', ic[i][0].toFixed(2));
        fc.setAttribute('y2', ic[i][1].toFixed(2));
      }
      for (const node of [this._aNodeOut[i], this._aNodeOutHalo[i]]) {
        if (node) {
          node.setAttribute('cx', oc[i][0].toFixed(2));
          node.setAttribute('cy', oc[i][1].toFixed(2));
        }
      }
      for (const node of [this._aNodeIn[i], this._aNodeInHalo[i]]) {
        if (node) {
          node.setAttribute('cx', ic[i][0].toFixed(2));
          node.setAttribute('cy', ic[i][1].toFixed(2));
        }
      }
      // 5 micro graduation ticks per outer diamond edge
      const p0 = oc[i];
      const p1 = oc[(i + 1) % 4];
      const ex = p1[0] - p0[0];
      const ey = p1[1] - p0[1];
      const elen = Math.hypot(ex, ey) || 1;
      // Outward perpendicular normal
      const nx = ey / elen;
      const ny = -ex / elen;
      for (let k = 0; k < 5; k++) {
        const tk = this._aTicks[i * 5 + k];
        if (!tk) continue;
        const frac = (k + 1) / 6;
        const bx = p0[0] + ex * frac;
        const by = p0[1] + ey * frac;
        const tLen = k === 2 ? 9.5 : 5.2;
        tk.setAttribute('x1', (bx - nx * 2.5).toFixed(2));
        tk.setAttribute('y1', (by - ny * 2.5).toFixed(2));
        tk.setAttribute('x2', (bx + nx * tLen).toFixed(2));
        tk.setAttribute('y2', (by + ny * tLen).toFixed(2));
      }
    }
    const sqOp = 1 - smoothstep(0.70, 1.25, t);
    this._aTess.setAttribute('opacity', sqOp.toFixed(3));
  }

  // -------------------------------------------------------------------------
  // Deterministic 2D Canvas particle morph: pelican -> BOTH card borders (Match Cut)
  // -------------------------------------------------------------------------
  _buildMorphFX() {
    const cv = document.createElement('canvas');
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    cv.width = 1920 * dpr;
    cv.height = 1080 * dpr;
    cv.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px;pointer-events:none;z-index:9;';
    this.root.appendChild(cv);
    this.morphCanvas = cv;
    this.morphCtx = cv.getContext('2d');
    this._morphDpr = dpr;

    const rand = mulberry32(2026145);
    const total = 920;
    const parts = new Array(total);
    for (let i = 0; i < total; i++) {
      const card = i < total / 2 ? 0 : 1;
      const localIdx = card === 0 ? i : i - total / 2;
      const half = total / 2;
      const u = ((localIdx / half) + (rand() - 0.5) * 0.0018 + 1) % 1;

      // Pelican elliptical silhouette + sweeping wingtip wisps
      const isWing = rand() < 0.42;
      const ang = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.58);
      const ox = isWing
        ? (rand() < 0.5 ? -1 : 1) * (46 + rand() * 145)
        : Math.cos(ang) * rad * 102;
      const oy = isWing
        ? -24 + (rand() - 0.42) * 86 - Math.abs(ox) * 0.14
        : Math.sin(ang) * rad * 76;

      // Graceful swirling cubic-Bezier arc controls
      const swirlSign = (card === 0 ? -1 : 1) * (0.55 + rand() * 0.85);
      const c1x = (rand() - 0.5) * 180 + swirlSign * 140;
      const c1y = -80 - rand() * 210 + (rand() - 0.5) * 90;
      const c2x = (rand() - 0.5) * 140 - swirlSign * 90;
      const c2y = (rand() - 0.5) * 170;

      const cPick = rand();
      const hue = cPick < 0.13 ? 'white' : (cPick < 0.62 ? 'gold' : 'cyan');
      parts[i] = {
        card,
        u,
        ox,
        oy,
        c1x,
        c1y,
        c2x,
        c2y,
        stagger: rand() * 0.28,
        driftX: (rand() - 0.5) * 58,
        driftY: -22 + (rand() - 0.5) * 54,
        size: 1.25 + Math.pow(rand(), 1.6) * 2.55,
        hue,
        twPhase: rand() * Math.PI * 2,
        twFreq: 2.0 + rand() * 3.8,
      };
    }
    this._morphParticles = parts;
  }

  _morphPelicanOrigin() {
    const tRef = 8.95;
    const cam = sampleTrack(CAM_KEYS, tRef);
    const cue = sampleTrack(PELICAN_CUES, tRef);
    let xc = cue.xc;
    let yc = cue.yc;
    let zc = cue.zc;
    if (this._portrait) {
      xc *= 0.16;
      yc -= 2.15;
      zc += 1.0;
    }
    const aspect = (this.ctx.width || 1920) / Math.max(1, this.ctx.height || 1080);
    const tanHalf = Math.tan((cam.fov * DS_DEG) * 0.5);
    const ndcX = xc / (Math.max(1, zc) * tanHalf * aspect);
    const ndcY = yc / (Math.max(1, zc) * tanHalf);
    return {
      x: (ndcX * 0.5 + 0.5) * 1920,
      y: (0.5 - ndcY * 0.5) * 1080,
    };
  }

  _updateMorphFX(t, fu, animT = t) {
    const g = this.morphCtx;
    if (!g || !this.morphCanvas) return;
    const dpr = this._morphDpr || 1;
    if (t < 8.45) {
      this.morphCanvas.style.display = 'none';
      return;
    }
    this.morphCanvas.style.display = 'block';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, 1920, 1080);
    g.globalCompositeOperation = 'lighter';

    const slideY = (1 - fu) * 26;
    const rects = this._portrait
      ? [
          { x: 692, y: 448 + slideY, w: 256, h: 352, r: 6 },
          { x: 972, y: 448 + slideY, w: 256, h: 352, r: 6 },
        ]
      : [
          { x: 622, y: 187.5 + slideY, w: 536, h: 737, r: 6 },
          { x: 1202, y: 187.5 + slideY, w: 536, h: 737, r: 6 },
        ];

    const origin = this._morphPelicanOrigin();
    const oScale = this._portrait ? 0.55 : 1.0;

    // Luminous border outline tracing in as particles lock onto both cards (9.65..10.45s) — breathes continuously after end!
    const borderReveal = smootherstep(9.65, 10.45, t);
    const ambientPulse = 0.56 + 0.16 * Math.sin(animT * 2.1);
    if (borderReveal > 0.01) {
      for (let c = 0; c < 2; c++) {
        const rc = rects[c];
        g.save();
        roundRectPath(g, rc.x, rc.y, rc.w, rc.h, rc.r);
        g.strokeStyle = c === 0
          ? `rgba(255,214,126,${(borderReveal * ambientPulse * 0.42).toFixed(3)})`
          : `rgba(116,232,255,${(borderReveal * ambientPulse * 0.36).toFixed(3)})`;
        g.lineWidth = 4.2;
        g.stroke();
        g.strokeStyle = `rgba(255,244,214,${(borderReveal * ambientPulse * 0.62).toFixed(3)})`;
        g.lineWidth = 1.2;
        g.stroke();
        g.restore();
      }
    }

    const bez = (p0, p1, p2, p3, s) => {
      const m = 1 - s;
      return m * m * m * p0 + 3 * m * m * s * p1 + 3 * m * s * s * p2 + s * s * s * p3;
    };

    const parts = this._morphParticles;
    const isSettled = t > 10.55;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      // Phase 1: Dissolve off pelican silhouette (8.50..9.45s)
      const disU = clamp((t - (8.50 + p.stagger * 0.72)) / 0.65, 0, 1);
      if (disU <= 0) continue;

      // Phase 2: Stream in curved Bezier arcs to BOTH card borders (8.95..10.25s)
      const flyU = smootherstep(8.95 + p.stagger * 0.68, 10.08 + p.stagger * 0.52, t);
      const rc = rects[p.card];
      const dst = pointOnRoundedRect(rc.x, rc.y, rc.w, rc.h, rc.r, p.u);

      const sx = origin.x + (p.ox + p.driftX * disU) * oScale;
      const sy = origin.y + (p.oy + p.driftY * disU) * oScale;

      let px;
      let py;
      let alpha;
      let rad = p.size;

      if (flyU <= 0.001) {
        // Hovering dissolved fireflies
        px = sx + Math.sin(t * 2.4 + p.twPhase) * 6;
        py = sy + Math.cos(t * 2.1 + p.twPhase) * 5;
        alpha = smoothstep(0.0, 0.25, disU) * (0.72 + 0.28 * Math.sin(t * p.twFreq + p.twPhase));
        rad *= 0.85 + 0.35 * disU;
      } else if (flyU < 0.999) {
        // Curved Bezier flight with subtle glowing comet tail
        const c1x = sx + p.c1x * oScale;
        const c1y = sy + p.c1y * oScale;
        const c2x = dst.x + p.c2x * oScale;
        const c2y = dst.y + p.c2y * oScale;
        px = bez(sx, c1x, c2x, dst.x, flyU);
        py = bez(sy, c1y, c2y, dst.y, flyU);
        alpha = (0.78 + 0.22 * Math.sin(flyU * Math.PI)) * (0.75 + 0.25 * Math.sin(t * p.twFreq + p.twPhase));
        rad *= 0.92 + 0.45 * Math.sin(flyU * Math.PI);

        // 2-step trailing comet echo while streaking fast across frame
        for (let k = 1; k <= 2; k++) {
          const tu = Math.max(0, flyU - k * 0.042);
          const tx = bez(sx, c1x, c2x, dst.x, tu);
          const ty = bez(sy, c1y, c2y, dst.y, tu);
          const ta = alpha * (0.36 / k);
          g.fillStyle = p.hue === 'cyan'
            ? `rgba(116,232,255,${ta.toFixed(3)})`
            : `rgba(255,216,132,${ta.toFixed(3)})`;
          g.beginPath();
          g.arc(tx, ty, rad * (0.78 - k * 0.16), 0, Math.PI * 2);
          g.fill();
        }
      } else {
        // Locked gently onto the card border as a delicate twinkling ambient rim shimmer (continuous motion!)
        const settleFade = 1 - smoothstep(10.35, 11.4, t);
        const tw = 0.5 + 0.5 * Math.sin(animT * p.twFreq + p.twPhase);
        const driftU = (p.u + ((animT - 10.4) * (p.card === 0 ? 0.014 : -0.013))) % 1;
        const dstAnim = pointOnRoundedRect(rc.x, rc.y, rc.w, rc.h, rc.r, driftU < 0 ? driftU + 1 : driftU);
        px = (isSettled ? dstAnim.x : dst.x) + (isSettled ? dstAnim.nx : dst.nx) * (tw - 0.5) * 1.6;
        py = (isSettled ? dstAnim.y : dst.y) + (isSettled ? dstAnim.ny : dst.ny) * (tw - 0.5) * 1.6;
        alpha = lerp(0.24 + 0.52 * tw * tw, 0.85, settleFade);
        if (isSettled && (i % 3 !== 0) && tw < 0.62) continue;
        rad *= lerp(0.72, 0.95, settleFade);
      }

      if (alpha < 0.02) continue;
      if (p.hue === 'white') {
        g.fillStyle = `rgba(255,253,245,${Math.min(1, alpha).toFixed(3)})`;
      } else if (p.hue === 'gold') {
        g.fillStyle = `rgba(255,214,128,${Math.min(1, alpha * 0.95).toFixed(3)})`;
      } else {
        g.fillStyle = `rgba(116,234,255,${Math.min(1, alpha * 0.92).toFixed(3)})`;
      }
      g.beginPath();
      g.arc(px, py, rad, 0, Math.PI * 2);
      g.fill();

      // Subtle soft halo on brighter particles
      if (rad > 2.2 && alpha > 0.35) {
        g.fillStyle = p.hue === 'cyan'
          ? `rgba(100,224,255,${(alpha * 0.22).toFixed(3)})`
          : `rgba(255,216,128,${(alpha * 0.22).toFixed(3)})`;
        g.beginPath();
        g.arc(px, py, rad * 2.4, 0, Math.PI * 2);
        g.fill();
      }
    }

    // Chasing luminous sparks racing around both borders continuously during lock-in and after film ends!
    if (t >= 9.55) {
      const chaseEnv = lerp(0.68, 1.0, smoothstep(9.55, 10.05, t) * (1 - smoothstep(10.65, 11.4, t)));
      for (let c = 0; c < 2; c++) {
        const rc = rects[c];
        const baseU = ((animT - 9.55) * (c === 0 ? 0.24 : -0.22) + c * 0.25) % 1;
        for (let m = 0; m < 2; m++) {
          const headU = baseU + m * 0.5;
          for (let s = 0; s < 14; s++) {
            const su = headU - (c === 0 ? 1 : -1) * s * 0.0055;
            const pt = pointOnRoundedRect(rc.x, rc.y, rc.w, rc.h, rc.r, su);
            const f = Math.pow(1 - s / 14, 1.8) * chaseEnv;
            g.fillStyle = s === 0
              ? `rgba(255,255,255,${Math.min(1, f * 0.98).toFixed(3)})`
              : (c === 0
                  ? `rgba(255,214,126,${(f * 0.65).toFixed(3)})`
                  : `rgba(116,236,255,${(f * 0.65).toFixed(3)})`);
            g.beginPath();
            g.arc(pt.x, pt.y, (s === 0 ? 4.4 : 2.8 * (1 - s / 18)), 0, Math.PI * 2);
            g.fill();
          }
        }
      }
    }
    g.globalCompositeOperation = 'source-over';
  }


  _buildDOM() {
    const style = document.createElement('style');
    style.textContent = `
      .agi-root, .agi-root * { box-sizing: border-box; }
      .agi-vision {
        position: absolute; left: 960px; top: 96px; width: 780px; height: auto;
        transform: translateX(-50%);
        display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 8px;
        text-align: center; opacity: 0; pointer-events: none;
      }
      .agi-hero-title { width: 100%; display: flex; justify-content: center; }
      .agi-odo-wrap { position: relative; display: flex; justify-content: center; align-items: center; }
      .agi-sr-only {
        position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
        overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
      }
      .agi-hero-sub { margin: 2px 0 0; width: 100%; display: flex; justify-content: center; opacity: 0.88; }

      .agi-finale {
        position: absolute; left: 0; top: 0; width: 1920px; height: 1080px;
        opacity: 0; pointer-events: none; font-family: ${FONT_SANS};
      }
      .agi-left {
        position: absolute; left: 110px; top: 116px; width: 412px; height: 830px;
        display: flex; flex-direction: column; justify-content: center; gap: 14px; pointer-events: none;
      }
      .agi-kicker {
        font-size: 16px; font-weight: 700; letter-spacing: .24em; color: #F0CB7C;
        text-shadow: 0 2px 10px rgba(10,25,47,.8);
      }
      .agi-bigtitle { width: 100%; }
      .agi-summary {
        padding: 14px 18px; border-radius: 16px;
        background: rgba(11,22,42,.66); border: 1px solid rgba(140,200,255,.2);
        color: #D7E7FF; font-variant-numeric: tabular-nums;
        text-shadow: 0 1px 6px rgba(10,25,47,.7);
        display: flex; flex-direction: column; gap: 5px; align-items: flex-start;
      }
      .agi-summary-l1 { font-size: 16px; color: #A9C4E8; }
      .agi-summary-total { font-size: 42px; font-weight: 800; color: #FFD88A; line-height: 1.15; }
      .agi-summary-cost { font-size: 16px; color: #E6F0FF; font-weight: 600; margin-top: 2px; }
      .agi-tabs { display: flex; flex-direction: column; gap: 10px; margin-top: 4px; }
      .agi-tab {
        height: 54px; width: 100%; border-radius: 14px; cursor: pointer;
        padding: 0 18px; display: flex; align-items: center; justify-content: space-between;
        background: linear-gradient(135deg, rgba(14,26,50,.86), rgba(7,13,28,.8));
        border: 1.5px solid rgba(130,190,255,.22); color: #D6E6FF;
        font: 600 19px ${FONT_SANS}; text-align: left;
        transition: border-color .2s, box-shadow .2s;
        pointer-events: auto;
      }
      .agi-tab:hover { border-color: rgba(255,208,120,.55); }
      .agi-tab.is-active {
        border-color: #F2C572; color: #FFF1D2;
        background: linear-gradient(135deg, rgba(62,46,20,.8), rgba(20,26,44,.9));
        box-shadow: 0 0 24px rgba(242,197,114,.2);
      }
      .agi-tab-num { color: #F2C572; font-weight: 800; margin-right: 8px; }
      .agi-btn {
        height: 54px; width: 100%; border-radius: 14px; cursor: pointer;
        font: 700 19px ${FONT_SANS}; letter-spacing: .01em;
        border: 1px solid rgba(255,214,130,.65); color: #131D33;
        background: linear-gradient(135deg, #FFE4A8, #F0B955);
        box-shadow: 0 10px 28px rgba(240,185,85,.22);
        transition: transform .18s, filter .18s;
        pointer-events: auto;
      }
      .agi-btn:hover { transform: translateY(-2px); filter: brightness(1.06); }
      .agi-btn:active { transform: translateY(0); }
      .agi-quick { display: flex; gap: 10px; }
      .agi-quick .agi-btn {
        height: 48px; font-size: 15.5px; color: #D9F4FF; padding: 0 8px;
        background: linear-gradient(135deg, rgba(24,54,86,.88), rgba(14,32,58,.88));
        border: 1.5px solid rgba(89,227,255,.42); box-shadow: none;
        white-space: nowrap;
      }
      .agi-quick .agi-btn:hover { border-color: #59E3FF; background: rgba(28,68,108,.95); }
      .agi-replay {
        height: 48px; font-size: 17px; font-weight: 600; color: #F2E6CB;
        background: rgba(18,30,54,.74); border: 1px solid rgba(216,178,106,.38);
        box-shadow: none;
      }
      .agi-replay:hover { background: rgba(36,48,76,.85); border-color: #D8B26A; }
      .agi-note {
        font-size: 15px; line-height: 1.4; color: rgba(206,224,248,.92); text-align: center;
        padding: 6px 10px;
      }
      .agi-stage {
        position: absolute; left: 548px; width: 1264px; top: 104px; height: 860px;
        display: flex; align-items: center; justify-content: center; gap: 44px;
        perspective: 1500px; pointer-events: none;
      }
      .agi-card {
        display: flex; flex-direction: column; align-items: center; gap: 12px;
        pointer-events: auto; cursor: pointer;
      }
      .agi-badge {
        width: 536px; height: 32px; display: flex; align-items: center; justify-content: space-between;
        padding: 0 4px; color: #E9D7AC; font: 600 16px ${FONT_SANS};
        letter-spacing: .04em; text-shadow: 0 2px 10px rgba(10,25,47,.85);
      }
      .agi-expand {
        height: 30px; padding: 0 12px; border-radius: 8px; cursor: pointer;
        background: rgba(14,26,48,.8); color: #9FDCFF; font: 500 14px ${FONT_SANS};
        border: 1px solid rgba(89,227,255,.35); pointer-events: auto;
      }
      .agi-expand:hover { border-color: #59E3FF; background: rgba(24,52,86,.9); }
      .agi-frame {
        width: 536px; height: 737px; border-radius: 6px; overflow: hidden;
        background: #070D1C; position: relative;
        outline: 1px solid rgba(232,198,128,.65);
        box-shadow: 0 0 0 5px rgba(15,23,40,.96), 0 0 0 6.5px rgba(192,154,82,.48), 0 28px 64px rgba(0,0,0,.55);
        transition: box-shadow .3s, outline .3s;
      }
      .agi-frame canvas { width: 100%; height: 100%; display: block; }
      .agi-card.is-selected .agi-frame {
        outline: 2px solid #FFD88A;
        box-shadow: 0 0 0 5px rgba(24,32,52,.96), 0 0 0 7px rgba(240,197,114,.8), 0 0 46px rgba(242,197,114,.24), 0 32px 72px rgba(0,0,0,.62);
      }
      .agi-lightbox {
        position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; z-index: 40; display: none;
        align-items: center; justify-content: center; gap: 48px;
        background: rgba(3,7,16,.88); backdrop-filter: blur(12px);
        pointer-events: auto; font-family: ${FONT_SANS};
      }
      .agi-lightbox.is-open { display: flex; }
      .agi-lb-poster {
        height: 940px; width: 683px; border-radius: 6px;
        outline: 2px solid rgba(240,200,120,.8);
      }
      .agi-lb-panel { width: 460px; display: flex; flex-direction: column; gap: 20px; }
      .agi-lb-title { font-size: 38px; font-weight: 800; color: #F8EED9; line-height: 1.2; }
      .agi-lb-desc { font-size: 19px; line-height: 1.6; color: #B9CFE9; }
      .agi-lb-close {
        height: 54px; font-size: 18px; color: #E8DCC0;
        background: rgba(20,34,60,.8); border: 1px solid rgba(216,178,106,.4); box-shadow: none;
      }

      /* 9:16 portrait crop: keep everything inside visible center band x in [656,1264], y in [200,915] */
      #stage.is-portrait .agi-vision { left: 960px; top: 208px; width: 520px; }
      #stage.is-portrait .agi-odo-wrap { margin-top: 20px; }
      #stage.is-portrait .agi-left {
        left: 676px; top: 204px; width: 568px; height: auto;
        gap: 8px; justify-content: flex-start; align-items: center;
      }
      #stage.is-portrait .agi-kicker { font-size: 14px; }
      #stage.is-portrait .agi-summary,
      #stage.is-portrait .agi-tabs,
      #stage.is-portrait .agi-primary,
      #stage.is-portrait .agi-note { display: none; }
      #stage.is-portrait .agi-bigtitle .bi-zh { font-size: 36px !important; }
      #stage.is-portrait .agi-bigtitle .bi-en { font-size: 15px !important; }
      #stage.is-portrait .agi-quick { width: 100%; gap: 10px; }
      #stage.is-portrait .agi-quick .agi-btn { width: auto; flex: 1; height: 44px; font-size: 16px; }
      #stage.is-portrait .agi-replay { width: 100%; height: 40px; font-size: 15px; }
      #stage.is-portrait .agi-stage {
        left: 656px; width: 608px; top: 412px; height: 440px;
        gap: 24px; align-items: flex-start;
      }
      #stage.is-portrait .agi-card { gap: 8px; }
      #stage.is-portrait .agi-badge { width: 256px; height: 28px; font-size: 14px; justify-content: center; }
      #stage.is-portrait .agi-expand { display: none; }
      #stage.is-portrait .agi-frame { width: 256px; height: 352px; }
    `;
    this.root.appendChild(style);
    this._styleEl = style;

    const wrap = document.createElement('div');
    wrap.className = 'agi-root';
    wrap.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    this.root.appendChild(wrap);
    this._wrap = wrap;

    // Part A center hero block inside safe zone x in [700,1220], y in [200,915]
    const vision = document.createElement('div');
    vision.className = 'agi-vision';
    const heroTitle = document.createElement('div');
    heroTitle.className = 'agi-hero-title';
    const odoWrap = document.createElement('div');
    odoWrap.className = 'agi-odo-wrap';
    const heroSub = document.createElement('div');
    heroSub.className = 'agi-hero-sub';
    vision.append(heroTitle, odoWrap, heroSub);
    wrap.appendChild(vision);
    this.visionEl = vision;
    this.heroTitleEl = heroTitle;
    this.heroSubEl = heroSub;

    this.odo = createOdometer({
      parent: odoWrap,
      value: 0,
      fontSize: 112,
      color: '#FFF3D4',
      glow: 'rgba(255,196,96,0.32)',
      format: (v) => this.lang === 'zh' ? `${v.toFixed(1)}亿` : `${v.toFixed(2)}B`,
      ctx: this.ctx,
    });
    // Semantic screen-reader / DOM mirror kept synced while the flat HTML odometer yields to the 3D monument
    this.odoSemanticEl = document.createElement('span');
    this.odoSemanticEl.className = 'agi-sr-only';
    odoWrap.appendChild(this.odoSemanticEl);
    this.odoWrapEl = odoWrap;

    // Single concise label directly beneath the 3D API official list-price estimate sculpture
    const costNote = document.createElement('div');
    costNote.className = 'agi-cost-note';
    costNote.style.cssText = [
      'position:absolute', 'left:0', 'top:0', 'transform:translate(-50%,0)',
      'font-family:"Inter","SF Pro Display",-apple-system,"PingFang SC","Noto Sans SC",sans-serif',
      'font-size:21px', 'font-weight:600', 'letter-spacing:0.10em',
      'color:rgba(255,234,186,0.92)', 'white-space:nowrap', 'pointer-events:none',
      'text-shadow:0 2px 10px rgba(4,10,24,0.95), 0 0 18px rgba(255,190,96,0.28)',
      'opacity:0', 'visibility:hidden', 'z-index:6',
    ].join(';');
    wrap.appendChild(costNote);
    this.costNoteEl = costNote;

    // Finale gallery layer
    const finale = document.createElement('div');
    finale.className = 'agi-finale';
    wrap.appendChild(finale);
    this.finaleLayer = finale;

    const left = document.createElement('div');
    left.className = 'agi-left';
    finale.appendChild(left);

    const kicker = document.createElement('div');
    kicker.className = 'agi-kicker';
    kicker.textContent = 'TOKEN YEARBOOK 2026';
    const bigtitle = document.createElement('div');
    bigtitle.className = 'agi-bigtitle';
    this.bigtitleEl = bigtitle;

    const summary = document.createElement('div');
    summary.className = 'agi-summary';
    this.summaryL1El = document.createElement('div');
    this.summaryL1El.className = 'agi-summary-l1';
    this.summaryTotalEl = document.createElement('div');
    this.summaryTotalEl.className = 'agi-summary-total';
    this.summaryCostEl = document.createElement('div');
    this.summaryCostEl.className = 'agi-summary-cost';
    summary.append(this.summaryL1El, this.summaryTotalEl, this.summaryCostEl);
    left.append(kicker, bigtitle, summary);

    const tabs = document.createElement('div');
    tabs.className = 'agi-tabs';
    this.tabBtns = {};
    for (const kind of ['receipt', 'starmap']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'agi-tab hud-interactive';
      btn.addEventListener('click', () => this.selectPoster(kind));
      tabs.appendChild(btn);
      this.tabBtns[kind] = btn;
    }
    left.appendChild(tabs);

    this.primaryBtn = document.createElement('button');
    this.primaryBtn.type = 'button';
    this.primaryBtn.className = 'agi-btn agi-primary hud-interactive';
    this.primaryBtn.addEventListener('click', () => this._downloadPoster(this.selectedPoster));
    left.appendChild(this.primaryBtn);

    const quick = document.createElement('div');
    quick.className = 'agi-quick';
    this.quickBtns = {};
    for (const kind of ['receipt', 'starmap']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'agi-btn hud-interactive';
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this._downloadPoster(kind);
      });
      quick.appendChild(b);
      this.quickBtns[kind] = b;
    }
    left.appendChild(quick);

    this.replayBtn = document.createElement('button');
    this.replayBtn.type = 'button';
    this.replayBtn.className = 'agi-replay film-replay-btn hud-interactive';
    this.replayBtn.addEventListener('click', () => {
      this.closeLightbox();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('film:replay'));
      }
    });
    left.appendChild(this.replayBtn);

    this.noteEl = document.createElement('div');
    this.noteEl.className = 'agi-note';
    left.appendChild(this.noteEl);

    const stage = document.createElement('div');
    stage.className = 'agi-stage';
    finale.appendChild(stage);
    this.posterCanvases = {};
    this.cardEls = {};
    this.badgeTextEls = {};
    this.expandBtns = {};
    for (const kind of ['receipt', 'starmap']) {
      const card = document.createElement('div');
      card.className = 'agi-card';
      const badge = document.createElement('div');
      badge.className = 'agi-badge';
      const bt = document.createElement('span');
      const ex = document.createElement('button');
      ex.type = 'button';
      ex.className = 'agi-expand hud-interactive';
      ex.textContent = '放大';
      ex.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.openLightbox(kind);
      });
      badge.append(bt, ex);
      const frame = document.createElement('div');
      frame.className = 'agi-frame';
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      frame.appendChild(canvas);
      card.append(badge, frame);
      card.addEventListener('click', () => this.selectPoster(kind));
      card.addEventListener('dblclick', () => this.openLightbox(kind));
      stage.appendChild(card);
      this.posterCanvases[kind] = canvas;
      this.cardEls[kind] = card;
      this.badgeTextEls[kind] = bt;
      this.expandBtns[kind] = ex;
    }

    const lb = document.createElement('div');
    lb.className = 'agi-lightbox';
    lb.addEventListener('click', (ev) => {
      if (ev.target === lb) this.closeLightbox();
    });
    const lbCanvas = document.createElement('canvas');
    lbCanvas.width = W;
    lbCanvas.height = H;
    lbCanvas.className = 'agi-lb-poster';
    const lbPanel = document.createElement('div');
    lbPanel.className = 'agi-lb-panel';
    this.lbTitleEl = document.createElement('div');
    this.lbTitleEl.className = 'agi-lb-title';
    this.lbDescEl = document.createElement('div');
    this.lbDescEl.className = 'agi-lb-desc';
    const lbDl = document.createElement('button');
    lbDl.type = 'button';
    lbDl.className = 'agi-btn hud-interactive';
    this.lbDlBtn = lbDl;
    lbDl.addEventListener('click', () => this._downloadPoster(this._lightboxKind));
    this.lbCloseBtn = document.createElement('button');
    this.lbCloseBtn.type = 'button';
    this.lbCloseBtn.className = 'agi-lb-close agi-btn hud-interactive';
    this.lbCloseBtn.addEventListener('click', () => this.closeLightbox());
    lbPanel.append(this.lbTitleEl, this.lbDescEl, lbDl, this.lbCloseBtn);
    lb.append(lbCanvas, lbPanel);
    wrap.appendChild(lb);
    this.lightboxEl = lb;
    this.lbCanvas = lbCanvas;
  }

  _applyCurrencyLabels() {
    const currency = (this.ctx.currency || 'CNY') === 'USD' ? 'USD' : 'CNY';
    const sym = currency === 'USD' ? '$' : '¥';
    const zh = this.lang !== 'en';
    const curName = currency === 'USD' ? 'USD $' : 'CNY ¥';
    if (this.primaryBtn) {
      const label = this.selectedPoster === 'starmap'
        ? (zh ? `导出星图 PNG（${sym}）` : `Star Map PNG（${sym}）`)
        : (zh ? `导出总账单 PNG（${sym}）` : `Receipt PNG（${sym}）`);
      setText(this.primaryBtn, label);
    }
    if (this.quickBtns) {
      setText(this.quickBtns.receipt, zh ? `导出总账单 PNG（${sym}）` : `Receipt PNG（${sym}）`);
      setText(this.quickBtns.starmap, zh ? `导出星图 PNG（${sym}）` : `Star Map PNG（${sym}）`);
    }
    if (this.lbDlBtn) setText(this.lbDlBtn, zh ? `下载 PNG（${sym}）` : `Download PNG (${sym})`);
    if (this.summaryCostEl) {
      const billing = this.ctx.billing || BILLING_FALLBACK;
      const av = billing.apiValue || BILLING_FALLBACK.apiValue;
      const valStr = currency === 'USD'
        ? '$' + Math.round(av.totalUsd).toLocaleString('en-US')
        : '¥' + Math.round(av.totalCny).toLocaleString('en-US');
      setText(
        this.summaryCostEl,
        zh ? `API 官方标价折算 · 估算 ${valStr}（${curName}）` : `API Official List Price · Est. ${valStr} (${curName})`,
      );
    }
    if (this.costNoteEl) {
      setText(this.costNoteEl, zh ? 'API 官方标价折算 · 估算' : 'API Official List Price · Est.');
    }
    if (this.heroCost) {
      this.heroCost.setText(this._heroCostText(currency));
    }
  }

  _applyTexts() {
    const zh = this.lang !== 'en';
    const data = this.ctx.data || {};
    const s = data.summary || {};
    const fmt = (n) => (this.ctx.formatToken ? this.ctx.formatToken(n, this.lang) : formatTokenLocal(n, this.lang));

    const bi = this.ctx.biStack || biStackHTML;
    this.heroTitleEl.innerHTML = bi('AGI 未来', 'AGI HORIZON', { zhSize: 66, enSize: 22 });
    this.heroSubEl.innerHTML = bi('年度 Token 总量', 'ANNUAL TOKENS', { zhSize: 26, enSize: 15 });
    this.bigtitleEl.innerHTML = bi('AGI 未来', 'AGI HORIZON', { zhSize: 52, enSize: 20 });

    setText(this.summaryL1El, zh ? '18 个来源合计 Token' : 'Total tokens across 18 sources');
    setText(this.summaryTotalEl, fmt(s.total ?? 0));
    setText(this.summaryL1El, zh ? `${s.source_count || 18} 个来源合计 Token` : `Total tokens across ${s.source_count || 18} sources`);
    setText(this.noteEl, zh ? '按当前语言与币种导出高清原图' : 'Exported in current language and currency');

    for (const kind of ['receipt', 'starmap']) {
      const btn = this.tabBtns?.[kind];
      if (btn) {
        btn.textContent = '';
        const wrapSpan = document.createElement('span');
        const numSpan = document.createElement('span');
        numSpan.className = 'agi-tab-num';
        numSpan.textContent = kind === 'receipt' ? '01' : '02';
        const txt = document.createElement('span');
        txt.textContent = zh
          ? (kind === 'receipt' ? '年度算力账单' : '年度算力星图')
          : (kind === 'receipt' ? 'Annual Compute Ledger' : 'Compute Star Map');
        wrapSpan.append(numSpan, txt);
        btn.appendChild(wrapSpan);
      }
      setText(this.badgeTextEls?.[kind], zh
        ? (kind === 'receipt' ? '年度算力账单' : '年度算力星图')
        : (kind === 'receipt' ? 'Annual Ledger' : 'Star Map'));
      setText(this.expandBtns?.[kind], zh ? '放大' : 'Expand');
    }
    setText(this.replayBtn, zh ? '重新播放' : 'Replay');
    setText(this.lbCloseBtn, zh ? '关闭预览 Esc' : 'Close Esc');
    this._applyCurrencyLabels();
    if (this._lightboxOpen) this._refreshLightbox();
  }

  _posterOpts() {
    return {
      currency: (this.ctx.currency || 'CNY') === 'USD' ? 'USD' : 'CNY',
      billing: this.ctx.billing || BILLING_FALLBACK,
    };
  }

  _drawPosterToCanvas(canvas, kind) {
    if (!canvas) return;
    const g = canvas.getContext('2d');
    const opts = this._posterOpts();
    if (kind === 'starmap') drawStarmapPoster(g, this.ctx.data, this.lang);
    else drawReceiptPoster(g, this.ctx.data, this.lang, opts);
  }

  _drawVisiblePosters(force = false) {
    if (!this.posterCanvases || !this.ctx.data) return;
    const cur = this._posterOpts().currency;
    if (!force && this._finaleDrawn && this._lastPosterLang === this.lang && this._lastPosterCurrency === cur) return;
    for (const kind of ['receipt', 'starmap']) {
      this._drawPosterToCanvas(this.posterCanvases[kind], kind);
    }
    this._lastPosterLang = this.lang;
    this._lastPosterCurrency = cur;
    this._finaleDrawn = true;
  }

  selectPoster(kind) {
    if (kind !== 'receipt' && kind !== 'starmap') return;
    this.selectedPoster = kind;
    for (const k of ['receipt', 'starmap']) {
      const active = k === kind;
      this.tabBtns?.[k]?.classList.toggle('is-active', active);
      this.cardEls?.[k]?.classList.toggle('is-selected', active);
    }
    this._applyCurrencyLabels();
  }

  exportPoster(kind) {
    return renderPosterDataURL(kind, this.ctx.data, this.lang, this._posterOpts());
  }

  _downloadPoster(kind) {
    if (typeof document === 'undefined') return;
    const url = this.exportPoster(kind);
    if (!url) return;
    const currency = this._posterOpts().currency.toLowerCase();
    const a = document.createElement('a');
    a.href = url;
    a.download = `token-yearbook-2026-${kind}-${this.lang}-${currency}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  openLightbox(kind) {
    if (kind !== 'receipt' && kind !== 'starmap') return;
    this._lightboxKind = kind;
    this._lightboxOpen = true;
    this.lightboxEl.classList.add('is-open');
    this._refreshLightbox();
  }

  closeLightbox() {
    this._lightboxOpen = false;
    this.lightboxEl?.classList.remove('is-open');
  }

  _refreshLightbox() {
    if (!this.lightboxEl || !this.ctx.data) return;
    const kind = this._lightboxKind;
    this._drawPosterToCanvas(this.lbCanvas, kind);
    const zh = this.lang !== 'en';
    setText(this.lbTitleEl, kind === 'receipt' ? (zh ? '年度算力账单' : 'Annual Compute Ledger') : (zh ? '年度算力星图' : 'Compute Star Map'));
    setText(
      this.lbDescEl,
      zh
        ? (kind === 'receipt' ? '核心年度指标与三大品牌家族色条，API 官方标价折算 · 估算（支持人民币/美元切换）。' : '十二个月星环与核心来源星团。')
        : (kind === 'receipt' ? 'Core annual metrics and top 3 model families with API Official List Price · Est. (CNY / USD toggle).' : 'Twelve monthly rings and core source constellations.'),
    );
    this._applyCurrencyLabels();
  }

  resize(w, h) {
    if (!this.camera) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx?.setSize(w, h);
  }

  setLang(lang) {
    this.lang = lang === 'en' ? 'en' : 'zh';
    if (this.heroMonument) this.heroMonument.setText(this._heroMonumentText());
    this._applyTexts();
    this._drawVisiblePosters(false);
  }

  triggerSolve() {}

  onPointerDown() {
    return false;
  }

  onKeyDown(key) {
    if (key === 'Escape' && this._lightboxOpen) {
      this.closeLightbox();
      return true;
    }
    return false;
  }

  _alignOdoStrips(str, p, settle, vDisp) {
    if (!this.odo?.el) return;
    const kids = this.odo.el.children;
    let intEnd = str.indexOf('.');
    if (intEnd < 0) intEnd = str.length;
    let intCount = 0;
    for (let i = 0; i < intEnd; i++) if (str[i] >= '0' && str[i] <= '9') intCount++;
    const blend = settle ? 1 : smoothstep(0.88, 1.0, p);
    let k = 0;
    let seenInt = 0;
    let fracExp = 1;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const node = kids[i];
      if (!node) break;
      if (ch >= '0' && ch <= '9') {
        let weight;
        if (i < intEnd) {
          weight = Math.pow(10, intCount - 1 - seenInt);
          seenInt++;
        } else {
          weight = Math.pow(10, -fracExp);
          fracExp++;
        }
        const strip = node.firstElementChild;
        if (strip) {
          const targetDigit = Number(ch);
          const raw = vDisp / weight;
          const fl = Math.floor(raw + 1e-9);
          const frac = raw - fl;
          const win = 0.18;
          const tf = frac > 1 - win ? (frac - (1 - win)) / win : 0;
          const sm = tf * tf * (3 - 2 * tf);
          const rollPos = (((fl % 10) + sm) % 10 + 10) % 10;
          const pos = blend >= 0.999 ? targetDigit : lerp(rollPos, targetDigit, blend);
          strip.style.transform = `translate3d(0, ${(-(pos + 10) * 1.12).toFixed(4)}em, 0)`;
        }
      } else {
        node.style.fontSize = ch === '.' ? '0.8em' : '0.62em';
        node.style.fontWeight = '800';
        node.style.paddingLeft = '0.04em';
        node.style.marginRight = ch === '.' ? '0' : '0.03em';
      }
    }
  }


  // Cube edge writer: 12 LineSegments from 8 local points.
  _writeCubeEdges(geo, pts) {
    const arr = geo.attributes.position.array;
    for (let e = 0; e < 12; e++) {
      const a = CUBE_EDGES[e][0] * 3;
      const b = CUBE_EDGES[e][1] * 3;
      const o = e * 6;
      arr[o] = pts[a];
      arr[o + 1] = pts[a + 1];
      arr[o + 2] = pts[a + 2];
      arr[o + 3] = pts[b];
      arr[o + 4] = pts[b + 1];
      arr[o + 5] = pts[b + 2];
    }
    geo.attributes.position.needsUpdate = true;
  }

  // Pelican cue → world centre, expressed in camera space so the flank slot stays composed while the camera orbits.
  _cueCenter(t, out, bob = true) {
    const cue = sampleTrack(PELICAN_CUES, t);
    let xc = cue.xc;
    let yc = cue.yc;
    let zc = cue.zc;
    if (this._portrait) {
      // 9:16 crop only shows logical x in [656,1264]: keep the whole rider + beak + both wheels inside it.
      xc *= 0.16;
      yc -= 2.15;
      zc += 1.0;
    }
    this._vRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this._vUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this._vFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    out.copy(this.camera.position).addScaledVector(this._vRight, xc).addScaledVector(this._vUp, yc).addScaledVector(this._vFwd, zc);
    if (bob) out.y += Math.sin(t * 1.35) * 0.10 * (1 - smoothstep(10.5, 12.0, t));
    return cue;
  }

  update(t, dt, state) {
    if (!this.scene) return;

    // Currency change syncs preview canvases, buttons and open lightbox immediately.
    const cur = (state?.currency || this.ctx.currency || 'CNY') === 'USD' ? 'USD' : 'CNY';
    if (cur !== this._lastPosterCurrency) {
      this._applyCurrencyLabels();
      this._drawVisiblePosters(true);
      if (this._lightboxOpen) this._refreshLightbox();
    }
    this._portrait = !!this.ctx.stageEl?.classList?.contains?.('is-portrait');

    const galleryU = smoothstep(9.25, 10.25, t);
    const dawnU = smoothstep(4.2, 5.62, t);
    const openU = 1 - galleryU;
    // Continuous ambient clock after film ends so stars, sky rays, floor grid, dust & card border lights keep moving!
    const animT = state?.ambientT ?? t;

    // ————————————————————— camera —————————————————————
    const cam = sampleTrack(CAM_KEYS, t);
    this.camera.position.set(cam.p[0], cam.p[1], cam.p[2]);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);
    if (Math.abs(cam.roll) > 1e-5) this.camera.rotateZ(cam.roll);
    this.camera.fov = cam.fov;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this._camFwd);
    const camQ = this.camera.quaternion;

    // ————————————————————— sky, sun, stars, floor —————————————————————
    this.skyDome.position.copy(this.camera.position);
    const sunElev = lerp(-0.055, 0.072, smootherstep(3.6, 8.2, t));
    this.skyMat.uniforms.uTime.value = animT;
    this.skyMat.uniforms.uDawn.value = dawnU * openU;
    this.skyMat.uniforms.uGallery.value = galleryU;
    this.skyMat.uniforms.uSunAz.value = -0.33;
    this.skyMat.uniforms.uSunElev.value = sunElev;
    this.skyMat.uniforms.uSunR.value = 0.054;

    this.starfield.rotation.y = animT * 0.008;
    this.starfield.rotation.x = Math.sin(animT * 0.03) * 0.02;
    if (this.starfield.material?.uniforms?.uScale) {
      this.starfield.material.uniforms.uScale.value = lerp(330, 150, galleryU);
    }

    this.floorMat.uniforms.uTime.value = animT;
    this.floorMat.uniforms.uDawn.value = dawnU * openU;
    this.floorMat.uniforms.uGallery.value = galleryU;
    this.floorMat.uniforms.uNet.value = smoothstep(5.4, 8.4, t) * openU;

    // ————————————————————— dawn layers (clouds, ridges, horizon bloom, armillary, ground star map) —————————————————————
    this.horizonGlowMat.uniforms.uTime.value = t;
    this.horizonGlowMat.uniforms.uOpacity.value = 0.82 * dawnU * openU;
    for (const c of this.cloudLayers) {
      c.mat.uniforms.uTime.value = t;
      c.mat.uniforms.uWarm.value = dawnU * openU;
      c.mat.uniforms.uOpacity.value = c.baseOp * smoothstep(3.2, 4.8, t) * openU * (0.5 + 0.5 * dawnU);
    }
    for (const r of this.ridgeLayers) {
      r.uniforms.uWarm.value = dawnU * openU;
      r.uniforms.uOpacity.value = 0.97 * smoothstep(3.0, 4.5, t) * openU;
    }
    this.armillary.visible = openU > 0.003;
    this.armillaryMat.opacity = 0.58 * smoothstep(4.2, 5.6, t) * openU * (0.62 + 0.38 * smoothstep(5.6, 7.6, t));
    this.armillary.rotation.z = t * 0.045;
    this.groundNetGroup.visible = openU > 0.003;
    const netFade = smoothstep(4.8, 7.2, t) * openU;
    this.groundNetMat.opacity = 0.52 * netFade * (0.55 + 0.45 * smoothstep(6.0, 8.2, t));
    this.groundNetPointMat.opacity = 0.85 * netFade;
    this.groundNetLines.rotation.z = -t * 0.020;

    // ————————————————————— MC4 anchor starburst + tesseract SVG —————————————————————
    this._updateAnchor(t);

    // ————————————————————— 4D hypercube (tesseract, dense push 0..4.46s) —————————————————————
    const tessOut = 1 - smoothstep(8.2, 9.4, t);
    const fade3D = smoothstep(0.90, 1.35, t);
    const tessVis = fade3D * tessOut;
    this.tesseractGroup.visible = tessVis > 0.003;
    this._qIdent = this._qIdent || new THREE.Quaternion();
    this._tessScale = this._tessScale || new THREE.Vector3();
    this._euler = this._euler || new THREE.Euler();

    const dC = this.camera.position.distanceTo(this._vTmpB.set(TESS_CENTER[0], TESS_CENTER[1], TESS_CENTER[2]));
    const gOp = 0.72 * smoothstep(16.0, 5.2, dC) * (1 - smoothstep(0.45, 1.45, dC)) * tessOut;
    this.gateGlow.visible = gOp > 0.004;
    if (this.gateGlow.visible) {
      const gNear = 1 - smoothstep(0.8, 12.0, dC);
      this.gateGlowMat.opacity = gOp;
      const gs = 1.8 + 3.0 * gNear;
      this.gateGlow.scale.set(gs, gs, 1);
      this.gateGlowMat.color.setRGB(1.0 + 0.34 * gNear, 0.88 + 0.14 * gNear, 0.64 + 0.24 * gNear);
    }
    if (this.gateFlare) {
      const fOp = 0.78 * smoothstep(18.0, 4.8, dC) * (1 - smoothstep(0.35, 1.25, dC)) * tessOut;
      this.gateFlare.visible = fOp > 0.004;
      if (this.gateFlare.visible) {
        const fNear = 1 - smoothstep(0.8, 12.0, dC);
        const fs = 3.2 + 5.6 * fNear;
        this.gateFlare.scale.set(fs, fs, 1);
        this.gateFlareMat.opacity = fOp;
        this.gateFlareMat.rotation = t * 0.26;
      }
    }

    if (this.tesseractGroup.visible) {
      const psi = Math.max(0, t - 0.92);
      const flat = 1 - smootherstep(0.92, 1.65, t); // 1 → cube collapses to two coplanar squares (matches SVG anchor)
      const th = anchorTheta(t, false) * DS_DEG + 0.62 * psi;

      // outer cube: camera-aligned spin + free tumble
      this._tqA.copy(camQ);
      this._tqTmp.setFromAxisAngle(this._tAxisZ, th);
      this._tqA.multiply(this._tqTmp);
      this._tqB.copy(this._tqA);
      this._tqTmp.setFromAxisAngle(this._tAxisX, 0.40 * psi);
      this._tqB.multiply(this._tqTmp);
      this._tqTmp.setFromAxisAngle(this._tAxisY, 0.27 * psi + 0.10 * Math.sin(psi * 1.7));
      this._tqB.multiply(this._tqTmp);
      // inner cube: counter-rotating
      this._tqC.copy(camQ);
      this._tqTmp.setFromAxisAngle(this._tAxisZ, th - 1.30 * psi);
      this._tqC.multiply(this._tqTmp);
      this._tqTmp.setFromAxisAngle(this._tAxisY, -0.55 * psi);
      this._tqC.multiply(this._tqTmp);
      this._tqTmp.setFromAxisAngle(this._tAxisX, -0.24 * psi - 0.08 * Math.sin(psi * 1.3));
      this._tqC.multiply(this._tqTmp);

      // 4D w-projection contraction: outer swells while inner contracts, then swaps
      const wav = Math.sin(1.22 * psi) * smoothstep(0.0, 0.9, psi);
      const kOut = 3.6 / (3.6 - 1.55 * wav);
      const kIn = 3.6 / (3.6 + 1.55 * wav);
      const aOut = TESS_A_OUT * kOut;
      const aIn = TESS_A_IN * kIn;
      const oP = this._tessOutP;
      const iP = this._tessInP;
      this._tessM4.makeRotationFromQuaternion(this._tqB);
      for (let i = 0; i < 8; i++) {
        const v = CUBE_VERTS[i];
        this._tessS.set(v[0] * aOut, v[1] * aOut, v[2] * flat * aOut).applyMatrix4(this._tessM4);
        oP[i * 3] = this._tessS.x;
        oP[i * 3 + 1] = this._tessS.y;
        oP[i * 3 + 2] = this._tessS.z;
      }
      this._tessM4.makeRotationFromQuaternion(this._tqC);
      for (let i = 0; i < 8; i++) {
        const v = CUBE_VERTS[i];
        this._tessS.set(v[0] * aIn, v[1] * aIn, v[2] * flat * aIn).applyMatrix4(this._tessM4);
        iP[i * 3] = this._tessS.x;
        iP[i * 3 + 1] = this._tessS.y;
        iP[i * 3 + 2] = this._tessS.z;
      }

      this._writeCubeEdges(this.tessOuterGeo, oP);
      this._writeCubeEdges(this.tessInnerGeo, iP);
      // 8 corner struts joining outer ↔ inner
      const cArr = this.tessConnGeo.attributes.position.array;
      for (let i = 0; i < 8; i++) {
        const o = i * 6;
        cArr[o] = oP[i * 3];
        cArr[o + 1] = oP[i * 3 + 1];
        cArr[o + 2] = oP[i * 3 + 2];
        cArr[o + 3] = iP[i * 3];
        cArr[o + 4] = iP[i * 3 + 1];
        cArr[o + 5] = iP[i * 3 + 2];
      }
      this.tessConnGeo.attributes.position.needsUpdate = true;

      // vertex nodes + additive halo sprites
      const nOut = 0.13 * kOut;
      const nIn = 0.095 * kIn;
      const hPulse = 0.90 + 0.16 * Math.sin(t * 4.2);
      for (let i = 0; i < 8; i++) {
        this._tessS.set(oP[i * 3], oP[i * 3 + 1], oP[i * 3 + 2]);
        this._tessScale.set(nOut, nOut, nOut);
        this._tessDummyM.compose(this._tessS, this._qIdent, this._tessScale);
        this.tessNodesOuter.setMatrixAt(i, this._tessDummyM);
        if (this.tessHaloOuter?.[i]) {
          this.tessHaloOuter[i].position.copy(this._tessS);
          const hs = 1.15 * kOut * hPulse;
          this.tessHaloOuter[i].scale.set(hs, hs, 1);
        }

        this._tessS.set(iP[i * 3], iP[i * 3 + 1], iP[i * 3 + 2]);
        this._tessScale.set(nIn, nIn, nIn);
        this._tessDummyM.compose(this._tessS, this._qIdent, this._tessScale);
        this.tessNodesInner.setMatrixAt(i, this._tessDummyM);
        if (this.tessHaloInner?.[i]) {
          this.tessHaloInner[i].position.copy(this._tessS);
          const hs = 0.92 * kIn * hPulse;
          this.tessHaloInner[i].scale.set(hs, hs, 1);
        }
      }
      this.tessNodesOuter.instanceMatrix.needsUpdate = true;
      this.tessNodesInner.instanceMatrix.needsUpdate = true;

      // Rotating inner diamond / octahedron crystalline wireframe core
      if (this.tessCoreGeo && this._tessCoreP) {
        const coreR = aIn * 0.78;
        this._tqTmp.setFromAxisAngle(this._tAxisY, 0.95 * psi);
        this._tqA.copy(this._tqC).multiply(this._tqTmp);
        this._tessM4.makeRotationFromQuaternion(this._tqA);
        for (let i = 0; i < OCTA_VERTS.length; i++) {
          const v = OCTA_VERTS[i];
          this._tessS.set(v[0] * coreR, v[1] * coreR * 1.12, v[2] * coreR).applyMatrix4(this._tessM4);
          this._tessCoreP[i * 3] = this._tessS.x;
          this._tessCoreP[i * 3 + 1] = this._tessS.y;
          this._tessCoreP[i * 3 + 2] = this._tessS.z;
        }
        const coreArr = this.tessCoreGeo.attributes.position.array;
        for (let e = 0; e < OCTA_EDGES.length; e++) {
          const a = OCTA_EDGES[e][0] * 3;
          const b = OCTA_EDGES[e][1] * 3;
          const o = e * 6;
          coreArr[o] = this._tessCoreP[a];
          coreArr[o + 1] = this._tessCoreP[a + 1];
          coreArr[o + 2] = this._tessCoreP[a + 2];
          coreArr[o + 3] = this._tessCoreP[b];
          coreArr[o + 4] = this._tessCoreP[b + 1];
          coreArr[o + 5] = this._tessCoreP[b + 2];
        }
        this.tessCoreGeo.attributes.position.needsUpdate = true;
        this.tessCoreMat.opacity = 0.78 * tessVis;
      }

      this.tessOuterMat.opacity = 0.96 * tessVis;
      this.tessInnerMat.opacity = 0.90 * tessVis;
      this.tessConnMat.opacity = 0.54 * tessVis;
      if (this.tessHaloOuterMat) this.tessHaloOuterMat.opacity = 0.72 * tessVis;
      if (this.tessHaloInnerMat) this.tessHaloInnerMat.opacity = 0.78 * tessVis;
    }

    // ————————————————————— consciousness web + corridor filaments —————————————————————
    const webFade = smoothstep(1.1, 2.0, t) * (1 - smoothstep(8.6, 9.8, t));
    this.webGroup.visible = webFade > 0.003;
    if (this.webGroup.visible) {
      const awake = clamp(0.45 + 0.55 * smoothstep(0.9, 2.6, t), 0, 1);
      const heroCalm = 1 - 0.44 * smoothstep(4.8, 6.6, t);
      this.webGroup.rotation.y = t * 0.032;
      this.webGroup.rotation.x = Math.sin(t * 0.11) * 0.06;
      this.webGroup.scale.setScalar(1.0 + 0.018 * Math.sin(t * 0.35));
      this.webLineMat.uniforms.uTime.value = animT;
      this.webLineMat.uniforms.uAwake.value = awake;
      this.webLineMat.uniforms.uOpacity.value = 0.95 * webFade * heroCalm;
      this.webFlowMat.uniforms.uTime.value = animT;
      this.webFlowMat.uniforms.uAwake.value = awake;
      this.webFlowMat.uniforms.uOpacity.value = 0.72 * webFade * heroCalm;
      this.webNodeMat.uniforms.uTime.value = animT;
      this.webNodeMat.uniforms.uAwake.value = awake;
      this.webNodeMat.uniforms.uOpacity.value = 0.80 * webFade * heroCalm;
    }
    const filOp = smoothstep(1.05, 1.75, t) * (1 - smoothstep(3.8, 4.9, t));
    this.filaments.visible = filOp > 0.003;
    this.filMat.uniforms.uTime.value = animT;
    this.filMat.uniforms.uOpacity.value = 0.92 * filOp;

    // ————————————————————— monumental 3D total monument + concise 3D API list-price estimate (bloom at 5.62s) —————————————————————
    const monIn = smoothstep(4.55, 5.20, t);
    const monOut = 1 - smoothstep(9.05, 9.95, t);
    const monOp = monIn * monOut;
    const monU = clamp((t - 4.6) / 5.2, 0, 1);
    const monRamp = heroSpeedRamp(clamp((t - 5.62) / 2.8, 0, 1), { dipAt: 0.50, dipWidth: 0.32, minSpeed: 0.18 });
    const monSlowT = (t - 4.6) * (0.28 + 0.72 * monRamp);
    if (this.monumentGroup && this.heroMonument) {
      this.monumentGroup.visible = monOp > 0.004;
      if (this.monumentGroup.visible) {
        const reveal = easeOutExpo(clamp((t - 4.55) / 1.05, 0, 1));
        this.monumentGroup.rotation.y = lerp(0.12, 0.0, smootherstep(4.8, 6.8, t));
        this.monumentGroup.position.y = 4.45 - (1 - monOut) * 1.2;
        this.heroMonument.update(t, {
          opacity: monOp,
          reveal,
          slowTime: monSlowT,
          hoverAmp: 0.036,
          sweep: monU,
          sequentialJump: true,
          jumpTime: t,
          jumpStart: 5.15,
          jumpStagger: 0.28,
          jumpDuration: 0.68,
          jumpHeight: 1.95,
          jumpPeakScale: 1.42,
          jumpRestScale: 0.80,
        });
        this.plinthMat.opacity = monOp * 0.96;
        this.plinthGoldMat.opacity = monOp * 0.95;
        const landProgress = clamp((t - 5.62) / 1.5, 0, 1);
        this.plinthGlowMat.opacity = monOp * (0.22 + 0.44 * landProgress + 0.08 * Math.sin(monSlowT * 2.2));
        this.monumentKeyLight.intensity = (13 + 7 * landProgress) * monOp;
        this.monumentRimLight.intensity = (9.5 + 5 * landProgress) * monOp;

        // Concise 3D currency-reactive API Official List Price estimate beside/below monument plinth (5.25–9.6s, bright at 7.62s!)
        if (this.heroCost) {
          const costOp = smoothstep(5.25, 5.85, t) * (1 - smoothstep(9.05, 9.65, t));
          this.heroCost.group.visible = costOp > 0.008;
          if (this.heroCost.group.visible) {
            const costRev = easeOutExpo(clamp((t - 5.25) / 0.85, 0, 1));
            this.heroCost.update(t, {
              opacity: costOp,
              reveal: costRev,
              slowTime: monSlowT,
              hoverAmp: 0.025,
            });
          }
          if (this.costNoteEl) {
            if (costOp > 0.01 && this.ctx.project) {
              this._vTmpA.set(-0.6, -4.55, 2.2);
              this.monumentGroup.localToWorld(this._vTmpA);
              const cp = this.ctx.project(this._vTmpA, this.camera);
              if (cp.visible && !cp.behind) {
                const lx = clamp(cp.x, 360, 1560);
                const ly = clamp(cp.y + 18, 180, 912);
                this.costNoteEl.style.opacity = costOp.toFixed(3);
                this.costNoteEl.style.visibility = 'visible';
                this.costNoteEl.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px) translate(-50%, 0)`;
              } else {
                this.costNoteEl.style.opacity = '0';
                this.costNoteEl.style.visibility = 'hidden';
              }
            } else {
              this.costNoteEl.style.opacity = '0';
              this.costNoteEl.style.visibility = 'hidden';
            }
          }
        }
      } else {
        this.monumentKeyLight.intensity = 0;
        this.monumentRimLight.intensity = 0;
        if (this.costNoteEl) {
          this.costNoteEl.style.opacity = '0';
          this.costNoteEl.style.visibility = 'hidden';
        }
      }
    }

    // ————————————————————— anatomical quantum-ring pelican on bicycle (4.85..9.45s) —————————————————————
    const pelFade = smoothstep(4.85, 5.45, t) * (1 - smoothstep(8.55, 9.45, t));
    const pelActive = t >= 4.85 && t < 9.55 && pelFade > 0.003;
    if (pelActive) {
      const center = this._vTmpA;
      const cue = this._cueCenter(t, center, true);
      this._vRight.set(1, 0, 0).applyQuaternion(camQ);
      this._vUp.set(0, 1, 0).applyQuaternion(camQ);
      this._vFwd.set(0, 0, -1).applyQuaternion(camQ);
      const depth = this._vTmpB.copy(center).sub(this.camera.position).dot(this._vFwd);
      const pxPerUnit = 540 / (Math.tan((cam.fov * DS_DEG) * 0.5) * Math.max(depth, 1.0));
      const relYaw = cue.yaw;
      const camYaw = Math.atan2(this._vFwd.x, -this._vFwd.z);
      const yawWorld = camYaw + relYaw;
      const wPx = cue.w * (this._portrait ? 0.49 : 1);
      const scale = clamp((wPx / pxPerUnit) / (this.pelicanLocalWidth * Math.max(0.45, Math.cos(relYaw))), 0.25, 3.2);
      const q = clamp(0.62 - 0.20 * smoothstep(5.4, 6.8, t) + 0.22 * smoothstep(8.0, 9.2, t), 0.40, 0.72);
      this.rig.setBlend({ lowpoly: 0, pbr: 1 - q, quantum: q });
      this._euler.set(0, yawWorld, 0);
      this._vTmpC.copy(this.pelicanLocalCenter).applyEuler(this._euler).multiplyScalar(scale);
      this.rig.group.position.copy(center).sub(this._vTmpC);
      this.rig.group.rotation.set(0, yawWorld, 0);
      this.rig.group.scale.setScalar(scale);
      this.rig.group.visible = true;
      const glide = smoothstep(8.0, 9.2, t);
      const bikeSpeed = this._agiBikeSpeed(t);
      const bikeTravel = this._agiBikeTravel(t);
      // Scale angular cadence cleanly without ever dipping backward or snapping to absurd RPM!
      const blurAmt = smoothstep(3.2, 5.9, bikeSpeed) * pelFade;
      if (this.rig.trail) this.rig.trail.visible = pelFade > 0.02;
      this.rig.update(t, {
        vehicle: 'bicycle',
        wingSpread: clamp(cue.spread, 0, 1),
        wingFlap: clamp(cue.flap, 0, 1),
        speed: lerp(1.0, 2.35, smoothstep(2.15, 6.20, bikeSpeed)),
        travel: bikeTravel,
        pitch: 0.035 + 0.04 * Math.sin(t * 0.9) * (1 - glide) + 0.09 * glide,
        bank: Math.sin(t * 0.82) * 0.05 * (1 - glide * 0.5),
        headlight: 0.04,
      });
      if (this._spinBlurUniforms && this._spinBlurMeshes) {
        this._spinBlurUniforms.uTime.value = t;
        this._spinBlurUniforms.uOpacity.value = blurAmt;
        this._spinBlurUniforms.uSpin.value = bikeTravel / 0.368;
        const showBlur = blurAmt > 0.01;
        for (const bm of this._spinBlurMeshes) bm.visible = showBlur;
      }

      // pearl-white body + gold/cyan rim halo
      for (const m of this.pelicanPhysMats) {
        if (m.userData.baseEmissive === undefined) m.userData.baseEmissive = m.emissiveIntensity ?? 1;
        const op = clamp((0.86 + 0.14 * (1 - q)) * pelFade, 0, 1);
        m.transparent = op < 0.995;
        m.opacity = op;
        m.depthWrite = op > 0.55;
        m.emissiveIntensity = m.userData.baseEmissive * (1 - 0.12 * q);
      }
      if (this.pelicanEdgeMat) {
        const mixT = 0.5 + 0.5 * Math.sin(t * 0.7);
        this.pelicanEdgeMat.color.setRGB(lerp(1.25, 0.42, mixT), lerp(0.84, 1.12, mixT), lerp(0.42, 1.38, mixT));
        this.pelicanEdgeMat.opacity = clamp((0.36 + 0.34 * q) * pelFade, 0, 0.92);
      }
      const edgeOn = pelFade > 0.02 && this.pelicanEdgeMat && this.pelicanEdgeMat.opacity > 0.02;
      for (const l of this.pelicanEdgeLines) l.visible = edgeOn;
      if (this.pelicanSpokeMat) {
        this.pelicanSpokeMat.color.setHex(q > 0.45 ? 0x6eeaff : 0xf0d088);
        this.pelicanSpokeMat.opacity = lerp(0.85, 0.92, q) * pelFade;
      }
      if (this.pelicanAuraMat) {
        this.pelicanAuraMat.uniforms.uOpacity.value = clamp(q * 2.0, 0.0, 0.50) * pelFade;
      }
      if (this.pelicanTrailMat && this.pelicanTrailMat.uniforms && this.pelicanTrailMat.uniforms.uOpacity) {
        this.pelicanTrailMat.uniforms.uOpacity.value = clamp(0.68 + 0.25 * q, 0, 0.92) * pelFade;
      }

      // tracking lights: warm amber rim from dawn side, cool cyan fill from right
      const dawnLift = 0.55 + 0.45 * dawnU;
      this.heroGoldLight.position.copy(center).addScaledVector(this._vFwd, 5.0).addScaledVector(this._vRight, -4.2).addScaledVector(this._vUp, 3.4);
      this.heroCyanLight.position.copy(center).addScaledVector(this._vFwd, -2.6).addScaledVector(this._vRight, 4.4).addScaledVector(this._vUp, 2.2);
      this.heroGoldLight.intensity = 104 * pelFade * dawnLift;
      this.heroCyanLight.intensity = 72 * pelFade;

      // sacred thin backlight halo ring
      const haloOp = 0.40 * pelFade * smoothstep(5.0, 6.2, t);
      this.backlightMesh.visible = haloOp > 0.004;
      if (this.backlightMesh.visible) {
        this.backlightMesh.position.copy(center).addScaledVector(this._vFwd, 1.35);
        this.backlightMesh.quaternion.copy(camQ);
        this.backlightMesh.scale.setScalar(1.06);
        this.backlightMat.uniforms.uTime.value = t;
        this.backlightMat.uniforms.uOpacity.value = haloOp;
      }
      for (const m of this.ribbonMats) {
        m.uniforms.uTime.value = t;
        m.uniforms.uOpacity.value = (0.34 + 0.20 * q) * pelFade;
      }
      this.ribbonRoot.visible = pelFade > 0.02;
      this.floorGlow.visible = pelFade > 0.02;
      if (this.floorGlow.visible) {
        this.floorGlow.position.set(center.x + 3.5, -15.4, center.z - 14);
        this.floorGlowMat.uniforms.uOpacity.value = 0.14 * pelFade * dawnU;
      }
    } else {
      this.rig.group.visible = false;
      if (this.rig.trail) this.rig.trail.visible = false;
      this.heroGoldLight.intensity = 0;
      this.heroCyanLight.intensity = 0;
      this.backlightMesh.visible = false;
      this.ribbonRoot.visible = false;
      this.floorGlow.visible = false;
    }

    // ————————————————————— legacy burst disabled; replaced by deterministic particle morph to card borders —————————————————————
    this.burst.visible = false;

    // ————————————————————— quiet gallery set —————————————————————
    this.dustMat.uniforms.uTime.value = animT;
    this.dustMat.uniforms.uOpacity.value = galleryU * 0.55;
    this.haloMat.uniforms.uOpacity.value = galleryU * (0.11 + 0.015 * Math.sin(t * 0.4));
    this.haloPlane.rotation.z = t * 0.015;
    this.galleryLineMat.opacity = galleryU * 0.82;

    // ————————————————————— bloom (enhanced ONLY during 0..2.8s diamond/tesseract intro) —————————————————————
    if (this.fx?.bloomPass) {
      const introBloom = 1 - smootherstep(1.85, 2.80, t);
      const _cx = (t - 1.92) / 0.28;
      const cross = Math.exp(-(_cx * _cx));
      const baseStrength = lerp(0.24, 0.22, galleryU) + 0.04 * cross * openU;
      this.fx.bloomPass.strength = lerp(baseStrength, 0.48, introBloom);
      this.fx.bloomPass.radius = lerp(0.40, 0.48, introBloom);
      this.fx.bloomPass.threshold = lerp(1.0, 0.76, introBloom);
    }

    // ————————————————————— centre hero typography & semantic odometer (flat HTML digits hidden while 3D monument owns frame) —————————————————————
    if (this.odo) {
      const target = this.ctx.data?.summary?.total ?? 0;
      const p = smootherstep(4.6, 6.8, t);
      const zhNow = this.lang !== 'en';
      const targetScaled = zhNow ? target / 1e8 : target / 1e9;
      const val = targetScaled * easeOutOdometer(p);
      const str = this.odo.update(val, { dt, emitSound: dt > 0, settle: p >= 0.999 });
      this._alignOdoStrips(str, p, p >= 0.999, val);
      if (this.odoSemanticEl) {
        const finalStr = this._heroMonumentText();
        setText(this.odoSemanticEl, finalStr);
        this.odoWrapEl?.setAttribute('aria-label', finalStr);
      }
      const hideFlat = smoothstep(4.5, 4.85, t) * (1 - smoothstep(9.5, 9.85, t));
      this.odo.setOpacity(1 - hideFlat);
    }
    if (this.visionEl) {
      const vOp = smoothstep(4.75, 5.35, t) * (1 - smoothstep(8.75, 9.45, t));
      this.visionEl.style.opacity = vOp.toFixed(3);
      const dy = (1 - smoothstep(4.75, 5.45, t)) * 18;
      this.visionEl.style.transform = `translateX(-50%) translateY(${dy.toFixed(1)}px)`;
      this.visionEl.style.visibility = vOp > 0.002 ? 'visible' : 'hidden';
    }
    const fu = smootherstep(9.55, 10.25, t);
    if (this.finaleLayer) {
      const visible = t >= 9.50;
      this.finaleLayer.style.opacity = fu.toFixed(3);
      this.finaleLayer.style.transform = `translateY(${((1 - fu) * 26).toFixed(1)}px)`;
      this.finaleLayer.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) this._drawVisiblePosters(false);
      if (!visible && this._lightboxOpen) this.closeLightbox();
    }
    this._updateMorphFX(t, fu, animT);
    this._prevT = t;
  }

  render(t, dt) {
    if (!this.scene) return;
    if (this.ctx.renderer) this.ctx.renderer.toneMappingExposure = 0.82;
    if (this.fx) this.fx.render(dt || 0);
    else this.ctx.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this._disposables.forEach((d) => {
      try {
        d.dispose?.();
      } catch {
        // ignore disposal races
      }
    });
    this.odo?.dispose?.();
    this.heroMonument?.dispose?.();
    this.heroCost?.dispose?.();
    this.rig?.dispose?.();
    try {
      this.fx?.dispose?.();
    } catch {
      // ignore
    }
    const rigRoot = this.rig?.group || null;
    const underRig = (obj) => {
      let p = obj;
      while (p) {
        if (p === rigRoot) return true;
        p = p.parent;
      }
      return false;
    };
    this.scene?.traverse?.((obj) => {
      if (underRig(obj)) return;
      obj.geometry?.dispose?.();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m?.dispose?.());
      }
    });
    if (this.morphCanvas) {
      this.morphCanvas.remove();
      this.morphCanvas = null;
      this.morphCtx = null;
    }
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
  }
}
