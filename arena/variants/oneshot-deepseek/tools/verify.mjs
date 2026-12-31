// Token Yearbook 2026 · local self-verification harness.
// Usage: node tools/verify.mjs
// If nothing serves this film on 127.0.0.1:4188 (or FILM_URL), the script starts its own
// tools/serve.mjs on the next free port and shuts it down afterwards.
// Performs static source checks + headless-Chrome runtime checks (data, timeline,
// brightness, forbidden copy, unit discipline, poster export, keys, audio, puzzles).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { launchChrome, sleep } from './cdp.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
let BASE = process.env.FILM_URL || 'http://127.0.0.1:4188/';
const PORT = Number(process.env.VERIFY_PORT || 9360);
let serverProc = null;

// A server on the port is only "ours" if it actually serves this film's src/main.js.
async function servesThisFilm(base) {
  try {
    const r = await fetch(base + 'src/main.js', { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return false;
    const t = await r.text();
    return t.includes('__FILM_READY__');
  } catch (_) {
    return false;
  }
}
// Start our own server on an OS-assigned free port and read the port it announces.
function startOwnServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs'), '0'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let buf = '';
    const timer = setTimeout(() => reject(new Error('serve.mjs did not announce a port')), 6000);
    proc.stdout.on('data', (chunk) => {
      buf += chunk.toString();
      const m = buf.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (m) {
        clearTimeout(timer);
        resolve({ proc, port: Number(m[1]) });
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error('serve.mjs exited with code ' + code));
    });
  });
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  const tag = ok ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${name}${detail ? ' — ' + detail : ''}`);
}

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (/\.(js|mjs|html|css)$/.test(ent.name)) out.push(p);
  }
  return out;
}

// ── 1. Static source checks ─────────────────────────────────────────────────
const srcFiles = walk(path.join(ROOT, 'src'));
const srcText = new Map(srcFiles.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const rel = (f) => path.relative(ROOT, f);

const clockHits = [];
for (const [f, txt] of srcText) {
  const lines = txt.split('\n');
  lines.forEach((ln, i) => {
    if (/Math\.random\s*\(|Date\.now\s*\(|performance\.now\s*\(/.test(ln)) clockHits.push(`${rel(f)}:${i + 1}`);
  });
}
check('src 无 Math.random / Date.now / performance.now', clockHits.length === 0, clockHits.slice(0, 6).join(', '));

const powHits = [];
for (const [f, txt] of srcText) {
  const lines = txt.split('\n');
  lines.forEach((ln, i) => {
    if (/Math\.pow/.test(ln)) return;
    const m = ln.match(/(?<![A-Za-z_])pow\s*\(/g);
    if (!m) return;
    // every GLSL pow( must be pow(max(
    const re = /(?<![A-Za-z_])pow\s*\(\s*(max\s*\(|[0-9.]+|[a-zA-Z_][\w.]*)/g;
    let mm;
    while ((mm = re.exec(ln))) {
      if (!/^max\s*\(/.test(mm[1])) powHits.push(`${rel(f)}:${i + 1} → pow(${mm[1]}…`);
    }
  });
}
check('GLSL pow() 均以 max() 或常量作底数', powHits.length === 0, powHits.slice(0, 6).join(' | '));

const assetMiss = [];
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/audio/manifest.json'), 'utf8'));
const mustExist = [];
if (manifest.bgm?.primary) mustExist.push(manifest.bgm.primary);
for (const s of Object.values(manifest.sfx || {})) if (s.src) mustExist.push(s.src);
for (const tr of manifest.voice?.tracks || ['zh', 'en']) {
  for (const c of manifest.voice.cues || []) {
    const src = c.files?.[tr]?.src || (manifest.voice.zhSlotPattern || 'assets/audio/voice/zh/{id}.mp3').replace('{id}', c.id).replace('/zh/', `/${tr}/`);
    mustExist.push(src);
  }
}
for (const p of mustExist) if (!fs.existsSync(path.join(ROOT, p))) assetMiss.push(p);
check('音频资产完整（BGM / SFX / zh+en 旁白）', assetMiss.length === 0, `${mustExist.length} 个文件，缺失 ${assetMiss.length}`);

// ── 2. Runtime checks ───────────────────────────────────────────────────────
if (!(await servesThisFilm(BASE))) {
  try {
    const own = await startOwnServer();
    serverProc = own.proc;
    process.on('exit', () => { try { serverProc && serverProc.kill(); } catch (_) {} });
    BASE = `http://127.0.0.1:${own.port}/`;
  } catch (e) {
    console.log('[FAIL] 本地服务器启动失败：' + (e && e.message));
    process.exit(1);
  }
  for (let i = 0; i < 50 && !(await servesThisFilm(BASE)); i++) await sleep(120);
  console.log(`[info] 自动启动本地服务器：${BASE}`);
  if (!(await servesThisFilm(BASE))) {
    console.log('[FAIL] 本地服务器启动失败');
    process.exit(1);
  }
}

