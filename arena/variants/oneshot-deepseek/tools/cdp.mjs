// Zero-dependency Chrome DevTools Protocol harness (Node 22 global WebSocket/fetch).
// Used only for local QA; not part of the runtime film.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws = new WebSocket(wsUrl);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (e) => reject(new Error('WebSocket error')));
      this.ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id) {
          const p = this.pending.get(msg.id);
          if (p) {
            this.pending.delete(msg.id);
            if (msg.error) p.reject(new Error(`${msg.error.message} (${msg.error.code})`));
            else p.resolve(msg.result);
          }
        } else if (msg.method) {
          const arr = this.listeners.get(msg.method);
          if (arr) for (const fn of arr) fn(msg.params);
        }
      });
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try {
      this.ws.close();
    } catch (_) {}
  }
}

export async function launchChrome({ port = 9333, width = 1920, height = 1080, profile = '.tmp/chrome-profile' } = {}) {
  const userDir = path.resolve(ROOT, profile);
  fs.mkdirSync(userDir, { recursive: true });
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-gpu-sandbox',
    '--disable-dev-shm-usage',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    `--window-size=${width},${height}`,
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--autoplay-policy=no-user-gesture-required',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-angle=metal',
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=TranslateUI',
    'about:blank',
  ];
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  let version = null;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        version = await res.json();
        break;
      }
    } catch (_) {}
    await sleep(150);
  }
  if (!version) {
    proc.kill('SIGKILL');
    throw new Error('Chrome DevTools endpoint did not start');
  }
  const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const errors = [];
  const consoleLogs = [];
  cdp.on('Runtime.consoleAPICalled', (p) => {
    const text = (p.args || []).map((a) => a.value ?? a.description ?? a.type).join(' ');
    consoleLogs.push({ type: p.type, text });
    if (p.type === 'error') errors.push(`console.error: ${text}`);
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails || {};
    const text = d.exception?.description || d.text || 'exception';
    errors.push(`exception: ${text}`);
  });
  cdp.on('Log.entryAdded', (p) => {
    const e = p.entry || {};
    if (e.level === 'error') errors.push(`log.error: ${e.text}${e.url ? ' @ ' + e.url : ''}`);
  });
  cdp.on('Network.responseReceived', (p) => {
    const r = p.response || {};
    if (r.status >= 400) errors.push(`http ${r.status}: ${r.url}`);
  });
  cdp.on('Network.loadingFailed', (p) => {
    if (!p.canceled) errors.push(`loadingFailed: ${p.errorText} ${p.type || ''}`);
  });

  async function evaluate(expression, awaitPromise = true) {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error(`Eval error: ${d.exception?.description || d.text}`);
    }
    return r.result?.value;
  }

  async function goto(url, waitExpr = 'window.__FILM_READY__ === true', timeout = 30000) {
    await cdp.send('Page.navigate', { url });
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try {
        const ok = await evaluate(waitExpr);
        if (ok) return true;
      } catch (_) {}
      await sleep(120);
    }
    throw new Error(`Timeout waiting for ${waitExpr} on ${url}`);
  }

  async function screenshot(filePath, opts = {}) {
    const params = { format: 'png', fromSurface: true, captureBeyondViewport: false };
    if (opts.clip) params.clip = { ...opts.clip, scale: opts.clip.scale || 1 };
    const r = await cdp.send('Page.captureScreenshot', params);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, Buffer.from(r.data, 'base64'));
    return filePath;
  }

  async function close() {
    cdp.close();
    try {
      proc.kill('SIGTERM');
    } catch (_) {}
    await sleep(250);
    try {
      proc.kill('SIGKILL');
    } catch (_) {}
  }

  return { cdp, evaluate, goto, screenshot, close, errors, consoleLogs, proc, port };
}
