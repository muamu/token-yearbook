// Usage: node tools/probe_scenes.mjs <outFolderName> <jsonPlanPath>
import { chromium, CHROME_SHELL as EXE } from './_env.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PROBE_PORT || 4205);
const outName = process.argv[2] || 'probe1';
const planPath = process.argv[3];
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
const outDir = path.join(ROOT, 'screenshots', outName);
fs.mkdirSync(outDir, { recursive: true });

const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 600));

let browser;
const errors = [];
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: EXE,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  let curScene = '';
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${curScene}] console.error: ${m.text().slice(0, 700)}`);
  });
  page.on('pageerror', (e) => errors.push(`[${curScene}] pageerror: ${String(e.stack || e.message).slice(0, 700)}`));

  await page.goto(`http://127.0.0.1:${PORT}/tools/probe.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.readyProbe === true, null, { timeout: 30000 });
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/yearbook.json'), 'utf8'));
  await page.evaluate((d) => { window.__probeData = d; }, data);

  for (const s of plan.scenes) {
    curScene = s.id;
    const p0 = Date.now();
    try {
      const meta = await page.evaluate(async ({ file, data, lang }) => {
        return await window.mountScene(file, data, lang);
      }, { file: `../src/scenes/${s.file}`, data, lang: s.lang || 'zh' });
      if (meta.globalOffset !== undefined) meta.globalOffset = s.globalOffset || 0;
      // warm compile with 2 renders
      await page.evaluate(({ t }) => {
        window.renderSceneAt(t, {}, 0);
        window.renderSceneAt(t, {}, 0.016);
      }, { t: s.shots[0].t });
      for (const sh of s.shots) {
        await page.evaluate(({ t, state, lang }) => {
          if (lang) window.renderSceneAt(t, { ...state, lang }, 0);
          else window.renderSceneAt(t, state || {}, 0);
          window.renderSceneAt(t, { ...(state || {}), lang }, 0);
        }, { t: sh.t, state: sh.state || {}, lang: sh.lang || s.lang || 'zh' });
        await page.screenshot({ path: path.join(outDir, sh.name + '.png') });
      }
      console.log(`SCENE OK ${s.id} (${s.shots.length} shots) ${Date.now() - p0}ms meta=`, JSON.stringify(meta));
      if (s.exportPosters) {
        for (const lang of ['zh', 'en']) {
          for (const kind of ['receipt', 'starmap']) {
            const url = await page.evaluate(async ({ kind, lang, file }) => {
              const m = await import(file);
              return m.renderPosterDataURL(kind, window.__probeData, lang);
            }, { kind, lang, file: `../src/scenes/${s.file}` });
            if (typeof url === 'string' && url.startsWith('data:image/png')) {
              fs.writeFileSync(path.join(outDir, `${kind}_${lang}.png`), Buffer.from(url.split(',')[1], 'base64'));
            }
          }
        }
        await page.evaluate((d) => { window.__probeData = d; }, data).catch(() => {});
      }
    } catch (e) {
      errors.push(`[${s.id}] EXCEPTION: ${e.stack || e.message}`);
      console.log(`SCENE FAIL ${s.id}: ${e.message}`);
    }
  }
  fs.writeFileSync(path.join(outDir, 'probe_errors.json'), JSON.stringify(errors, null, 2));
  console.log('TOTAL PROBE ERRORS:', errors.length);
  for (const e of errors.slice(0, 12)) console.log('---\n', e);
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