const c = await launchChrome({ port: PORT, profile: '.tmp/chrome-verify' });
const ev = (expr) => c.evaluate(expr);
let fatal = null;

try {
  await c.goto(`${BASE}?clean=1&t=0`);
  await sleep(500);

  const api = await ev(`(() => { const f = window.__FILM__ || {}; return ['setTime','getState','play','pause','exportPoster'].map(k => typeof f[k]).join(','); })()`);
  check('window.__FILM__ 接口', api === 'function,function,function,function,function', api);

  const chapterIds = await ev(`JSON.stringify(window.__FILM__.getState().chapter)`);
  check('初始状态 chapter=prologue', chapterIds.includes('prologue'), chapterIds);

  // Data expectations computed independently from the JSON files.
  const yb = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/yearbook.json'), 'utf8'));
  const billing = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/billing.json'), 'utf8'));
  const viewZh = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getDerived().view('zh'))`));
  const viewEn = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getDerived().view('en'))`));
  const vZhCur = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getDerived().view('zh'))`));
  void vZhCur;

  const fmtToken = (n, lang) => {
    if (lang === 'zh') {
      if (n >= 1e8) {
        const v = n / 1e8;
        return `${v >= 10 ? v.toFixed(1) : v.toFixed(2)}亿`;
      }
      if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
      return Math.round(n).toLocaleString('en-US');
    }
    if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e8) return `${Math.round(n / 1e6)}M`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
    return Math.round(n).toLocaleString('en-US');
  };
  const sumTotal = yb.summary.total;
  check('年度总 Token 与数据一致（zh/en）', viewZh.totalToken === fmtToken(sumTotal, 'zh') && viewEn.totalToken === fmtToken(sumTotal, 'en'), `${viewZh.totalToken} / ${viewEn.totalToken}`);
  check('活跃天 / 会话数 / 调用次数 与数据一致', viewZh.activeDays === String(yb.summary.active_days) && viewZh.sessions === Number(yb.summary.total_sessions).toLocaleString('en-US') && viewZh.calls === `${(yb.summary.calls / 1e4).toFixed(1)}万`, `${viewZh.activeDays} / ${viewZh.sessions} / ${viewZh.calls}`);
  check('英文调用次数单位 K/M', /^[0-9.,]+[KM]$/.test(viewEn.calls), viewEn.calls);

  // Brand families: recompute from models[].
  const modelTotal = yb.models.reduce((s, m) => s + m.total, 0);
  const fam = { deepseek: 0, gemini: 0, step: 0 };
  for (const m of yb.models) {
    const key = `${m.vendor || ''} ${m.model || ''}`;
    if (/deepseek/i.test(key)) fam.deepseek += m.total;
    else if (/gemini/i.test(key)) fam.gemini += m.total;
    else if (/step/i.test(key)) fam.step += m.total;
  }
  const pcts = viewZh.brandFamilies.map((f) => parseFloat(f.pct));
  const expPct = [fam.deepseek, fam.gemini, fam.step].map((v) => Number(((v / modelTotal) * 100).toFixed(2)));
  check('Top3 品牌家族份额动态计算', JSON.stringify(pcts) === JSON.stringify(expPct), `${pcts.join(' / ')} vs ${expPct.join(' / ')}`);
  check('Top3 品牌家族顺序 DeepSeek/Gemini/StepFun', viewZh.brandFamilies.map((f) => f.id).join(',') === 'deepseek,gemini,stepfun', viewZh.brandFamilies.map((f) => f.id).join(','));
  check('品牌家族合计份额', Math.abs(parseFloat(viewZh.brandShareSum) - expPct.reduce((a, b) => a + b, 0)) < 0.06, viewZh.brandShareSum);

  // Top 3 projects with display renames.
  const top3 = [...yb.projects].sort((a, b) => b.total - a.total).slice(0, 3);
  const renameZh = { 'nebula-studio': '星云工作台', 'quant-lab': '量化实验室', 'aurora-notes': '极光笔记' };
  const renameEn = { 'nebula-studio': 'Nebula Studio', 'quant-lab': 'Quant Lab', 'aurora-notes': 'Aurora Notes' };
  const okZhNames = top3.every((p, i) => viewZh.topProjects[i].name === (renameZh[p.name] || p.name) && viewZh.topProjects[i].tokens === fmtToken(p.total, 'zh'));
  const okEnNames = top3.every((p, i) => viewEn.topProjects[i].name === (renameEn[p.name] || p.name) && viewEn.topProjects[i].tokens === fmtToken(p.total, 'en'));
  check('Top3 项目名称映射与数值（zh/en）', okZhNames && okEnNames, viewZh.topProjects.map((p) => `${p.name} ${p.tokens}`).join(' | '));

  // Money & facts.
  const expCny = '¥' + Math.round(billing.apiValue.totalCny).toLocaleString('en-US');
  const expUsd = '$' + Math.round(billing.apiValue.totalUsd).toLocaleString('en-US');
  const moneyZhCny = await ev(`window.__FILM__.getDerived().view('zh').money('CNY')`);
  const moneyZhUsd = await ev(`window.__FILM__.getDerived().view('zh').money('USD')`);
  check('API 折算金额（¥ / $）', moneyZhCny === expCny && moneyZhUsd === expUsd, `${moneyZhCny} / ${moneyZhUsd}`);
  check('费用轻注文案', viewZh.apiNote === 'API 官方标价折算 · 估算' && viewEn.apiNote === 'API Official List Price · Est.', `${viewZh.apiNote} | ${viewEn.apiNote}`);
  check('连击 / 峰值日 / 夜间占比 / 峰值小时', viewZh.streakDays === String(yb.facts.streakDays) && viewZh.peakDay === yb.facts.peakDay && viewZh.peakHour === `${String(yb.facts.peakHour).padStart(2, '0')}:00` && viewZh.nightShare === `${Number(yb.facts.nightSharePct).toFixed(1)}%`, `${viewZh.streakDays}天 ${viewZh.peakDay} ${viewZh.peakDayToken} ${viewZh.peakHour} ${viewZh.nightShare}`);

  // Unit discipline in view strings.
  const zhBlob = JSON.stringify([viewZh.totalToken, viewZh.calls, viewZh.peakDayToken, viewZh.brandFamilies.map((f) => f.tokens), viewZh.topProjects.map((p) => p.tokens), viewZh.peakHourRow, viewZh.lowHourRow]);
  const enBlob = JSON.stringify([viewEn.totalToken, viewEn.calls, viewEn.peakDayToken, viewEn.brandFamilies.map((f) => f.tokens), viewEn.topProjects.map((p) => p.tokens), viewEn.peakHourRow, viewEn.lowHourRow]);
  check('单位纪律：中文视图无 B，英文视图无 亿/万', !/\d\s*B\b/.test(zhBlob) && !/[亿万]/.test(enBlob), '');

  // ── Timeline sweep: chapter mapping, luminance, errors ────────────────────
  const sweep = JSON.parse(await ev(`(async () => {
    const gl = document.getElementById('gl');
    const cv = document.createElement('canvas'); cv.width = 96; cv.height = 54;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const out = [];
    for (let T = 0; T <= 94.8501; T += 0.25) {
      const st = window.__FILM__.setTime(Math.min(T, 94.85));
      g.drawImage(gl, 0, 0, 96, 54);
      const d = g.getImageData(0, 0, 96, 54).data;
      let sum = 0, white = 0; const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) {
        const l = (0.2126 * d[i] + 0.7152 * d[i+1] + 0.0722 * d[i+2]) / 255;
        sum += l; if (l > 0.92) white++;
      }
      out.push([+st.T.toFixed(2), st.chapter, +(sum / n).toFixed(3), +(white / n * 100).toFixed(1)]);
    }
    return JSON.stringify(out);
  })()`));
  const CH = [
    ['prologue', 0, 17.25],
    ['blackhole', 17.25, 30.35],
    ['galaxy', 30.35, 50.41],
    ['ocean', 50.41, 67.25],
    ['clockwork', 67.25, 79.38],
    ['agi', 79.38, 94.85],
  ];
  let chapterBad = 0;
  for (const [T, id] of sweep) {
    const exp = CH.find(([cid, a, b]) => (T >= a && T < b) || (cid === 'agi' && T >= a))[0];
    if (id !== exp) chapterBad++;
  }
  check('全片 0–94.85s 章节映射正确（381 采样点）', chapterBad === 0, `异常 ${chapterBad}`);
  const maxMean = sweep.reduce((m, r) => (r[2] > m[2] ? r : m), sweep[0]);
  const maxWhite = sweep.reduce((m, r) => (r[3] > m[3] ? r : m), sweep[0]);
  const hot = sweep.filter((r) => r[2] > 0.7 || r[3] > 15);
  check('亮度控制（平均亮度 ≤ 0.7，近白像素 ≤ 15%）', hot.length === 0, `峰值 mean=${maxMean[2]} @${maxMean[0]}s，white=${maxWhite[3]}% @${maxWhite[0]}s；超标点 ${hot.map((r) => r[0]).join(',') || '无'}`);
  console.log(`       亮度范围 mean ${Math.min(...sweep.map((r) => r[2]))}–${maxMean[2]}，near-white ≤ ${maxWhite[3]}%`);

  // ── Forbidden copy & unit discipline in visible DOM text ──────────────────
  const domTexts = JSON.parse(await ev(`(async () => {
    const out = [];
    for (const lang of ['zh', 'en']) {
      window.__FILM__.setLang(lang);
      for (const T of [1.6, 6.0, 12.2, 19.0, 23.0, 26.5, 29.5, 32.0, 36.6, 41.0, 45.0, 47.0, 51.5, 56.0, 62.5, 65.0, 66.8, 68.5, 70.0, 73.0, 76.0, 78.5, 80.5, 86.0, 90.5, 93.0]) {
        window.__FILM__.setTime(T);
        out.push([lang, T, document.body.innerText]);
      }
    }
    return JSON.stringify(out);
  })()`));
  const badCopy = [];
  const badUnitZh = [];
  const badUnitEn = [];
  for (const [lang, T, txt] of domTexts) {
    if (/你|您/.test(txt)) badCopy.push(`${lang}@${T}:你/您`);
    if (/\byou\b|\byour\b/i.test(txt)) badCopy.push(`${lang}@${T}:you/your`);
    if (/第[一二三四五六七八九十0-9]+幕|\bACT\s*\d|Chapter\s*\d|序幕|口径/.test(txt)) badCopy.push(`${lang}@${T}:幕/ACT/Chapter/序幕/口径`);
    if (/未覆盖\s*≠\s*0|7\s*月\s*真实\s*0/.test(txt)) badCopy.push(`${lang}@${T}:口号`);
    if (lang === 'zh' && /\d\s*B\b/.test(txt)) badUnitZh.push(`${T}:${(txt.match(/\d\s*B\b/) || [''])[0]}`);
    if (lang === 'en' && /[亿万]/.test(txt)) badUnitEn.push(`${T}:${(txt.match(/.[亿万]./) || [''])[0]}`);
  }
  check('可见文本无违禁词（你/您/you/your、幕/ACT/Chapter/序幕/口径、口号）', badCopy.length === 0, badCopy.slice(0, 5).join(' | '));
  check('DOM 文本单位纪律（zh 无 B，en 无 亿/万）', badUnitZh.length === 0 && badUnitEn.length === 0, `${badUnitZh.slice(0, 3).join(',')} ${badUnitEn.slice(0, 3).join(',')}`);
  // subtitles file itself
  const subs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/subtitles.json'), 'utf8'));
  const subBad = subs.filter((s) => /你|您|\byou\b|\byour\b/i.test(`${s.zh} ${s.en}`));
  check('字幕文件无第二人称', subBad.length === 0, subBad.map((s) => s.id).join(','));

  // ── Poster export ──────────────────────────────────────────────────────────
  const posters = JSON.parse(await ev(`(async () => {
    const out = [];
    for (const kind of ['ledger', 'starmap']) {
      for (const lang of ['zh', 'en']) {
        const r = await window.__FILM__.exportPoster(kind, lang, { download: false, currency: lang === 'zh' ? 'CNY' : 'USD' });
        out.push({ kind, lang, w: r.width, h: r.height, bytes: r.bytes, filename: r.filename, dataUrl: (r.dataUrl || '').slice(0, 22) });
      }
    }
    return JSON.stringify(out);
  })()`));
  const posterOk = posters.length === 4 && posters.every((p) => p.w === 1600 && p.h === 2200 && p.bytes > 200000 && /^token-yearbook-2026-(ledger|starmap)-(zh|en)\.png$/.test(p.filename) && p.dataUrl.startsWith('data:image/png'));
  check('双海报导出 1600×2200 PNG（zh/en）', posterOk, posters.map((p) => `${p.filename} ${p.bytes}B`).join(' | '));

  // ── Keys ──────────────────────────────────────────────────────────────────
  const key = (code) => ev(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: '${code}', bubbles: true, cancelable: true })); return JSON.stringify(window.__FILM__.getState()); })()`);
  await ev(`window.__FILM__.setLang('zh'); window.__FILM__.setCurrency('CNY'); if (window.__FILM__.getState().clean) window.__FILM__.engine.toggleClean(); window.__FILM__.setTime(20);`);
  let st = JSON.parse(await key('KeyL'));
  const langToggled = st.lang === 'en';
  st = JSON.parse(await key('KeyL'));
  const langBack = st.lang === 'zh';
  st = JSON.parse(await key('KeyC'));
  const curToggled = st.currency === 'USD';
  await key('KeyC');
  const before = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getState())`));
  await key('KeyM');
  await key('KeyU');
  const after = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getState())`));
  check('快捷键 L / C 生效，M / U 无效', langToggled && langBack && curToggled && before.mode === after.mode && before.lang === after.lang && before.currency === after.currency, `lang ${langToggled}/${langBack} cur ${curToggled}`);
  st = JSON.parse(await key('ArrowRight'));
  const seekOk = Math.abs(st.T - 25) < 0.05;
  const tAfterArrow = st.T;
  st = JSON.parse(await key('KeyN'));
  const nextOk = st.chapter === 'galaxy' && Math.abs(st.T - 30.35) < 0.05;
  st = JSON.parse(await key('KeyH'));
  const cleanOn = await ev(`document.getElementById('stage').classList.contains('clean')`);
  await key('KeyH');
  const cleanOff = await ev(`!document.getElementById('stage').classList.contains('clean')`);
  check('快捷键 → / N / H', seekOk && nextOk && cleanOn && cleanOff, `→ T=${tAfterArrow.toFixed(2)}，N → ${st.chapter}@${st.T.toFixed(2)}`);
  st = JSON.parse(await key('Space'));
  const playOn = st.playing === true;
  st = JSON.parse(await key('Space'));
  const playOff = st.playing === false;
  check('空格 播放/暂停', playOn && playOff, '');

  // ── HUD invariants: no cinema/interactive or generic/personal toggles ─────
  const hudBad = await ev(`(() => { const t = document.getElementById('topbar').innerText + ' ' + document.getElementById('bottombar').innerText; return /影院|互动|通用|本人|Cinema|Interactive|Personal|Generic/i.test(t) ? t : ''; })()`);
  check('顶栏/底栏无 影院/互动、通用/本人 切换', hudBad === '', hudBad.slice(0, 60));

  // ── Audio: unlock, voice cue, lang switch mid-cue, toggles ────────────────
  await c.goto(`${BASE}?t=1.2`);
  await sleep(300);
  await ev(`document.getElementById('btn-sound').click()`);
  await sleep(250);
  await ev(`window.__FILM__.play()`);
  await sleep(1500);
  let au = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getAudioState())`));
  const unlocked = au.unlocked && au.soundOn && !au.bgmPaused;
  const cueZh = au.activeCue === 's00' && au.activeLang === 'zh';
  await key('KeyL');
  await sleep(400);
  au = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getAudioState())`));
  const cueEn = au.activeCue === 's00' && au.activeLang === 'en' && au.lang === 'en';
  await key('KeyB');
  await sleep(200);
  au = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getAudioState())`));
  const bgmOff = au.bgmOn === false && au.bgmPaused === true;
  await key('KeyB');
  await key('KeyV');
  await sleep(200);
  au = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getAudioState())`));
  const voiceOff = au.voiceOn === false;
  await key('KeyV');
  await ev(`window.__FILM__.pause()`);
  check('音频：解锁、BGM、旁白 s00（zh→en 同步切换）、V/B 开关', unlocked && cueZh && cueEn && bgmOff && voiceOff, `unlocked=${unlocked} cueZh=${cueZh} cueEn=${cueEn} bgmOff=${bgmOff} voiceOff=${voiceOff}`);

  // ── Interactive mode puzzle ────────────────────────────────────────────────
  await c.goto(`${BASE}?mode=interactive&t=26.1`);
  await sleep(400);
  let ps = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getState())`));
  const puzOn = ps.mode === 'interactive' && ps.puzzleActive === true;
  const puzVisible = await ev(`!document.getElementById('puzzle-layer').classList.contains('hidden')`);
  await key('Enter');
  await sleep(200);
  const solvedFlag = await ev(`(() => { const pz = window.__FILM__.engine.puzzle; const panel = document.querySelector('.puzzle-panel'); return !!(pz.solved && panel && panel.classList.contains('solved')); })()`);
  // In playback the solved panel lingers ~0.55 film-seconds, then clears itself.
  await ev(`window.__FILM__.setTime(28.6)`);
  await sleep(200);
  ps = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getState())`));
  check('互动模式谜题激活与 Enter 完成', puzOn && puzVisible && solvedFlag && ps.puzzleActive === false, `solved=${solvedFlag} activeAfter=${ps.puzzleActive}`);
  await c.goto(`${BASE}?mode=cinema&t=26.1`);
  await sleep(300);
  ps = JSON.parse(await ev(`JSON.stringify(window.__FILM__.getState())`));
  const puzHidden = await ev(`document.getElementById('puzzle-layer').classList.contains('hidden') || getComputedStyle(document.getElementById('puzzle-layer')).display === 'none' || getComputedStyle(document.getElementById('puzzle-layer')).visibility === 'hidden'`);
  check('影院模式不显示谜题 UI', ps.puzzleActive === false && puzHidden, '');

  // ── Clean mode param ───────────────────────────────────────────────────────
  await c.goto(`${BASE}?clean=1&t=10`);
  await sleep(300);
  const cleanParam = await ev(`document.getElementById('stage').classList.contains('clean')`);
  check('?clean=1 纯净模式', cleanParam, '');

  // ── Console errors over the whole session ─────────────────────────────────
  check('控制台 0 error / 0 未捕获异常 / 0 404', c.errors.length === 0, c.errors.slice(0, 5).join(' | '));
} catch (err) {
  fatal = err;
  console.log('[FAIL] 验证脚本异常：', err && err.message);
  check('验证脚本完整执行', false, err && err.message);
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n==== 汇总：${results.length - failed.length}/${results.length} 通过 ====`);
if (failed.length) console.log('未通过项：\n' + failed.map((f) => ` - ${f.name} (${f.detail})`).join('\n'));
process.exit(failed.length ? 1 : 0);
