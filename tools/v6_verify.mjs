// Sequential single-browser verification capture for V6 Morph2Ghibli pelican + SVG->3D opening.
import { chromium, CHROME_SHELL as EXE } from './_env.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAPTERS } from '../src/core/timeline.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.QA_PORT || 4201);
const outDir = path.join(ROOT, 'screenshots', 'v6_svg_pelican');
fs.mkdirSync(outDir, { recursive: true });

const T = (id, local) => CHAPTERS.find((c) => c.id === id).start + local;

const SHOTS = [
  // Prologue progressive SVG draw-on & exact in-place 3D scan-reveal
  { name: '01_svg_draw_040', t: T('prologue', 0.40), opts: { lang: 'zh', forceScene: true } },
  { name: '02_svg_draw_105', t: T('prologue', 1.05), opts: { lang: 'zh', forceScene: true } },
  { name: '03_svg_draw_165', t: T('prologue', 1.65), opts: { lang: 'zh', forceScene: true } },
  { name: '04_svg_done_200', t: T('prologue', 2.00), opts: { lang: 'zh', forceScene: true } },
  { name: '05_reveal_mid_255', t: T('prologue', 2.55), opts: { lang: 'zh', forceScene: true } },
  { name: '06_reveal_hi_295', t: T('prologue', 2.95), opts: { lang: 'zh', forceScene: true } },
  { name: '07_handoff_340', t: T('prologue', 3.40), opts: { lang: 'zh', forceScene: true } },
  { name: '08_pbr_hero_410', t: T('prologue', 4.10), opts: { lang: 'zh', forceScene: true } },
  { name: '09_num_hero_760', t: T('prologue', 7.60), opts: { lang: 'zh', forceScene: true } },
  { name: '10_wheel_lock_1230', t: T('prologue', 12.30), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  // Other 5 scenes with Morph2Ghibli pelican
  { name: '11_blackhole_skiff', t: T('blackhole', 7.6), opts: { lang: 'zh', forceScene: true } },
  { name: '12_galaxy_starboard', t: T('galaxy', 4.2), opts: { lang: 'zh', forceScene: true } },
  { name: '13_ocean_surf', t: T('ocean', 5.2), opts: { lang: 'zh', forceScene: true } },
  { name: '14_clockwork_glider', t: T('clockwork', 1.8), opts: { lang: 'zh', forceScene: true } },
  { name: '15_agi_bicycle', t: T('agi', 6.2), opts: { lang: 'zh', forceScene: true } },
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
  await page.waitForFunction(() => window.__FILM__ && window.__FILM__.ready, null, { timeout: 25000 });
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

  const filmErrs = await page.evaluate(() => window.__FILM_ERRORS__ || []);
  errors.push(...filmErrs);
} finally {
  await browser?.close();
  server?.kill();
}

console.log(`DONE shots=${SHOTS.length} errors=${errors.length}`);
if (errors.length) {
  console.error('ERRORS:', errors.slice(0, 10));
  process.exitCode = 1;
}
