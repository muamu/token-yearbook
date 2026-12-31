// V8 Gate 2: Streamlined single-browser Playwright smoke test + 8 keyframe captures (+ extra sanity frames).
// Usage: /opt/homebrew/bin/node tools/v8_verify.mjs
import { chromium, CHROME_SHELL as EXE } from './_env.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.QA_PORT || 4208);
const outDir = path.join(ROOT, 'screenshots', 'v8_verify');
fs.mkdirSync(outDir, { recursive: true });

// 8 required V8 keyframes + targeted sanity frames for Prologue & 3 Galaxy portals
const SHOTS = [
  // Extra Prologue 3-hit sanity checks
  { name: 'ex_00a_prologue_hit1_70', t: 7.0, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: 'ex_00b_prologue_hit2_100', t: 10.0, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: 'ex_00c_prologue_arch_132', t: 13.2, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // Keyframe 1: Blackhole 3D Top 3 (~24.8s)
  { name: '01_blackhole_top3_248', t: 24.8, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // Keyframe 2: Galaxy 3 portals (36.5s / 40.5s / 44.5s)
  { name: '02a_galaxy_portal1_365', t: 36.5, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '02b_galaxy_portal2_405', t: 40.5, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '02c_galaxy_portal3_445', t: 44.5, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // Keyframe 3: Ocean whale breach peak (~63.5s)
  { name: '03_ocean_whale_peak_635', t: 63.5, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // Keyframe 4: Clockwork 60 gems + calls + night/peak (~75.5s)
  { name: '04_clockwork_gems_755', t: 75.5, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // Keyframe 5: AGI dawn monument + 3D cost + API official list price (~87.0s)
  { name: '05_agi_monument_cost_870', t: 87.0, opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // Keyframe 6: Dual posters finale (~91.5s)
  { name: '06_finale_posters_zh_915', t: 91.5, opts: { lang: 'zh', currency: 'CNY', mode: 'cinema', forceScene: true } },
  // Keyframe 7: English mode + USD switch (Ledger / $ / English names)
  { name: '07_finale_posters_en_usd_915', t: 91.5, opts: { lang: 'en', currency: 'USD', mode: 'cinema', forceScene: true } },
  // Keyframe 8: ?clean=1 recording view (no top bar, no timeline, subtitle kept)
  { name: '08_clean_mode_248', t: 24.8, opts: { lang: 'zh', mode: 'cinema', clean: true, forceScene: true } },
];

const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 700));

let browser;
const errors = [];
const assertions = {};
try {
  browser = await chromium.launch({
    executablePath: EXE,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(`http://127.0.0.1:${PORT}/index.html?lang=zh&qa=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__FILM__ && window.__FILM__.ready, null, { timeout: 35000 });
  await page.waitForTimeout(400);

  // Assert hidden controls on top bar
  assertions.hudControls = await page.evaluate(() => {
    const isHidden = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return true;
      const cs = getComputedStyle(el);
      return el.hidden || cs.display === 'none' || cs.visibility === 'hidden' || el.getBoundingClientRect().width === 0;
    };
    return {
      voiceModeHidden: isHidden('#btn-voicemode'),
      modeSegHidden: isHidden('.mode-seg'),
      cinemaHidden: isHidden('#btn-cinema'),
      interactiveHidden: isHidden('#btn-interactive'),
      defaultMode: window.__FILM__.getState().mode,
      defaultVoiceMode: window.__FILM__.getState().voiceMode,
    };
  });

  // Verify M & U keys are disabled
  assertions.keysDisabled = await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u' }));
    const st = window.__FILM__.getState();
    return { modeAfterM: st.mode, voiceModeAfterU: st.voiceMode };
  });

  // Capture all shots
  for (const s of SHOTS) {
    await page.evaluate(async ({ t, opts }) => {
      await window.__FILM__.setTime(t, opts || {});
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, { t: s.t, opts: s.opts });
    if (s.opts?.clean) await page.waitForTimeout(480);
    const file = path.join(outDir, `${s.name}.png`);
    await page.screenshot({ path: file, type: 'png', animations: 'allow' });
    const sz = fs.statSync(file).size;
    console.log(`CAPTURED ${s.name} t=${s.t.toFixed(2)}s (${Math.round(sz / 1024)}KB)`);
    if (s.name === '08_clean_mode_248') {
      assertions.cleanMode = await page.evaluate(() => {
        const hud = document.getElementById('global-hud');
        const top = document.querySelector('.top-hud');
        const tl = document.querySelector('.timeline-row');
        const sub = document.getElementById('subtitle-wrap');
        return {
          hasIsClean: hud?.classList.contains('is-clean'),
          topOpacity: top ? getComputedStyle(top).opacity : null,
          tlOpacity: tl ? getComputedStyle(tl).opacity : null,
          subOpacity: sub ? getComputedStyle(sub).opacity : null,
          subText: document.getElementById('subtitle-box')?.textContent || '',
        };
      });
    }
  }

  // Export crisp standalone posters (ZH CNY & EN USD) for text QC
  const posters = await page.evaluate(async () => {
    const rZh = await window.__FILM__.exportPoster('receipt', 'zh', { currency: 'CNY' });
    const rEn = await window.__FILM__.exportPoster('receipt', 'en', { currency: 'USD' });
    return { receipt_zh_cny: rZh, receipt_en_usd: rEn };
  });
  for (const [k, url] of Object.entries(posters)) {
    const p = path.join(outDir, `poster_${k}.png`);
    fs.writeFileSync(p, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`POSTER ${k} -> ${Math.round(fs.statSync(p).size / 1024)}KB`);
  }

  // Also test ?clean=1 URL boot
  await page.goto(`http://127.0.0.1:${PORT}/index.html?clean=1&lang=zh&qa=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__FILM__ && window.__FILM__.ready, null, { timeout: 35000 });
  assertions.cleanUrlBoot = await page.evaluate(() => ({
    stateClean: window.__FILM__.getState().clean,
    hasClass: document.getElementById('global-hud')?.classList.contains('is-clean'),
  }));

  const filmErrs = await page.evaluate(() => window.__FILM_ERRORS__ || []);
  errors.push(...filmErrs);
} finally {
  await browser?.close();
  server?.kill();
}

const report = { ok: errors.length === 0, assertions, errors };
fs.writeFileSync(path.join(outDir, 'v8_verify_report.json'), JSON.stringify(report, null, 2));
console.log('ASSERTIONS:', JSON.stringify(assertions, null, 2));
console.log(`DONE shots=${SHOTS.length} errors=${errors.length}`);
if (errors.length) {
  console.error('ERRORS:', errors.slice(0, 15));
  process.exitCode = 1;
}
