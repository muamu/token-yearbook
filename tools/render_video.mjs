#!/usr/bin/env node
/**
 * 单进程无盘管道直出视频脚本（Token Yearbook 2026）
 * ------------------------------------------------------------------
 * - 严格单进程 / 单 Worker（遵守仓库硬件保护规范）
 * - 零中间图片文件：Playwright screenshot 返回内存 Buffer，直接 stdin 管道推流至 FFmpeg image2pipe
 * - 自动采集 ocean 场景实际 underwaterFactor 曲线并调用 tools/mix_audio.py（Python 3.12）离线混音与 -14 LUFS 标准化
 * - 封装完成后自动清理临时音轨与曲线 JSON，仅保留目标 MP4
 *
 * 用法：
 *   /opt/homebrew/bin/node tools/render_video.mjs
 *   /opt/homebrew/bin/node tools/render_video.mjs --out output/preview.mp4 --start 50 --duration 4
 *   /opt/homebrew/bin/node tools/render_video.mjs --fps 30 --lang zh --currency CNY --crf 18 --preset medium
 */

import { chromium, CHROME_SHELL as EXE } from './_env.mjs';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_APP = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_EXE = fs.existsSync(CHROME_APP) ? CHROME_APP : EXE;
const USE_CHROME_APP = CHROME_EXE === CHROME_APP;
const FFMPEG = process.env.FFMPEG || '/opt/homebrew/bin/ffmpeg';
const FFPROBE = process.env.FFPROBE || '/opt/homebrew/bin/ffprobe';
const PYTHON = process.env.PYTHON || 'python3.12';
const FILM_DURATION = 94.85;
const OCEAN_START = 50.41;
const OCEAN_END = 67.25;

function parseArgs(argv) {
  const opts = {
    out: path.join(ROOT, 'output', 'token_yearbook_2026_1080p.mp4'),
    fps: 30,
    lang: 'zh',
    currency: 'CNY',
    crf: 18,
    preset: 'medium',
    format: 'jpeg',
    quality: 96,
    start: 0,
    duration: FILM_DURATION,
    keepAudio: false,
    port: Number(process.env.RENDER_PORT || 4231),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--out') opts.out = path.resolve(ROOT, next());
    else if (a === '--fps') opts.fps = Number(next());
    else if (a === '--lang') opts.lang = next() === 'en' ? 'en' : 'zh';
    else if (a === '--currency') opts.currency = next().toUpperCase() === 'USD' ? 'USD' : 'CNY';
    else if (a === '--crf') opts.crf = Number(next());
    else if (a === '--preset') opts.preset = next();
    else if (a === '--format') opts.format = next() === 'png' ? 'png' : 'jpeg';
    else if (a === '--quality') opts.quality = Number(next());
    else if (a === '--start') opts.start = Math.max(0, Number(next()));
    else if (a === '--duration') opts.duration = Number(next());
    else if (a === '--port') opts.port = Number(next());
    else if (a === '--keep-audio') opts.keepAudio = true;
    else throw new Error(`未知参数: ${a}`);
  }
  opts.duration = Math.max(0.1, Math.min(FILM_DURATION - opts.start, opts.duration));
  return opts;
}

