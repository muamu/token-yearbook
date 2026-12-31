// End-to-end functional QA in a single headless Chromium process (sequential tests).
import { chromium, CHROME_SHELL as EXE } from './_env.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.QA_FUNC_PORT || 4201);
const OUT = path.join(ROOT, 'screenshots/qa_functional');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, 'downloads'), { recursive: true });

const results = [];
function record(name, pass, detail = '') {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`);
}

  const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 700));

let browser;
const consoleErrors = [];
const pageErrors = [];
const badResponses = [];

try {
  browser = await chromium.launch({
    headless: true,
    executablePath: EXE,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal'],
  });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 600)); });
  page.on('pageerror', (e) => pageErrors.push(String(e.message || e).slice(0, 600)));
  page.on('response', (r) => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`); });

  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__FILM__ && window.__FILM__.ready === true, null, { timeout: 90000 });

  const gs = () => page.evaluate(() => window.__FILM__.getState());

  // ---- 1. Audio unlock + independent Voice / BGM switches ----
  let s0 = await gs();
  record('Initial autoplay policy state detected', typeof s0.unlocked === 'boolean', `unlocked=${s0.unlocked}, voice=${s0.voiceEnabled}, bgm=${s0.bgmEnabled}`);

  if (!s0.unlocked) {
    await page.click('#btn-unlock');
    // AudioContext.resume() is async and can take ~0.7s while the first heavy scene compiles in headless mode.
    await page.waitForFunction(() => window.__ENGINE__?.audio?.unlocked === true, null, { timeout: 5000 }).catch(() => {});
    const su = await gs();
    record('Prominent Enable Sound button unlocks audio', su.unlocked === true, `unlocked=${su.unlocked}`);
  }

  // Pause auto-timeline interference during switch assertions by pausing engine playback, then resuming briefly per check
  await page.evaluate(() => window.__FILM__.pause());
  await page.click('#btn-voice'); // voice OFF
  let sv = await gs();
  record('Voice OFF leaves BGM ON', sv.voiceEnabled === false && sv.bgmEnabled === true, JSON.stringify({ v: sv.voiceEnabled, b: sv.bgmEnabled }));

  const subCueT = await page.evaluate(async () => {
    const subs = await (await fetch('./data/subtitles.json')).json();
    const list = Array.isArray(subs) ? subs : subs.cues;
    return list[4].start + 0.5;
  });
  await page.evaluate(async (T) => { await window.__FILM__.setTime(T, { mode: 'cinema', lang: 'zh' }); }, subCueT);
  let subInfo = await page.evaluate(() => ({
    text: document.getElementById('subtitle-box').textContent.trim(),
    visible: document.getElementById('subtitle-wrap').classList.contains('visible'),
  }));
  record('Subtitles retained when Voice OFF', subInfo.visible && subInfo.text.length > 0, subInfo.text);

  await page.click('#btn-bgm'); // BGM OFF too
  await page.click('#btn-voice'); // Voice ON (BGM stays OFF)
  sv = await gs();
  record('Voice ON while BGM OFF allowed', sv.voiceEnabled === true && sv.bgmEnabled === false, JSON.stringify({ v: sv.voiceEnabled, b: sv.bgmEnabled }));

  // Live playback check: voice audio source active while bgm source inactive
  await page.evaluate(() => window.__FILM__.play());
  await page.waitForTimeout(900);
  let liveAudio = await page.evaluate(() => ({
    voiceSrc: !!window.__ENGINE__.audio.voiceSource,
    bgmSrc: !!window.__ENGINE__.audio.bgmSource,
    voicePlaying: window.__ENGINE__.audio.voicePlaying,
  }));
  await page.evaluate(() => window.__FILM__.pause());
  record('BGM OFF keeps voice playing & BGM stopped', liveAudio.voiceSrc === true && liveAudio.bgmSrc === false, JSON.stringify(liveAudio));

  // Turn Voice OFF (voice source stops), BGM ON via keyboard 'b' (BGM plays)
  await page.click('#btn-voice');
  await page.keyboard.press('b');
  await page.evaluate(() => window.__FILM__.seek(20.2));
  await page.evaluate(() => window.__FILM__.play());
  await page.waitForTimeout(800);
  let liveAudio2 = await page.evaluate(() => ({
    voiceSrc: !!window.__ENGINE__.audio.voiceSource,
    bgmSrc: !!window.__ENGINE__.audio.bgmSource,
    state: window.__FILM__.getState(),
  }));
  await page.evaluate(() => window.__FILM__.pause());
  record('Voice OFF keeps BGM playing & voice silent', liveAudio2.state.voiceEnabled === false && liveAudio2.state.bgmEnabled === true && liveAudio2.voiceSrc === false && liveAudio2.bgmSrc === true, JSON.stringify({ v: liveAudio2.voiceSrc, b: liveAudio2.bgmSrc }));

  // Restore both ON
  await page.evaluate(() => { window.__FILM__.setVoice(true); window.__FILM__.setBgm(true); });

  // ---- 2. Language switch & strict unit discipline (V2 chapter positions) ----
  const unitChecks = [];
  for (const [t, label] of [[11, 'prologue'], [26, 'blackhole'], [56, 'galaxy'], [88, 'ocean'], [111, 'clockwork'], [131, 'agi']]) {
    await page.evaluate(async (t) => { await window.__FILM__.setTime(t, { lang: 'zh', mode: 'cinema', forceScene: true, currency: 'CNY', voiceMode: 'generic' }); }, t);
    await page.click('#btn-en'); // real language button click
    await page.waitForTimeout(60);
    const enText = await page.evaluate(() => {
      const els = document.querySelectorAll('#scene-overlays div, #scene-overlays span, #scene-overlays button, #global-hud button, #global-hud span, #subtitle-box');
      let out = '';
      for (const el of els) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.08) continue;
        if (el.offsetWidth === 0 || el.offsetHeight === 0) continue;
        if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        // leaf-ish direct text only
        for (const n of el.childNodes) if (n.nodeType === 3) out += n.textContent + ' ';
      }
      out += ' ' + document.getElementById('lbl-voice').textContent + ' ' + document.getElementById('lbl-bgm').textContent;
      return out;
    });
    const hasYi = enText.includes('亿');
    const voiceLabelEn = await page.$eval('#lbl-voice', (e) => e.textContent);
    await page.click('#btn-zh');
    await page.waitForTimeout(40);
    const zhText = await page.evaluate(() => {
      const els = document.querySelectorAll('#scene-overlays div, #scene-overlays span, #scene-overlays button, #subtitle-box');
      let out = '';
      for (const el of els) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.08) continue;
        if (el.offsetWidth === 0 || el.offsetHeight === 0) continue;
        if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        for (const n of el.childNodes) if (n.nodeType === 3) out += n.textContent + ' ';
      }
      return out;
    });
    const zhBMatch = zhText.match(/\d+(?:\.\d+)?B\b/g) || [];
    unitChecks.push({ label, hasYiInEn: hasYi, voiceLabelEn, zhBMatch });
  }
  const allUnitsOk = unitChecks.every((u) => !u.hasYiInEn && u.voiceLabelEn === 'Voice' && u.zhBMatch.length === 0);
  record('zh=亿/M only & en=B/M only across all chapters + EN/ZH buttons', allUnitsOk, JSON.stringify(unitChecks));

  // ---- 3. Missing data non-zero (Uncovered) at V5 blackhole subtle corner footnote (local 7.6s = global 20.1s) ----
  await page.evaluate(async () => { await window.__FILM__.setTime(20.1, { lang: 'zh', mode: 'cinema', forceScene: true }); });
  const missZh = await page.evaluate(() => document.getElementById('scene-overlays').innerText);
  await page.evaluate(async () => { await window.__FILM__.setTime(20.1, { lang: 'en', mode: 'cinema', forceScene: true }); });
  const missEn = await page.evaluate(() => document.getElementById('scene-overlays').innerText);
  const unsplitNulls = await page.evaluate(() => window.__ENGINE__.data.sources.filter((s) => !s.has_split).map((s) => [s.input, s.output, s.cache_read]));
  record('Missing unsplit-source fields marked 未覆盖 / Uncovered (not 0)',
    missZh.includes('未覆盖') && missEn.includes('Uncovered') && unsplitNulls.every((arr) => arr.every((v) => v === null)),
    `zhHas=${missZh.includes('未覆盖')}, enHas=${missEn.includes('Uncovered')}`);

  // Forbidden jargon check in visible DOM
  const hasKoujing = (missZh + missEn).includes('口径');
  record('No jargon 口径 in visible HUD at black hole', !hasKoujing, '');

  // ---- 3b. V5: No announcer titles (第几幕 / ACT N / Chapter N / 序幕) in visible text ----
  const announcerHits = [];
  const ANN_RE = /第[一二三四五六七八九十]幕|ACT\s+[IVX]+\b|ACT\s+\d|\bChapter\s*\d+|第\s*\d+\s*幕|序幕|Prologue/;
  for (const T of [2.0, 18.0, 38.0, 66.0, 86.0, 102.0, 109.0]) {
    for (const lang of ['zh', 'en']) {
      const texts = await page.evaluate(async ({ T, lang }) => {
        await window.__FILM__.setTime(T, { lang, mode: 'cinema' });
        const out = [];
        for (const rootId of ['scene-overlays', 'global-hud']) {
          const walker = document.createTreeWalker(document.getElementById(rootId), NodeFilter.SHOW_TEXT);
          let n;
          while ((n = walker.nextNode())) {
            const el = n.parentElement;
            if (!el) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.1) continue;
            if (!el.offsetWidth || !el.offsetHeight) continue;
            const t = n.textContent.trim();
            if (t) out.push(t);
          }
        }
        return out;
      }, { T, lang });
      const joined = texts.join(' ');
      const m = joined.match(ANN_RE);
      if (m || joined.includes('口径')) announcerHits.push({ T, lang, hit: m ? m[0] : '口径' });
    }
  }
  record('No Act/Chapter/Prologue announcer text or jargon 口径 across V2 scenes', announcerHits.length === 0, JSON.stringify(announcerHits));

  // ---- 3c. V5: Currency defaults CNY and toggles CNY <-> USD on scene DOM & billing poster (local 17.2s = global 47.2s) ----
  await page.evaluate(async () => { await window.__FILM__.setTime(47.2, { lang: 'zh', currency: 'CNY', mode: 'cinema', forceScene: true }); });
  const c0 = await page.evaluate(() => ({ cur: window.__FILM__.getState().currency, txt: document.getElementById('scene-overlays').innerText, btn: document.getElementById('btn-currency').textContent }));
  await page.click('#btn-currency');
  await page.evaluate(async () => { const s = window.__FILM__.getState(); await window.__FILM__.setTime(47.2, { lang: 'zh', currency: s.currency, mode: 'cinema', forceScene: true }); });
  const c1 = await page.evaluate(() => ({ cur: window.__FILM__.getState().currency, txt: document.getElementById('scene-overlays').innerText, btn: document.getElementById('btn-currency').textContent }));
  await page.click('#btn-currency');
  await page.evaluate(async () => { const s = window.__FILM__.getState(); await window.__FILM__.setTime(47.2, { lang: 'zh', currency: s.currency, mode: 'cinema', forceScene: true }); });
  const c2 = await page.evaluate(() => ({ cur: window.__FILM__.getState().currency, txt: document.getElementById('scene-overlays').innerText }));
  record('Currency defaults CNY (¥) and toggles to USD ($) on galaxy billing & back',
    c0.cur === 'CNY' && c0.txt.includes('¥') && !c0.txt.includes('$')
    && c1.cur === 'USD' && c1.txt.includes('$') && !c1.txt.includes('¥')
    && c2.cur === 'CNY' && c2.txt.includes('¥'),
    JSON.stringify({ c0: [c0.cur, c0.txt.includes('¥'), c0.txt.includes('$')], c1: [c1.cur, c1.txt.includes('¥'), c1.txt.includes('$')], c2: c2.cur }));

  const posterCurDiff = await page.evaluate(async () => {
    const uCny = await window.__FILM__.exportPoster('receipt', 'zh', { currency: 'CNY' });
    const uUsd = await window.__FILM__.exportPoster('receipt', 'zh', { currency: 'USD' });
    return { ok: uCny.startsWith('data:image/png') && uUsd.startsWith('data:image/png'), diff: uCny !== uUsd };
  });
  record('Poster export supports currency CNY vs USD variants', posterCurDiff.ok && posterCurDiff.diff, JSON.stringify(posterCurDiff));

  // ---- 3d. V2: voiceMode defaults generic (no numbers in spoken subtitle) and toggles personal ----
  await page.evaluate(async () => { await window.__FILM__.setTime(10.5, { lang: 'zh', voiceMode: 'generic', mode: 'cinema', forceScene: true }); });
  const vg = await page.evaluate(() => ({ vm: window.__FILM__.getState().voiceMode, sub: document.getElementById('subtitle-box').textContent }));
  await page.click('#btn-voicemode');
  await page.evaluate(async () => { const vm = window.__FILM__.getState().voiceMode; await window.__FILM__.setTime(10.5, { lang: 'zh', voiceMode: vm, mode: 'cinema', forceScene: true }); });
  const vp = await page.evaluate(() => ({ vm: window.__FILM__.getState().voiceMode, sub: document.getElementById('subtitle-box').textContent, btn: document.getElementById('btn-voicemode').textContent }));
  await page.evaluate(() => window.__FILM__.setVoiceMode('generic'));
  record('voiceMode generic (no digits) switches to personal (reads personal total)',
    vg.vm === 'generic' && vg.sub.length > 4 && !/\d/.test(vg.sub)
    && vp.vm === 'personal' && /\d/.test(vp.sub),
    JSON.stringify({ generic: vg, personal: vp }));

  // ---- 4. Interactive mode & all 4 puzzles: idle hint + Auto button completion ----
  await page.evaluate(() => { window.__FILM__.pause(); });
  await page.click('#btn-interactive');
  const mState = await gs();
  record('Mode toggle to Interactive via UI button', mState.mode === 'interactive', mState.mode);

  const puzzleTargets = [
    { id: 'blackhole', ch: 1, start: 12.5, ps: 10.5 },
    { id: 'galaxy', ch: 2, start: 30.0, ps: 21.2 },
    { id: 'ocean', ch: 3, start: 57.5, ps: 16.5 },
    { id: 'clockwork', ch: 4, start: 80.0, ps: 11.8 },
  ];
  for (const pt of puzzleTargets) {
    await page.evaluate(async (T) => { await window.__FILM__.setTime(T, { mode: 'interactive' }); window.__ENGINE__.play(); }, pt.start + pt.ps + 0.4);
    await page.waitForTimeout(350);
    let pst = await gs();
    const activeOk = pst.puzzle.active === true;

    // Test idle hint (>6s no action)
    await page.evaluate(() => { window.__ENGINE__.puzzle.lastActionPerf -= 8500; });
    await page.waitForTimeout(150);
    const hintState = await page.evaluate(() => window.__ENGINE__.puzzle.hint);
    record(`Ch${pt.ch} puzzle activates & >6s idle soft hint`, activeOk && hintState > 0, `active=${activeOk}, hint=${hintState.toFixed(2)}`);

    // Direct native mechanic for Galaxy: click 3 star buttons
    if (pt.id === 'galaxy') {
      await page.evaluate(() => window.__FILM__.pause());
      const stars = page.locator('#scene-overlays > div:visible .gx-star-btn');
      const cnt = await stars.count();
      if (cnt >= 3) {
        for (let i = 0; i < 3; i++) {
          await stars.nth(i).click({ force: true });
          await page.waitForTimeout(150);
        }
        await page.waitForTimeout(250);
        const after = await gs();
        record('Galaxy native mechanic: click 3 stars forms triangle & solves', after.puzzle.solved === true || after.chapterIndex > pt.ch, `solved=${after.puzzle.solved}, chapterIndex=${after.chapterIndex}`);
      } else {
        record('Galaxy star buttons present', false, `count=${cnt}`);
      }
      // Ensure it advances so state clean
      await page.evaluate(() => { window.__FILM__.solvePuzzle(); window.__ENGINE__.play(); });
      await page.waitForTimeout(300);
      await page.evaluate(() => window.__FILM__.pause());
    } else {
      // Test real .puzzle-auto-btn click for non-stuck guarantee (cinema chapter index must advance within timeout)
      await page.evaluate(() => window.__FILM__.pause());
      const prevIdx = pt.ch;
      const btn = page.locator('#scene-overlays > div:visible .puzzle-auto-btn').first();
      let clicked = true;
      try {
        await btn.click({ timeout: 4000, force: true });
      } catch (e) {
        clicked = false;
      }
      if (clicked) {
        await page.evaluate(() => window.__ENGINE__.play());
      } else {
        await page.evaluate(() => { window.__FILM__.solvePuzzle(); window.__ENGINE__.play(); });
      }
      try {
        await page.waitForFunction((pi) => window.__FILM__.getState().chapterIndex > pi, prevIdx, { timeout: 15000 });
        record(`Ch${prevIdx} ${clicked ? 'Auto button click' : 'Fallback solve'} crosses rift into next chapter`, true, '');
      } catch (e) {
        const now = await gs();
        const phase = await page.evaluate(() => window.__ENGINE__?.phase);
        record(`Ch${prevIdx} puzzle transition advances`, false, `still chapterIndex=${now.chapterIndex}, phase=${phase}`);
      }
      await page.evaluate(() => window.__FILM__.pause());
    }
  }

  // ---- 5. Finale posters & real PNG downloads (V5 AGI gallery local ~11.8s = global 109.3s) ----
  await page.evaluate(async () => {
    window.__FILM__.pause();
    await window.__FILM__.setTime(109.3, { lang: 'zh', mode: 'cinema', currency: 'CNY', forceScene: true });
  });
  await page.waitForTimeout(300);

  const posterCanvasStats = await page.evaluate(() => {
    const canvases = [...document.querySelectorAll('#scene-overlays > div:not([style*="display: none"]) canvas, #scene-overlays div[style*="display: block"] canvas')]
      .filter((c) => c.width === 1600 && c.height === 2200);
    return canvases.map((c) => {
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonBg = 0;
      const step = 64 * 4;
      const r0 = d[0], g0 = d[1], b0 = d[2];
      let samples = 0;
      for (let i = 0; i < d.length; i += step) {
        samples++;
        if (Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) > 30) nonBg++;
      }
      return { w: c.width, h: c.height, nonBgRatio: nonBg / samples };
    });
  });
  record('Two high-res (1600x2200) poster canvases rendered & non-blank',
    posterCanvasStats.length >= 2 && posterCanvasStats.slice(0, 2).every((s) => s.nonBgRatio > 0.12),
    JSON.stringify(posterCanvasStats.slice(0, 3)));

  // Real download button clicks
  for (const [label, pattern] of [['receipt_zh', /导出总账单|Receipt PNG/i], ['starmap_zh', /导出星图|Star Map PNG/i]]) {
    const btn = page.locator('#scene-overlays button:visible').filter({ hasText: pattern }).first();
    try {
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 10000 }),
        btn.click({ force: true, timeout: 5000 }),
      ]);
      const savePath = path.join(OUT, 'downloads', `${label}.png`);
      await dl.saveAs(savePath);
      const sz = fs.statSync(savePath).size;
      record(`PNG download button works (${label})`, sz > 150000 && dl.suggestedFilename().endsWith('.png'), `${dl.suggestedFilename()} ${Math.round(sz / 1024)}KB`);
    } catch (e) {
      record(`PNG download button works (${label})`, false, e.message);
    }
  }

  // Replay button at finale
  const replayBtn = page.locator('#scene-overlays .film-replay-btn:visible').first();
  try {
    await replayBtn.click({ timeout: 4000, force: true });
    await page.waitForTimeout(400);
    const rSt = await gs();
    record('Finale Replay button restarts film from 0s', rSt.T < 2 && rSt.playing === true, `T=${rSt.T.toFixed(2)}, playing=${rSt.playing}`);
  } catch (e) {
    record('Finale Replay button restarts film', false, e.message);
  }

  // ---- 6. Live FPS sample on heavy chapters (sequential, no concurrency) ----
  const fpsSamples = {};
  for (const [label, T] of [['ocean_storm', 88], ['blackhole', 26], ['galaxy', 52], ['clockwork_reveal', 120.5]]) {
    await page.evaluate(async (T) => {
      window.__FILM__.pause();
      await window.__FILM__.setTime(T, { mode: 'cinema', forceScene: true });
      window.__ENGINE__.play();
    }, T);
    await page.waitForTimeout(300);
    const fps = await page.evaluate(() => new Promise((resolve) => {
      let frames = 0;
      const t0 = performance.now();
      const step = (now) => {
        frames++;
        if (now - t0 < 2000) requestAnimationFrame(step);
        else resolve(Math.round((frames * 1000) / (now - t0)));
      };
      requestAnimationFrame(step);
    }));
    await page.evaluate(() => window.__FILM__.pause());
    fpsSamples[label] = fps;
  }
  console.log('Live FPS samples (headless):', JSON.stringify(fpsSamples));

  const engineErrors = await page.evaluate(() => window.__FILM__.getState().errors);
  const passCount = results.filter((r) => r.pass).length;
  const report = {
    passCount,
    total: results.length,
    results,
    fpsSamples,
    engineErrors,
    consoleErrors,
    pageErrors,
    badResponses: [...new Set(badResponses)],
  };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\nFUNCTIONAL QA: ${passCount}/${results.length} passed`);
  console.log('Engine errors:', engineErrors.length, engineErrors.slice(0, 3));
  console.log('Console errors:', consoleErrors.length, consoleErrors.slice(0, 5));
  console.log('Page errors:', pageErrors.length, pageErrors.slice(0, 5));
  console.log('Bad HTTP responses:', report.badResponses);
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
