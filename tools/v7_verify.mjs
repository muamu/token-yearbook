// Sequential single-browser verification capture for V7 polish across all 6 chapters + MC0/MC2 match cuts.
import { chromium, CHROME_SHELL as EXE } from './_env.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAPTERS } from '../src/core/timeline.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.QA_PORT || 4202);
const outDir = path.join(ROOT, 'screenshots', 'v7_verify');
fs.mkdirSync(outDir, { recursive: true });

const T = (id, local) => CHAPTERS.find((c) => c.id === id).start + local;

const SHOTS = [
  // Blackhole & MC0
  { name: '01_mc0_u075', t: 12.125, opts: { lang: 'zh', mode: 'cinema', subtitleOff: true } },
  { name: '02_mc0_u098', t: 12.47, opts: { lang: 'zh', mode: 'cinema', subtitleOff: true } },
  { name: '03_bh_t005', t: T('blackhole', 0.05), opts: { lang: 'zh', mode: 'cinema', forceScene: true, subtitleOff: true } },
  { name: '04_bh_spec_18s', t: T('blackhole', 5.5), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '05_bh_cinema_25s', t: T('blackhole', 12.5), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '06_bh_inter_25s', t: T('blackhole', 12.5), opts: { lang: 'zh', mode: 'interactive', forceScene: true, puzzleActive: true } },
  // Galaxy
  { name: '07_gx_proj_cb', t: T('galaxy', 8.6), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '08_gx_spec_195', t: T('galaxy', 19.5), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '09_gx_spec_211', t: T('galaxy', 21.1), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '10_gx_cinema_54s', t: T('galaxy', 23.5), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // MC2 & Ocean (Suneater underwater + surf + whale + cinema puzzle)
  { name: '11_mc2_u005', t: 56.07, opts: { lang: 'zh', mode: 'cinema', subtitleOff: true } },
  { name: '12_mc2_u095', t: 57.42, opts: { lang: 'zh', mode: 'cinema', subtitleOff: true } },
  { name: '13_ocn_uw_020', t: T('ocean', 0.20), opts: { lang: 'zh', mode: 'cinema', forceScene: true, subtitleOff: true } },
  { name: '14_ocn_uw_180', t: T('ocean', 1.80), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '15_ocn_breach_30', t: T('ocean', 2.95), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '16_ocn_surf_52', t: T('ocean', 5.2), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '17_ocn_whale_94', t: T('ocean', 9.4), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '18_ocn_cinema_76', t: T('ocean', 18.2), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // Clockwork
  { name: '19_cw_waves_26', t: T('clockwork', 2.6), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '20_cw_cinema_93', t: T('clockwork', 13.0), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  // AGI Finale
  { name: '21_agi_diamond_005', t: T('agi', 0.05), opts: { lang: 'zh', mode: 'cinema', forceScene: true, subtitleOff: true } },
  { name: '22_agi_tess_135', t: T('agi', 1.35), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '23_agi_jump_45', t: T('agi', 4.5), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '24_agi_morph_815', t: T('agi', 8.15), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '25_agi_morph_905', t: T('agi', 9.05), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
  { name: '26_agi_cards_120', t: T('agi', 12.0), opts: { lang: 'zh', mode: 'cinema', forceScene: true } },
];

const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 700));

let browser;
const errors = [];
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
  await page.goto(`http://127.0.0.1:${PORT}/index.html?mode=cinema&lang=zh&qa=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__FILM__ && window.__FILM__.ready, null, { timeout: 30000 });
  await page.waitForTimeout(400);

  for (const s of SHOTS) {
    await page.evaluate(async ({ t, opts }) => {
      await window.__FILM__.setTime(t, opts || {});
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, { t: s.t, opts: s.opts });
    const file = path.join(outDir, `${s.name}.png`);
    await page.screenshot({ path: file, type: 'png', animations: 'allow' });
    const sz = fs.statSync(file).size;
    console.log(`CAPTURED ${s.name} t=${s.t.toFixed(2)}s (${Math.round(sz / 1024)}KB)`);
  }

  // Also test underwater audio factor hook in ocean scene!
  const uwCheck = await page.evaluate(async () => {
    await window.__FILM__.setTime(57.7, { mode: 'cinema', forceScene: true });
    const uw0 = window.__FILM__.activeScene?.underwaterFactor ?? null;
    await window.__FILM__.setTime(62.5, { mode: 'cinema', forceScene: true });
    const uw1 = window.__FILM__.activeScene?.underwaterFactor ?? null;
    return { uw0, uw1 };
  });
  console.log('UNDERWATER_FACTOR_CHECK:', JSON.stringify(uwCheck));

  // Export receipt & starmap poster PNGs for razor-sharp text inspection
  const posters = await page.evaluate(async () => {
    const receipt = await window.__FILM__.exportPoster('receipt', 'zh');
    const starmap = await window.__FILM__.exportPoster('starmap', 'zh');
    return { receipt, starmap };
  });
  for (const [k, url] of Object.entries(posters)) {
    const b64 = url.split(',')[1];
    const p = path.join(outDir, `poster_${k}_zh.png`);
    fs.writeFileSync(p, Buffer.from(b64, 'base64'));
    console.log(`POSTER ${k} -> ${Math.round(fs.statSync(p).size / 1024)}KB`);
  }

  const filmErrs = await page.evaluate(() => window.__FILM_ERRORS__ || []);
  errors.push(...filmErrs);
} finally {
  await browser?.close();
  server?.kill();
}

console.log(`DONE shots=${SHOTS.length} errors=${errors.length}`);
if (errors.length) {
  console.error('ERRORS:', errors.slice(0, 15));
  process.exitCode = 1;
}
