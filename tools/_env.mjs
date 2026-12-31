// 可移植运行环境解析：所有 QA / 录制脚本共用，避免写死本机绝对路径。
// 优先级：环境变量 > 常见安装位置自动探测。
//   PLAYWRIGHT_MODULE   playwright 包入口（默认尝试 'playwright' 与 ~/node_modules/playwright/index.mjs）
//   CHROME_SHELL        Chrome / Chromium 可执行文件（默认尝试系统 Chrome 与 ms-playwright 缓存）
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();

function pickModule() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, 'playwright', path.join(HOME, 'node_modules/playwright/index.mjs')].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.startsWith('/') || candidate.startsWith('.')) {
      if (existsSync(candidate)) return candidate;
    } else {
      return candidate;
    }
  }
  throw new Error('找不到 playwright：请 npm i -D playwright，或设置 PLAYWRIGHT_MODULE 指向其入口文件');
}

function pickChrome() {
  if (process.env.CHROME_SHELL) return process.env.CHROME_SHELL;
  const fixed = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  for (const candidate of fixed) if (existsSync(candidate)) return candidate;
  const cache = path.join(HOME, 'Library/Caches/ms-playwright');
  if (existsSync(cache)) {
    const dirs = require('node:fs').readdirSync(cache).filter((d) => d.startsWith('chromium'));
    for (const dir of dirs) {
      for (const rel of ['chrome-headless-shell-mac-arm64/chrome-headless-shell', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        const candidate = path.join(cache, dir, rel);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  throw new Error('找不到 Chrome/Chromium：请设置 CHROME_SHELL 指向可执行文件');
}

export const CHROME_SHELL = pickChrome();
const mod = await import(pickModule());
export const chromium = mod.chromium ?? mod.default?.chromium;
