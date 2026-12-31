// Two 1600×2200 end-of-film posters drawn with Canvas 2D at runtime.
// All figures come from data/ at call time; no pre-baked numbers.

import { t, fmtToken, fmtCalls, fmtPct, fmtMoney, fmtDate, fmtHour, formatInt, sourceName, monthLabel, UI } from './i18n.js';
import { makePosterStars } from './data.js';
import { mulberry32, clamp } from '../shared/utils.js';

const W = 1600;
const H = 2200;
const FONT_DISPLAY = '"Didot", "Bodoni 72", "Playfair Display", "Songti SC", "STSong", "Times New Roman", serif';
const FONT_SANS = 'Inter, "Avenir Next", "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const FONT_MONO = '"JetBrains Mono", "SF Mono", Menlo, Consolas, "PingFang SC", monospace';
const C = {
  gold: '#ffbe5c',
  goldSoft: '#ffe29a',
  ivory: '#f6f1e7',
  ion: '#59e3ff',
  emerald: '#2cf2c9',
  violet: '#b48bff',
  rose: '#ff5c8a',
  navy: '#050912',
  navy2: '#0b1730',
  muted: '#9fb0cc',
  dim: '#6e7f9e',
};

const cache = new Map();

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function hexA(hex, a) {
  const h = String(hex).replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(f, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function setFont(ctx, weight, size, family = FONT_SANS, spacing = 0) {
  ctx.font = `${weight} ${size}px ${family}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
}

function fitFont(ctx, text, weight, size, family, maxWidth, spacing = 0) {
  let s = size;
  for (let i = 0; i < 40; i++) {
    setFont(ctx, weight, s, family, spacing);
    if (ctx.measureText(text).width <= maxWidth || s < 18) break;
    s -= Math.max(1, s * 0.03);
  }
  return s;
}

function goldText(ctx, text, x, y, size, weight = 700, family = FONT_SANS, align = 'left', maxWidth = 0, spacing = 0) {
  if (maxWidth > 0) fitFont(ctx, text, weight, size, family, maxWidth, spacing);
  else setFont(ctx, weight, size, family, spacing);
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  const g = ctx.createLinearGradient(0, y - size * 0.82, 0, y + size * 0.12);
  g.addColorStop(0, '#fff6df');
  g.addColorStop(0.36, '#ffe29a');
  g.addColorStop(0.72, '#ffbe5c');
  g.addColorStop(1, '#c98a32');
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
}

function label(ctx, text, x, y, size, color = C.muted, align = 'left', weight = 500, spacing = 2.4, family = FONT_SANS) {
  setFont(ctx, weight, size, family, spacing);
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function drawStars(ctx, seed, count = 230) {
  const stars = makePosterStars(seed, count);
  for (const s of stars) {
    const x = s.x * W;
    const y = s.y * H;
    const col = s.hue > 0.86 ? '#ffd9a0' : s.hue > 0.7 ? '#a8d8ff' : '#e9f0ff';
    ctx.fillStyle = hexA(col, s.a * 0.75);
    ctx.beginPath();
    ctx.arc(x, y, s.r, 0, Math.PI * 2);
    ctx.fill();
    if (s.r > 1.75) {
      ctx.strokeStyle = hexA(col, s.a * 0.35);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - s.r * 3, y);
      ctx.lineTo(x + s.r * 3, y);
      ctx.moveTo(x, y - s.r * 3);
      ctx.lineTo(x, y + s.r * 3);
      ctx.stroke();
    }
  }
}

function drawBackground(ctx, kind) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#050912');
  g.addColorStop(0.42, '#0a1630');
  g.addColorStop(0.72, '#081226');
  g.addColorStop(1, '#04070f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Deep colour washes
  let rg = ctx.createRadialGradient(1320, 360, 0, 1320, 360, 760);
  rg.addColorStop(0, kind === 'ledger' ? 'rgba(255,190,92,0.17)' : 'rgba(89,227,255,0.15)');
  rg.addColorStop(0.55, kind === 'ledger' ? 'rgba(255,170,70,0.05)' : 'rgba(180,139,255,0.05)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  rg = ctx.createRadialGradient(160, 1760, 0, 160, 1760, 820);
  rg.addColorStop(0, kind === 'ledger' ? 'rgba(89,227,255,0.10)' : 'rgba(255,190,92,0.12)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  drawStars(ctx, kind === 'ledger' ? 20261 : 20262, 250);

  // Engraved observatory grid: faint concentric arcs and degree ticks.
  ctx.save();
  ctx.strokeStyle = 'rgba(180,205,240,0.055)';
  ctx.lineWidth = 1.2;
  for (let r = 260; r <= 1300; r += 130) {
    ctx.beginPath();
    ctx.arc(kind === 'ledger' ? 1310 : 800, kind === 'ledger' ? 520 : 1120, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const cx = kind === 'ledger' ? 1310 : 800;
    const cy = kind === 'ledger' ? 520 : 1120;
    const r1 = 820;
    const r2 = i % 6 === 0 ? 846 : 834;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.restore();

  // Fine paper grain
  const rng = mulberry32(kind === 'ledger' ? 771 : 991);
  ctx.save();
  for (let i = 0; i < 3600; i++) {
    const x = rng() * W;
    const y = rng() * H;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  ctx.restore();

  // Double gold frame
  ctx.save();
  ctx.strokeStyle = 'rgba(255,190,92,0.58)';
  ctx.lineWidth = 2.2;
  rr(ctx, 46, 46, W - 92, H - 92, 34);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,154,0.2)';
  ctx.lineWidth = 1.2;
  rr(ctx, 62, 62, W - 124, H - 124, 26);
  ctx.stroke();
  // corner diamonds
  for (const [x, y] of [[46, 46], [W - 46, 46], [46, H - 46], [W - 46, H - 46]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#0a1428';
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2;
    ctx.fillRect(-10, -10, 20, 20);
    ctx.strokeRect(-10, -10, 20, 20);
    ctx.restore();
  }
  ctx.restore();
}

function drawHeader(ctx, lang, rightText, title, subtitle) {
  // Brand mark
  ctx.save();
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.arc(122, 122, 6, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, 'TOKEN YEARBOOK', 142, 131, 27, C.ivory, 'left', 700, 5.2);
  label(ctx, '2026', 536, 131, 27, C.gold, 'left', 700, 5.2);
  label(ctx, rightText, W - 122, 131, 24, C.muted, 'right', 600, 4.2);

  // Title
  goldText(ctx, title, 120, 316, 164, 600, FONT_DISPLAY, 'left', 1080, 0);
  label(ctx, subtitle, 126, 382, 36, '#c9d5e8', 'left', 500, 3.0);
  // hairline
  const g = ctx.createLinearGradient(120, 0, W - 120, 0);
  g.addColorStop(0, 'rgba(255,190,92,0.75)');
  g.addColorStop(0.45, 'rgba(255,190,92,0.22)');
  g.addColorStop(1, 'rgba(255,190,92,0)');
  ctx.fillStyle = g;
  ctx.fillRect(120, 412, W - 240, 2);
  ctx.restore();
}

function drawEmblem(ctx, cx, cy, R) {
  ctx.save();
  ctx.translate(cx, cy);
  // wheel rings
  ctx.strokeStyle = 'rgba(255,190,92,0.5)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,154,0.22)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.1, 0, Math.PI * 2);
  ctx.stroke();
  // 28 spokes
  ctx.strokeStyle = 'rgba(255,226,154,0.26)';
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * R * 0.12, Math.sin(a) * R * 0.12);
    ctx.lineTo(Math.cos(a) * R * 0.82, Math.sin(a) * R * 0.82);
    ctx.stroke();
  }
  // tick marks around outer ring
  ctx.strokeStyle = 'rgba(255,190,92,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r1 = R * 1.04;
    const r2 = i % 5 === 0 ? R * 1.12 : R * 1.08;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    ctx.stroke();
  }
  // Stylised pelican on the wheel (line art)
  ctx.save();
  ctx.scale(R / 170, R / 170);
  ctx.strokeStyle = 'rgba(255,226,154,0.92)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // body
  ctx.beginPath();
  ctx.ellipse(-6, 2, 62, 44, -0.22, 0, Math.PI * 2);
  ctx.stroke();
  // neck
  ctx.beginPath();
  ctx.moveTo(28, -28);
  ctx.bezierCurveTo(52, -58, 26, -84, 50, -108);
  ctx.stroke();
  // head
  ctx.beginPath();
  ctx.arc(54, -114, 22, 0, Math.PI * 2);
  ctx.stroke();
  // beak + pouch
  ctx.beginPath();
  ctx.moveTo(72, -120);
  ctx.lineTo(148, -98);
  ctx.lineTo(76, -92);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(78, -92);
  ctx.quadraticCurveTo(108, -60, 146, -97);
  ctx.stroke();
  // wing
  ctx.beginPath();
  ctx.moveTo(-42, -16);
  ctx.quadraticCurveTo(-6, 12, -56, 28);
  ctx.stroke();
  // scarf
  ctx.strokeStyle = 'rgba(255,92,138,0.95)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(34, -74);
  ctx.bezierCurveTo(-10, -88, -36, -66, -78, -78);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(34, -64);
  ctx.bezierCurveTo(-6, -60, -28, -42, -70, -50);
  ctx.stroke();
  // eye
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.arc(60, -118, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawTile(ctx, x, y, w, h, lab, value, sub, accent = C.gold) {
  ctx.save();
  rr(ctx, x, y, w, h, 26);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(18,32,62,0.82)');
  g.addColorStop(1, 'rgba(8,16,34,0.82)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = hexA(accent, 0.26);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // top accent line
  const ag = ctx.createLinearGradient(x + 24, 0, x + w - 24, 0);
  ag.addColorStop(0, hexA(accent, 0.85));
  ag.addColorStop(1, hexA(accent, 0));
  ctx.fillStyle = ag;
  ctx.fillRect(x + 26, y + 20, w - 52, 2);
  label(ctx, lab, x + 28, y + 68, 25, C.muted, 'left', 500, 2.0);
  const vs = fitFont(ctx, value, 750, 64, FONT_SANS, w - 56, -1);
  setFont(ctx, 750, vs, FONT_SANS, -1);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.ivory;
  ctx.fillText(value, x + 26, y + 144);
  if (sub) label(ctx, sub, x + 28, y + 182, 21, C.dim, 'left', 500, 1.2);
  ctx.restore();
}

function drawLedger(ctx, lang, currency, data) {
  const yb = data.yearbook;
  const billing = data.billing;
  const d = data.derived;
  const v = d.view(lang);
  const U = UI[lang] || UI.zh;

  drawBackground(ctx, 'ledger');
  drawHeader(ctx, lang, 'LEDGER · 01', U.poster_ledgerTitle, lang === 'zh' ? '年度算力账单' : 'The year in compute');

  // Hero number
  label(ctx, U.poster_annual, 126, 500, 30, C.muted, 'left', 600, 3.6);
  goldText(ctx, v.totalToken, 118, 694, 180, 750, FONT_SANS, 'left', 980, -3);
  // period + partial-year note
  setFont(ctx, 500, 31, FONT_SANS, 1.2);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#cbd8ec';
  ctx.fillText(`${U.poster_period}  ${fmtDate(yb.summary.first_day)} — ${fmtDate(yb.summary.last_day)}`, 126, 762);
  label(ctx, U.poster_partial, 126, 804, 23, C.dim, 'left', 500, 1.0);

  drawEmblem(ctx, 1318, 548, 170);

  // Four metric tiles
  const tiles = [
    { lab: U.poster_activeDays, value: String(yb.summary.active_days), sub: lang === 'zh' ? '全年活跃日' : 'Active days in the year', accent: C.emerald },
    { lab: U.poster_calls, value: fmtCalls(yb.summary.calls, lang), sub: lang === 'zh' ? 'API 调用次数' : 'Model invocations', accent: C.ion },
    { lab: U.poster_sessions, value: formatInt(yb.summary.total_sessions), sub: lang === 'zh' ? '累计会话' : 'Conversations', accent: C.violet },
    { lab: U.poster_sources, value: String(yb.summary.source_count), sub: lang === 'zh' ? 'Agent 工具' : 'Agent tools', accent: C.gold },
  ];
  const tx = 120;
  const gap = 24;
  const tw = (W - 240 - gap * 3) / 4;
  tiles.forEach((tl, i) => drawTile(ctx, tx + i * (tw + gap), 870, tw, 208, tl.lab, tl.value, tl.sub, tl.accent));

  // Top 3 brand families
  const fy = 1150;
  label(ctx, U.poster_topFamilies, 126, fy + 18, 27, C.gold, 'left', 700, 3.4);
  label(ctx, `${lang === 'zh' ? '合计' : 'Combined'} ${fmtPct(d.brandShareSum, 1)}`, W - 126, fy + 18, 25, C.muted, 'right', 600, 2.0);
  const fam = v.brandFamilies;
  const rowH = 112;
  for (let i = 0; i < 3; i++) {
    const f = fam[i] || fam[fam.length - 1];
    if (!f) break;
    const y = fy + 52 + i * rowH;
    // row plate
    rr(ctx, 120, y, W - 240, rowH - 14, 20);
    ctx.fillStyle = 'rgba(10,20,42,0.55)';
    ctx.fill();
    ctx.strokeStyle = hexA(f.color, 0.2);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // rank
    label(ctx, `0${i + 1}`, 148, y + 62, 25, hexA(f.color, 0.95), 'left', 700, 2.0, FONT_MONO);
    // brand name
    const name = lang === 'zh' ? f.labelZh : f.labelEn;
    fitFont(ctx, name, 700, 42, FONT_SANS, 360, 0.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ivory;
    ctx.fillText(name, 212, y + 64);
    // bar
    const bx = 600;
    const bw = 650;
    const by = y + 34;
    rr(ctx, bx, by, bw, 18, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.075)';
    ctx.fill();
    const fw = Math.max(18, (bw * f.share) / 100);
    const bg = ctx.createLinearGradient(bx, 0, bx + fw, 0);
    bg.addColorStop(0, hexA(f.color, 0.55));
    bg.addColorStop(1, f.color);
    rr(ctx, bx, by, fw, 18, 9);
    ctx.fillStyle = bg;
    ctx.fill();
    // tick under bar at 25%
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(bx + bw * 0.25, by + 24, 1, 6);
    label(ctx, fmtToken(f.total, lang), bx, y + 80, 22, C.dim, 'left', 500, 1.2);
    // pct
    setFont(ctx, 750, 46, FONT_SANS, -0.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.ivory;
    ctx.fillText(fmtPct(f.share, 2), W - 152, y + 66);
  }

  // API value panel
  const py = 1536;
  const ph = 366;
  ctx.save();
  rr(ctx, 120, py, W - 240, ph, 32);
  const pg = ctx.createLinearGradient(120, py, W - 120, py + ph);
  pg.addColorStop(0, 'rgba(42,31,14,0.86)');
  pg.addColorStop(0.45, 'rgba(20,22,38,0.9)');
  pg.addColorStop(1, 'rgba(9,18,38,0.9)');
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,92,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // corner glow
  const cg = ctx.createRadialGradient(250, py + 80, 0, 250, py + 80, 420);
  cg.addColorStop(0, 'rgba(255,190,92,0.16)');
  cg.addColorStop(1, 'rgba(255,190,92,0)');
  ctx.fillStyle = cg;
  rr(ctx, 120, py, W - 240, ph, 32);
  ctx.fill();
  ctx.restore();

  label(ctx, lang === 'zh' ? 'API 官方标价折算' : 'API OFFICIAL LIST PRICE', 166, py + 64, 26, C.gold, 'left', 700, 3.2);
  const money = fmtMoney(currency, billing);
  goldText(ctx, money, 160, py + 200, 146, 750, FONT_SANS, 'left', 900, -2);
  label(ctx, U.label_apiNote, 166, py + 252, 27, '#e7d6b4', 'left', 500, 1.4);
  // platform line
  const platformLine =
    lang === 'zh'
      ? `${yb.summary.source_count} Agent工具 · Mac ${fmtPct(d.platformMac, 1)} / Win ${fmtPct(d.platformWin, 1)}`
      : `${yb.summary.source_count} Agent Tools · Mac ${fmtPct(d.platformMac, 1)} / Win ${fmtPct(d.platformWin, 1)}`;
  label(ctx, platformLine, 166, py + 318, 32, C.ivory, 'left', 600, 1.2);
  // right side seal
  ctx.save();
  ctx.translate(1318, py + 168);
  ctx.strokeStyle = 'rgba(255,190,92,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,154,0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, 78, 0, Math.PI * 2);
  ctx.stroke();
  label(ctx, '2026', 0, -8, 42, C.goldSoft, 'center', 700, 3.0, FONT_MONO);
  label(ctx, lang === 'zh' ? '年度留存' : 'KEPT', 0, 34, 21, C.muted, 'center', 600, 4.0);
  ctx.restore();

  // Footer
  ctx.fillStyle = 'rgba(255,190,92,0.28)';
  ctx.fillRect(120, 2002, W - 240, 1.5);
  label(ctx, U.poster_foot, 126, 2062, 24, C.muted, 'left', 500, 2.6);
  label(ctx, '01 / 02', W - 126, 2062, 24, C.gold, 'right', 600, 3.0, FONT_MONO);
  label(ctx, 'PELICAN BAY · OBSERVATORY PRESS', 126, 2108, 19, C.dim, 'left', 500, 3.0, FONT_MONO);
}

function drawSourceStar(ctx, x, y, r, color, glow = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4.6);
  g.addColorStop(0, hexA(color, 0.6 * glow));
  g.addColorStop(0.35, hexA(color, 0.2 * glow));
  g.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = hexA(color, 0.95);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(x - r * 0.22, y - r * 0.22, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
}

function drawStarMap(ctx, lang, currency, data) {
  const yb = data.yearbook;
  const d = data.derived;
  const v = d.view(lang);
  const U = UI[lang] || UI.zh;

  drawBackground(ctx, 'starmap');
  drawHeader(ctx, lang, 'STAR MAP · 02', U.poster_starTitle, lang === 'zh' ? '十二个月星环与来源星团' : 'Twelve monthly orbits & source clusters');

  const cx = 800;
  const cy = 1124;
  const R0 = 452;
  const maxBar = 154;
  const tickOuter = R0 + maxBar + 18;
  const labelR = tickOuter + 42;
  const maxVal = Math.max(1, d.maxMonth?.valueAll || 1);
  const months = d.months;

  // orbit rings
  ctx.save();
  ctx.strokeStyle = 'rgba(255,226,154,0.22)';
  ctx.lineWidth = 1.6;
  for (const r of [R0 - 44, R0, R0 + maxBar + 18]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([4, 10]);
  ctx.strokeStyle = 'rgba(89,227,255,0.18)';
  ctx.beginPath();
  ctx.arc(cx, cy, R0 + maxBar * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // 120 ticks around the outer ring
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const r1 = tickOuter - 12;
    const r2 = tickOuter + (i % 10 === 0 ? 9 : 4);
    ctx.strokeStyle = i % 10 === 0 ? 'rgba(255,190,92,0.45)' : 'rgba(160,190,230,0.22)';
    ctx.lineWidth = i % 10 === 0 ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.restore();

  // Month sectors: labels, tracks, bars
  const start = -Math.PI / 2 + 0.26;
  for (let i = 0; i < 12; i++) {
    const m = months[i];
    const a = start + (i / 12) * Math.PI * 2;
    const val = m.valueAll;
    const ratio = val / maxVal;
    const barLen = val > 0 ? Math.max(14, ratio * maxBar) : 0;
    const isPeak = m === d.maxMonth;
    const barColor = isPeak ? '#ffbe5c' : i >= 8 ? '#7fe9ff' : '#8fa9ff';
    const barColor2 = isPeak ? '#ff8a5c' : i >= 8 ? '#59e3ff' : '#b48bff';

    // radial guide
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    // track
    rr(ctx, R0, -5, maxBar + 16, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.fill();
    if (barLen > 0) {
      const g = ctx.createLinearGradient(R0, 0, R0 + barLen, 0);
      g.addColorStop(0, hexA(barColor2, 0.55));
      g.addColorStop(1, barColor);
      rr(ctx, R0 + 2, -9, barLen, 18, 9);
      ctx.fillStyle = g;
      ctx.fill();
      // glowing cap
      ctx.fillStyle = barColor;
      ctx.beginPath();
      ctx.arc(R0 + 2 + barLen, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hexA(barColor, 0.25);
      ctx.beginPath();
      ctx.arc(R0 + 2 + barLen, 0, 18, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // true zero: a hollow marker, never a bar and never a fabricated value
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(R0 + 2, 0, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // month label + value (upright)
    const lr = labelR;
    const lx = cx + Math.cos(a) * lr;
    const ly = cy + Math.sin(a) * lr;
    const mlab = lang === 'zh' ? m.labelZh : m.labelEn;
    const align = Math.cos(a) > 0.25 ? 'left' : Math.cos(a) < -0.25 ? 'right' : 'center';
    label(ctx, mlab, lx, ly + 8, 29, isPeak ? C.goldSoft : '#d6e1f2', align, isPeak ? 750 : 600, 0.8);
    if (val > 0 && (ratio > 0.28 || isPeak)) {
      label(ctx, fmtToken(val, lang), lx, ly + 38, 20, isPeak ? C.gold : C.muted, align, 500, 0.5, FONT_MONO);
    }
  }

  // Source star cluster: deterministic orbits inside the ring
  const rng = mulberry32(20261227);
  const sources = d.sources;
  const top3 = d.topSources;
  const topNames = new Set(top3.map((s) => s.id));
  const stars = [];
  // Core star positions for top 3: fixed anchor angles for balanced callouts
  const anchorAngles = [-2.18, -0.52, 2.38];
  top3.forEach((s, i) => {
    const a = anchorAngles[i];
    const rr0 = 236 - i * 18;
    stars.push({ src: s, x: cx + Math.cos(a) * rr0, y: cy + Math.sin(a) * rr0, r: 14 - i * 1.6, top: i + 1, a, rr0 });
  });
  // Others: seeded polar scatter in annulus 168..318, avoid top-3 zones
  const others = sources.filter((s) => !topNames.has(s.id));
  others.forEach((s, i) => {
    let best = null;
    for (let k = 0; k < 14; k++) {
      const a = rng() * Math.PI * 2;
      const rad = 170 + rng() * 150;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      let ok = true;
      for (const o of stars) {
        const dx = x - o.x;
        const dy = y - o.y;
        if (dx * dx + dy * dy < 58 * 58) {
          ok = false;
          break;
        }
      }
      if (ok || k === 13) {
        best = { x, y, a, rad };
        break;
      }
    }
    const r = 3.2 + Math.sqrt(Math.max(0.04, s.share_pct || 0.05)) * 3.6;
    stars.push({ src: s, x: best.x, y: best.y, r: Math.min(11, r), top: 0, a: best.a, rr0: best.rad });
  });

  // faint constellation threads between core stars
  ctx.save();
  ctx.strokeStyle = 'rgba(255,226,154,0.2)';
  ctx.lineWidth = 1.3;
  const tops = stars.filter((s) => s.top > 0);
  for (let i = 0; i < tops.length; i++) {
    for (let j = i + 1; j < tops.length; j++) {
      ctx.beginPath();
      ctx.moveTo(tops[i].x, tops[i].y);
      ctx.lineTo(tops[j].x, tops[j].y);
      ctx.stroke();
    }
  }
  ctx.restore();

  // non-top stars first
  for (const s of stars.filter((s) => !s.top)) {
    drawSourceStar(ctx, s.x, s.y, s.r, s.src.color || '#9fd8ff', 0.8);
  }

  // central glass disc with annual total
  ctx.save();
  const discR = 138;
  const dg = ctx.createRadialGradient(cx, cy - 20, 0, cx, cy, discR);
  dg.addColorStop(0, 'rgba(22,40,78,0.96)');
  dg.addColorStop(1, 'rgba(6,12,28,0.96)');
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,92,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,154,0.22)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, discR - 12, 0, Math.PI * 2);
  ctx.stroke();
  // central radial glow
  const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, discR);
  cg.addColorStop(0, 'rgba(255,190,92,0.16)');
  cg.addColorStop(1, 'rgba(255,190,92,0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, U.poster_centerTotal, cx, cy - 34, 24, C.muted, 'center', 600, 2.2);
  goldText(ctx, v.totalToken, cx, cy + 42, 68, 750, FONT_SANS, 'center', discR * 1.62, -1.5);
  label(ctx, `${fmtDate(yb.summary.first_day)} — ${fmtDate(yb.summary.last_day)}`, cx, cy + 84, 18, C.dim, 'center', 500, 0.6, FONT_MONO);
  ctx.restore();

  // top 3 stars on top
  for (const s of tops) {
    // orbit ring around the star
    ctx.strokeStyle = hexA(s.src.color || '#ffbe5c', 0.55);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r + 11, 0, Math.PI * 2);
    ctx.stroke();
    drawSourceStar(ctx, s.x, s.y, s.r, s.src.color || '#ffbe5c', 1.2);
  }

  // Callout boxes with leader lines for top 3 sources
  const boxes = [
    { x: 84, y: 726, w: 396, h: 118, align: 'left', anchor: 'right' },
    { x: 1120, y: 760, w: 396, h: 118, align: 'left', anchor: 'left' },
    { x: 1120, y: 1284, w: 396, h: 118, align: 'left', anchor: 'left' },
  ];
  // Determine which top star is nearest each box; assign leftmost star to box 0, etc.
  const sortedTops = tops.slice().sort((a, b) => a.x - b.x);
  const assignment = [sortedTops[0], sortedTops[2], sortedTops[1]];
  for (let i = 0; i < 3; i++) {
    const s = assignment[i];
    const b = boxes[i];
    if (!s) continue;
    const ex = b.anchor === 'right' ? b.x + b.w : b.x;
    const ey = b.y + b.h / 2;
    // elbow leader
    ctx.save();
    ctx.strokeStyle = hexA(s.src.color || '#ffbe5c', 0.72);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    const midX = b.anchor === 'right' ? ex + 34 : ex - 34;
    ctx.lineTo(midX, ey);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.fillStyle = s.src.color || '#ffbe5c';
    ctx.beginPath();
    ctx.arc(ex, ey, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // card
    ctx.save();
    rr(ctx, b.x, b.y, b.w, b.h, 20);
    const cg2 = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
    cg2.addColorStop(0, 'rgba(14,28,56,0.94)');
    cg2.addColorStop(1, 'rgba(7,14,30,0.94)');
    ctx.fillStyle = cg2;
    ctx.fill();
    ctx.strokeStyle = hexA(s.src.color || '#ffbe5c', 0.52);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // colour stripe
    ctx.fillStyle = s.src.color || '#ffbe5c';
    rr(ctx, b.x + 18, b.y + 22, 6, b.h - 44, 3);
    ctx.fill();
    label(ctx, `TOP ${s.top} · ${lang === 'zh' ? '来源' : 'SOURCE'}`, b.x + 42, b.y + 38, 19, C.muted, 'left', 600, 2.2, FONT_MONO);
    const nm = sourceName(s.src, lang);
    fitFont(ctx, nm, 700, 34, FONT_SANS, b.w - 70, 0.2);
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ivory;
    ctx.fillText(nm, b.x + 42, b.y + 76);
    const meta = `${fmtToken(s.src.total, lang)} · ${fmtPct(s.src.share_pct, 2)}`;
    label(ctx, meta, b.x + 42, b.y + 104, 22, hexA(s.src.color || '#ffbe5c', 0.95), 'left', 600, 0.8, FONT_MONO);
    ctx.restore();
  }

  // Legend row below chart
  label(ctx, lang === 'zh' ? '轨道留白处为零值' : 'Blank orbit = true zero', 126, 1986, 21, C.dim, 'left', 500, 1.6);
  label(ctx, `${lang === 'zh' ? '来源星团' : 'Source cluster'} · ${sources.length}`, W - 126, 1986, 21, C.dim, 'right', 500, 1.6);

  // Footer
  ctx.fillStyle = 'rgba(255,190,92,0.28)';
  ctx.fillRect(120, 2022, W - 240, 1.5);
  label(ctx, U.poster_footStar, 126, 2076, 24, C.muted, 'left', 500, 2.6);
  label(ctx, '02 / 02', W - 126, 2076, 24, C.gold, 'right', 600, 3.0, FONT_MONO);
  label(ctx, 'PELICAN BAY · OBSERVATORY PRESS', 126, 2118, 19, C.dim, 'left', 500, 3.0, FONT_MONO);
}

function renderCanvas(kind, lang, currency, data, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(scale, scale);
  if (kind === 'starmap') drawStarMap(ctx, lang, currency, data);
  else drawLedger(ctx, lang, currency, data);
  ctx.restore();
  return canvas;
}

export function getPosterCanvas(kind, lang, currency, data, preview = false) {
  const k = `${kind}|${lang}|${currency}|${preview ? 'p' : 'f'}`;
  if (cache.has(k)) return cache.get(k);
  const canvas = renderCanvas(kind, lang, currency, data, preview ? 0.5 : 1);
  cache.set(k, canvas);
  return canvas;
}

export function getPosterPreviewUrl(kind, lang, currency, data) {
  const key = `url|${kind}|${lang}|${currency}`;
  if (cache.has(key)) return cache.get(key);
  const canvas = getPosterCanvas(kind, lang, currency, data, true);
  const url = canvas.toDataURL('image/jpeg', 0.9);
  cache.set(key, url);
  return url;
}

export async function exportPoster(kind, lang, currency, data, opts = {}) {
  const k = kind === 'starmap' ? 'starmap' : 'ledger';
  const canvas = getPosterCanvas(k, lang, currency, data, false);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Poster blob is empty'))), 'image/png');
  });
  const filename = `token-yearbook-2026-${k === 'ledger' ? 'ledger' : 'starmap'}-${lang}.png`;
  if (opts.download !== false) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch (_) {}
    }, 5000);
  }
  const dataUrl = canvas.toDataURL('image/png');
  return {
    kind: k,
    lang,
    currency,
    width: canvas.width,
    height: canvas.height,
    filename,
    bytes: blob.size,
    blob,
    dataUrl,
  };
}

export function clearPosterCache() {
  cache.clear();
}
