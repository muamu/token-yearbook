// Capture N evenly spaced consecutive frames inside one chapter for motion review.
// Usage: node tools/v3_frames.mjs <outName> <chapterId> <localStart> <localEnd> <count> [--subtitle-off]
import { chromium, CHROME_SHELL as EXE } from './_env.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAPTERS } from '../src/core/timeline.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.FRAMES_PORT || 4210);
const [outName, chapterId, ls, le, cnt] = process.argv.slice(2);
const subOff = process.argv.includes('--subtitle-off');
if (!outName || !chapterId || !Number.isFinite(Number(ls))) {
  console.error('Usage: node tools/v3_frames.mjs <outName> <chapterId> <localStart> <localEnd> <count> [--subtitle-off]');
  process.exit(1);
}
const ch = CHAPTERS.find((c) => c.id === chapterId);
if (!ch) { console.error('Unknown chapter', chapterId); process.exit(1); }
const localStart = Number(ls), localEnd = Number(le), count = Math.max(2, Number(cnt) || 8);
const outDir = path.join(ROOT, 'screenshots', outName);
fs.mkdirSync(outDir, { recursive: true });
const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 700));
let browser;
const errors = [];
try {
  browser = await chromium.launch({
    headless: true, executablePath: EXE,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 500)); });
  page.on('pageerror', (e) => errors.push(String(e.stack || e.message).slice(0, 500)));
  await page.goto(`http://127.0.0.1:${PORT}/index.html?qa=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__FILM__ && window.__FILM__.ready === true, null, { timeout: 90000 });
  for (let i = 0; i < count; i++) {
    const lt = localStart + (localEnd - localStart) * (i / (count - 1));
    const T = ch.start + lt;
    const opts = { lang: 'zh', mode: 'cinema', forceScene: true, subtitleOff: subOff };
    await page.evaluate(async ({ T, opts }) => { await window.__FILM__.setTime(T, opts); }, { T, opts });
    await page.waitForTimeout(50);
    const name = `${chapterId}_${lt.toFixed(2).padStart(5, '0')}.png`;
    await page.screenshot({ path: path.join(outDir, name) });
    console.log('OK', name);
  }
  fs.writeFileSync(path.join(outDir, 'frames_errors.json'), JSON.stringify(errors, null, 2));
  console.log('errors:', errors.length);
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
