// Sequential single-browser deterministic screenshot capture (V5 112.5s 16:9 cinema timeline).
// Usage: node tools/qa_capture.mjs <roundName> [onlyShotFilter]
import { chromium, CHROME_SHELL as EXE } from './_env.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAPTERS } from '../src/core/timeline.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.QA_PORT || 4199);
const round = process.argv[2] || 'v5_r1';
const filter = (process.argv[3] && !process.argv[3].startsWith('--')) ? process.argv[3] : '';
const outDir = path.join(ROOT, 'screenshots', round);
fs.mkdirSync(outDir, { recursive: true });

const T = (id, local) => {
  const ch = CHAPTERS.find((c) => c.id === id);
  return ch.start + local;
};
const MC = (id, offset = 0.75) => {
  const ch = CHAPTERS.find((c) => c.id === id);
  return ch.end - 1.5 + offset;
};

const ALL_SHOTS = [
  // Prologue 0–12.5s (anatomy pelican on bicycle, 3D total-token shatter -> wheel MC0)
  { name: '00a_pr_blueprint_08', t: T('prologue', 0.8), opts: { lang: 'zh', forceScene: true } },
  { name: '00b_pr_holo_28', t: T('prologue', 2.8), opts: { lang: 'zh', forceScene: true } },
  { name: '00c_pr_ignition_48', t: T('prologue', 4.8), opts: { lang: 'zh', forceScene: true } },
  { name: '00d_pr_num_hero_zh_76', t: T('prologue', 7.6), opts: { lang: 'zh', forceScene: true } },
  { name: '00e_pr_num_hero_en_76', t: T('prologue', 7.6), opts: { lang: 'en', forceScene: true } },
  { name: '00f_pr_num_shatter_96', t: T('prologue', 9.6), opts: { lang: 'zh', forceScene: true } },
  { name: '00g_pr_wheel_anchor_123', t: T('prologue', 12.3), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  { name: '00z_mc0_1_u25', t: MC('prologue', 0.375), opts: { lang: 'zh' } },
  { name: '00z_mc0_2_u50', t: MC('prologue', 0.75), opts: { lang: 'zh' } },
  { name: '00z_mc0_3_u75', t: MC('prologue', 1.125), opts: { lang: 'zh' } },

  // Blackhole 12.5–30.0s (singularity-skiff pelican, glowing fused spectral halos, seamless MC1 twin cores)
  { name: '01a_bh_horizon_04', t: T('blackhole', 0.4), opts: { lang: 'zh', forceScene: true } },
  { name: '01b_bh_pullback_22', t: T('blackhole', 2.2), opts: { lang: 'zh', forceScene: true } },
  { name: '01c_bh_skiff_46', t: T('blackhole', 4.6), opts: { lang: 'zh', forceScene: true } },
  { name: '01d_bh_halos_zh_76', t: T('blackhole', 7.6), opts: { lang: 'zh', forceScene: true } },
  { name: '01e_bh_halos_en_76', t: T('blackhole', 7.6), opts: { lang: 'en', forceScene: true } },
  { name: '01f_bh_halos_orbit_96', t: T('blackhole', 9.6), opts: { lang: 'zh', forceScene: true } },
  { name: '01g_bh_puzzle_122', t: T('blackhole', 12.2), opts: { lang: 'zh', mode: 'interactive', puzzleActive: true, forceScene: true } },
  { name: '01h_bh_pair_pre_155', t: T('blackhole', 15.5), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  { name: '01i_bh_pair_anchor_173', t: T('blackhole', 17.3), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  { name: '01z_mc1_a_enter', t: MC('blackhole', 0.25), opts: { lang: 'zh' } },
  { name: '01z_mc1_b_mid', t: MC('blackhole', 0.75), opts: { lang: 'zh' } },
  { name: '01z_mc1_c_exit', t: MC('blackhole', 1.25), opts: { lang: 'zh' } },

  // Galaxy 30.0–57.5s (astral-starboard, 10 world-space 3D project galaxies one-by-one tour, billing shatter)
  { name: '02a_gx_pair_anchor_01', t: T('galaxy', 0.1), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  { name: '02b_gx_starboard_20', t: T('galaxy', 2.0), opts: { lang: 'zh', forceScene: true } },
  { name: '02c_gx_proj_top1_42', t: T('galaxy', 4.2), opts: { lang: 'zh', forceScene: true } },
  { name: '02d_gx_proj_fomo_64', t: T('galaxy', 6.4), opts: { lang: 'zh', forceScene: true } },
  { name: '02e_gx_proj_codebuddy_86', t: T('galaxy', 8.6), opts: { lang: 'zh', forceScene: true } },
  { name: '02f_gx_proj_tradfi_106', t: T('galaxy', 10.6), opts: { lang: 'zh', forceScene: true } },
  { name: '02g_gx_proj_mv_124', t: T('galaxy', 12.4), opts: { lang: 'zh', forceScene: true } },
  { name: '02h_gx_overview_146', t: T('galaxy', 14.6), opts: { lang: 'zh', forceScene: true } },
  { name: '02i_gx_billing_zh_172', t: T('galaxy', 17.2), opts: { lang: 'zh', currency: 'CNY', forceScene: true } },
  { name: '02j_gx_billing_usd_en_172', t: T('galaxy', 17.2), opts: { lang: 'en', currency: 'USD', forceScene: true } },
  { name: '02k_gx_billing_shatter_192', t: T('galaxy', 19.2), opts: { lang: 'zh', currency: 'CNY', forceScene: true } },
  { name: '02l_gx_filter_uv_205', t: T('galaxy', 20.5), opts: { lang: 'zh', forceScene: true } },
  { name: '02m_gx_puzzle_224', t: T('galaxy', 22.4), opts: { lang: 'zh', mode: 'interactive', puzzleActive: true, forceScene: true } },
  { name: '02n_gx_tail_anchor_272', t: T('galaxy', 27.2), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  { name: '02z_mc2_a_enter', t: MC('galaxy', 0.35), opts: { lang: 'zh' } },
  { name: '02z_mc2_b_mid', t: MC('galaxy', 0.75), opts: { lang: 'zh' } },
  { name: '02z_mc2_c_exit', t: MC('galaxy', 1.15), opts: { lang: 'zh' } },

  // Ocean 57.5–80.0s (towering colored waves, SURFING pelican, welded whale, rightmost 12.19 peak)
  { name: '03a_oc_crest_04', t: T('ocean', 0.4), opts: { lang: 'zh', forceScene: true } },
  { name: '03b_oc_surf_surge_28', t: T('ocean', 2.8), opts: { lang: 'zh', forceScene: true } },
  { name: '03c_oc_surf_120_52', t: T('ocean', 5.2), opts: { lang: 'zh', forceScene: true } },
  { name: '03d_oc_whale_rise_82', t: T('ocean', 8.2), opts: { lang: 'zh', forceScene: true } },
  { name: '03e_oc_whale_apex_zh_100', t: T('ocean', 10.0), opts: { lang: 'zh', forceScene: true } },
  { name: '03f_oc_whale_apex_en_100', t: T('ocean', 10.0), opts: { lang: 'en', forceScene: true } },
  { name: '03g_oc_520_shatter_116', t: T('ocean', 11.6), opts: { lang: 'zh', forceScene: true } },
  { name: '03h_oc_whale_dive_126', t: T('ocean', 12.6), opts: { lang: 'zh', forceScene: true } },
  { name: '03i_oc_rightmost_1219_148', t: T('ocean', 14.8), opts: { lang: 'zh', forceScene: true } },
  { name: '03j_oc_rightmost_1219_en_156', t: T('ocean', 15.6), opts: { lang: 'en', forceScene: true } },
  { name: '03k_oc_puzzle_178', t: T('ocean', 17.8), opts: { lang: 'zh', mode: 'interactive', puzzleActive: true, hint: 1, forceScene: true } },
  { name: '03l_oc_ripple_anchor_222', t: T('ocean', 22.2), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  { name: '03z_mc3_a_enter', t: MC('ocean', 0.35), opts: { lang: 'zh' } },
  { name: '03z_mc3_b_mid', t: MC('ocean', 0.75), opts: { lang: 'zh' } },
  { name: '03z_mc3_c_exit', t: MC('ocean', 1.15), opts: { lang: 'zh' } },

  // Clockwork 80.0–97.5s (quantum-glider, calls, sessions shatter -> ruby star MC4)
  { name: '04a_cw_dial_03', t: T('clockwork', 0.3), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  { name: '04b_cw_macro_18', t: T('clockwork', 1.8), opts: { lang: 'zh', forceScene: true } },
  { name: '04c_cw_calls_zh_52', t: T('clockwork', 5.2), opts: { lang: 'zh', forceScene: true } },
  { name: '04d_cw_calls_en_52', t: T('clockwork', 5.2), opts: { lang: 'en', forceScene: true } },
  { name: '04e_cw_sessions_82', t: T('clockwork', 8.2), opts: { lang: 'zh', forceScene: true } },
  { name: '04f_cw_sessions_shatter_102', t: T('clockwork', 10.2), opts: { lang: 'zh', forceScene: true } },
  { name: '04g_cw_puzzle_132', t: T('clockwork', 13.2), opts: { lang: 'zh', mode: 'interactive', puzzleActive: true, forceScene: true } },
  { name: '04h_cw_ruby_star_173', t: T('clockwork', 17.3), opts: { lang: 'zh', forceScene: true, subtitleOff: true } },
  { name: '04z_mc4_a_enter', t: MC('clockwork', 0.35), opts: { lang: 'zh' } },
  { name: '04z_mc4_b_mid', t: MC('clockwork', 0.75), opts: { lang: 'zh' } },
  { name: '04z_mc4_c_exit', t: MC('clockwork', 1.15), opts: { lang: 'zh' } },

  // AGI 97.5–112.5s (dawn hero total-token + new pelican bicycle bookend + dual posters)
  { name: '05a_agi_hypercube_06', t: T('agi', 0.6), opts: { lang: 'zh', forceScene: true } },
  { name: '05b_agi_monument_low_34', t: T('agi', 3.4), opts: { lang: 'zh', forceScene: true } },
  { name: '05c_agi_monument_pair_zh_62', t: T('agi', 6.2), opts: { lang: 'zh', forceScene: true } },
  { name: '05d_agi_monument_pair_en_62', t: T('agi', 6.2), opts: { lang: 'en', forceScene: true } },
  { name: '05e_finale_cny_zh_118', t: T('agi', 11.8), opts: { lang: 'zh', currency: 'CNY', forceScene: true } },
  { name: '05f_finale_usd_en_118', t: T('agi', 11.8), opts: { lang: 'en', currency: 'USD', forceScene: true } },
];

const shots = filter ? ALL_SHOTS.filter((s) => s.name.includes(filter)) : ALL_SHOTS;
const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 700));

let browser;
const report = { round, shots: [], errors: [], fps: null };
try {
  browser = await chromium.launch({
    executablePath: EXE,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => report.errors.push(`pageerror: ${e.message}`));
  await page.goto(`http://127.0.0.1:${PORT}/index.html?mode=cinema&lang=zh&qa=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__FILM__ && window.__FILM__.ready, null, { timeout: 25000 });
  await page.waitForTimeout(400);

  for (const s of shots) {
    await page.evaluate(async ({ t, opts }) => {
      await window.__FILM__.setTime(t, opts || {});
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, { t: s.t, opts: s.opts });
    const file = path.join(outDir, `${s.name}.png`);
    await page.screenshot({ path: file, type: 'png', animations: 'allow' });
    const sz = fs.statSync(file).size;
    report.shots.push({ name: s.name, t: s.t, bytes: sz });
    console.log(`CAPTURED ${s.name} t=${s.t.toFixed(2)}s (${Math.round(sz / 1024)}KB)`);
  }

  const filmErrs = await page.evaluate(() => window.__FILM_ERRORS__ || []);
  report.errors.push(...filmErrs);
} finally {
  await browser?.close();
  server?.kill();
}

fs.writeFileSync(path.join(outDir, 'qa_report.json'), JSON.stringify(report, null, 2));
console.log(`DONE round=${round} shots=${report.shots.length} errors=${report.errors.length}`);
if (report.errors.length) {
  console.error('ERRORS:', report.errors.slice(0, 10));
  process.exitCode = 1;
}