async function waitForServer(port, timeoutMs = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/index.html`);
      if (r.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`静态服务端口 ${port} 启动超时`);
}

function fmtSec(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m${String(rem).padStart(2, '0')}s` : `${rem}s`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const totalFrames = Math.max(1, Math.round(opts.duration * opts.fps));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ty-render-'));
  const uwJsonPath = path.join(tmpDir, 'uw_curve.json');
  const mixedWavPath = path.join(tmpDir, 'mixed_audio.wav');
  fs.mkdirSync(path.dirname(opts.out), { recursive: true });

  console.log('🎬 启动 Token Yearbook 2026 无盘直出渲染（单进程）');
  console.log(`  • 输出文件: ${opts.out}`);
  console.log(`  • 画幅规格: 1920x1080 @ ${opts.fps}fps | 区间 [${opts.start.toFixed(2)}s, ${(opts.start + opts.duration).toFixed(2)}s] | 共 ${totalFrames} 帧`);
  console.log(`  • 语言/币种: ${opts.lang} / ${opts.currency} | 管道: ${opts.format}${opts.format === 'jpeg' ? `(q${opts.quality})` : ''} | 编码: libx264 CRF ${opts.crf} (${opts.preset})`);

  const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs')], {
    env: { ...process.env, PORT: String(opts.port), HOST: '127.0.0.1' },
    stdio: 'ignore',
  });

  let browser;
  let ffmpegProc;
  const pageErrors = [];

  try {
    await waitForServer(opts.port);

    browser = await chromium.launch({
      executablePath: CHROME_EXE,
      headless: true,
      args: [
        ...(USE_CHROME_APP ? ['--headless=new'] : []),
        '--use-gl=angle',
        '--use-angle=metal',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--hide-scrollbars',
      ],
    });
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`));

    const url = `http://127.0.0.1:${opts.port}/index.html?lang=${opts.lang}&currency=${opts.currency}&clean=1&qa=1`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__FILM__ && window.__FILM__.ready, null, { timeout: 60000 });
    await page.evaluate(async () => {
      const pre = document.getElementById('preload-overlay');
      if (pre) {
        pre.classList.add('is-done');
        pre.style.display = 'none';
      }
      if (document.fonts?.ready) await document.fonts.ready;
    });

    // 1. 采样 Ocean 场景真实 underwaterFactor 曲线（仅轻计算，不截图）
    console.log('🔊 [1/3] 采样海洋水下声学深度曲线并混音标准化…');
    const uwPoints = await page.evaluate(async ({ s0, s1 }) => {
      const pts = [];
      for (let t = s0; t <= s1; t += 0.1) {
        await window.__FILM__.setTime(t, { lang: 'zh', mode: 'cinema', clean: true, forceScene: true });
        const uw = Number(window.__ENGINE__?.activeScene?.underwaterFactor ?? 0);
        pts.push({ t: Number(t.toFixed(3)), uw: Number(uw.toFixed(4)) });
      }
      return pts;
    }, { s0: OCEAN_START, s1: OCEAN_END });
    fs.writeFileSync(uwJsonPath, JSON.stringify(uwPoints));

    const mixOut = execFileSync(
      PYTHON,
      [
        path.join(ROOT, 'tools/mix_audio.py'),
        '--lang', opts.lang,
        '--uw-curve', uwJsonPath,
        '--out', mixedWavPath,
      ],
      { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 },
    );
    console.log(`  • 混音完成: ${mixOut.trim()}`);

    // 2. 启动 FFmpeg 管道（图像走 stdin，音轨直接复用已标准化的临时 WAV，零中间图片文件）
    console.log('🎞️  [2/3] 逐帧内存管道直出编码中…');
    const isJpeg = opts.format === 'jpeg';
    const ffmpegArgs = [
      '-y',
      '-v', 'error',
      '-f', 'image2pipe',
      '-vcodec', isJpeg ? 'mjpeg' : 'png',
      '-framerate', String(opts.fps),
      '-i', '-',
      ...(opts.start > 0 ? ['-ss', opts.start.toFixed(4)] : []),
      '-t', opts.duration.toFixed(4),
      '-i', mixedWavPath,
      '-map', '0:v:0',
      '-map', '1:a:0',
      '-vf', isJpeg ? 'scale=in_range=full:out_range=tv,format=yuv420p' : 'format=yuv420p',
      '-color_range', 'tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-c:v', 'libx264',
      '-preset', opts.preset,
      '-crf', String(opts.crf),
      '-pix_fmt', 'yuv420p',
      '-profile:v', 'high',
      '-movflags', '+faststart',
      '-af', 'alimiter=limit=0.79:attack=2:release=40:level=false',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-ar', '48000',
      '-ac', '2',
      '-shortest',
      opts.out,
    ];
    ffmpegProc = spawn(FFMPEG, ffmpegArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
    ffmpegProc.stdin.on('error', (err) => {
      if (err.code !== 'EPIPE') console.error('FFmpeg stdin error:', err);
    });

    const tWall0 = Date.now();
    // 预热第 0 帧并暂停后台 rAF _loop，避免与 deterministic setTime() + Metal GPU 读回抢占队列
    await page.evaluate(async ({ t, lang, currency }) => {
      await window.__FILM__.setTime(t, { lang, currency, mode: 'cinema', clean: true });
      window.__ORIG_RAF__ = window.requestAnimationFrame;
      window.requestAnimationFrame = () => 0;
    }, { t: opts.start, lang: opts.lang, currency: opts.currency });

    for (let i = 0; i < totalFrames; i++) {
      const tSec = Math.min(FILM_DURATION - 0.0001, opts.start + i / opts.fps);
      await page.evaluate(async ({ t, lang, currency }) => {
        await window.__FILM__.setTime(t, { lang, currency, mode: 'cinema', clean: true });
      }, { t: tSec, lang: opts.lang, currency: opts.currency });

      const frameBuf = isJpeg
        ? await page.screenshot({ type: 'jpeg', quality: opts.quality, animations: 'allow' })
        : await page.screenshot({ type: 'png', animations: 'allow' });
      const ok = ffmpegProc.stdin.write(frameBuf);
      if (!ok) {
        await once(ffmpegProc.stdin, 'drain');
      }

      if ((i + 1) % 30 === 0 || i === totalFrames - 1) {
        const done = i + 1;
        const elapsed = (Date.now() - tWall0) / 1000;
        const fpsReal = done / Math.max(0.001, elapsed);
        const eta = (totalFrames - done) / Math.max(0.001, fpsReal);
        const pct = ((done / totalFrames) * 100).toFixed(1);
        console.log(
          `  [${String(done).padStart(4, ' ')}/${totalFrames}] ${pct.padStart(5, ' ')}% | t=${tSec.toFixed(2)}s | ${fpsReal.toFixed(2)} fps | 已用 ${fmtSec(elapsed)} | 剩余 ${fmtSec(eta)}`,
        );
      }
    }

    ffmpegProc.stdin.end();
    const [code] = await once(ffmpegProc, 'close');
    if (code !== 0) {
      throw new Error(`FFmpeg 退出码异常: ${code}`);
    }

    const filmErrs = await page.evaluate(() => window.__FILM_ERRORS__ || []);
    if (filmErrs.length) pageErrors.push(...filmErrs);

    const szMb = (fs.statSync(opts.out).size / (1024 * 1024)).toFixed(2);
    console.log(`✅ [3/3] 直出完成: ${opts.out} (${szMb} MB) | 页面错误: ${pageErrors.length}`);
    if (pageErrors.length) {
      console.warn('⚠️  渲染期间捕获到的错误（前 10 条）:', pageErrors.slice(0, 10));
    }

    // 快速校验成片元数据
    const probe = execFileSync(
      FFPROBE,
      ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels', '-of', 'json', opts.out],
      { encoding: 'utf-8' },
    );
    console.log('📊 ffprobe:', probe.trim());
  } finally {
    await browser?.close();
    server?.kill();
    if (!opts.keepAudio) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } else {
      console.log(`ℹ️  保留临时目录: ${tmpDir}`);
    }
  }
}

main().catch((err) => {
  console.error('❌ 渲染失败:', err);
  process.exit(1);
});
