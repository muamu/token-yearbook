// Prologue QA harness: deterministic key-frame screenshots + PNG brightness stats.
// Usage: node tools/qa-prologue.mjs [name] [port] [timesCsv] [query] [profileSuffix]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { launchChrome, sleep } from './cdp.mjs';

// Minimal PNG decoder (8-bit RGB/RGBA, non-interlaced) for brightness statistics.
function pngStats(file) {
  const buf = fs.readFileSync(file);
  let off = 8;
  let w = 0, h = 0, ct = 6;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = ct === 6 ? 4 : 3;
  const stride = w * bpp;
  const out = Buffer.alloc(h * stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[p++];
    const row = raw.subarray(p, p + stride); p += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (ft === 1) v += a;
      else if (ft === 2) v += b;
      else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
  }
  let sum = 0, near = 0, hot = 0, n = 0;
  const step = 4;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = y * stride + x * bpp;
      const l = (0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2]) / 255;
      sum += l; if (l > 0.92) near++; if (l > 0.98) hot++; n++;
    }
  }
  return { mean: +(sum / n).toFixed(3), nearWhitePct: +(100 * near / n).toFixed(2), hotPct: +(100 * hot / n).toFixed(2) };
}

const name = process.argv[2] || 'prologue';
const port = Number(process.argv[3] || 9341);
const timesArg = process.argv[4] || '';
const query = process.argv[5] || 'clean=1';
const profile = process.argv[6] || 'prologue';

const DEFAULT_TIMES = [1.2, 2.6, 3.2, 4.2, 5.3, 5.75, 6.3, 7.4, 8.6, 8.9, 9.6, 10.6, 11.9, 12.8, 13.7, 14.6, 15.6, 16.4, 16.9, 17.2];
const times = timesArg ? timesArg.split(',').map(Number) : DEFAULT_TIMES;

const c = await launchChrome({ port, profile: `.tmp/chrome-${profile}` });
await c.goto(`http://127.0.0.1:4188/?${query}&t=${times[0]}`);
for (const T of times) {
  await c.evaluate(`window.__FILM__.setTime(${T})`);
  await sleep(380);
  const file = `.shots/${name}-${String(T).replace('.', '_')}.png`;
  await c.screenshot(file);
  let stat = null;
  try { stat = pngStats(file); } catch (e) { stat = { err: String(e) }; }
  console.log('shot', file, JSON.stringify(stat));
}
console.log('errors', JSON.stringify(c.errors));
await c.close();
