// Minimal zero-dependency static HTTP server for local playback.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Optional `--variant <name>` serves `arena/variants/<name>/` while mapping
// shared `/data/`, `/assets/`, and `/vendor/` back to the repository root
// (cross-platform alternative to committing symlinks).
const argv = process.argv.slice(2);
const vIdx = argv.indexOf('--variant');
const VARIANT = vIdx !== -1 ? argv[vIdx + 1] : '';
const pIdx = argv.indexOf('--port');
const PORT = Number((pIdx !== -1 ? argv[pIdx + 1] : '') || process.env.PORT || 4188);
// Bind all interfaces by default so phones / other LAN devices can open the film.
// Use HOST=127.0.0.1 to restrict to this machine only.
const HOST = process.env.HOST || '0.0.0.0';
const SHARED_PREFIXES = ['/data/', '/assets/', '/vendor/'];
let SITE_ROOT = ROOT;
if (VARIANT) {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(VARIANT)) {
    console.error(`Invalid --variant name: ${VARIANT}`);
    process.exit(1);
  }
  const candidate = path.resolve(ROOT, 'arena', 'variants', VARIANT);
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) {
    console.error(`Variant not found: ${candidate}`);
    process.exit(1);
  }
  SITE_ROOT = candidate;
}
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const useShared = VARIANT && SHARED_PREFIXES.some((pre) => p.startsWith(pre));
    const base = useShared ? ROOT : SITE_ROOT;
    const full = path.resolve(base, '.' + p);
    if (!full.startsWith(base + path.sep) && full !== base) { res.writeHead(403); res.end('Forbidden'); return; }
    fs.stat(full, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const headers = {
        'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
      };
      if (req.method === 'HEAD') { res.writeHead(200, headers); res.end(); return; }
      const range = req.headers.range;
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range);
        if (m) {
          const start = m[1] ? parseInt(m[1], 10) : 0;
          const end = m[2] ? parseInt(m[2], 10) : st.size - 1;
          res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
          fs.createReadStream(full, { start, end }).pipe(res);
          return;
        }
      }
      headers['Content-Length'] = st.size;
      res.writeHead(200, headers);
      fs.createReadStream(full).pipe(res);
    });
  } catch (e) {
    res.writeHead(500); res.end(String(e));
  }
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} is already in use. Open http://127.0.0.1:${PORT}/`);
    process.exit(0);
  }
  throw err;
});
server.listen(PORT, HOST, () => {
  const label = VARIANT ? `variant=${VARIANT}` : 'iterative (root)';
  console.log(`Token Yearbook 2026 [${label}] serving at http://127.0.0.1:${PORT}/ (bound ${HOST})`);
  if (HOST === '0.0.0.0' || HOST === '::') {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const a of nets[name] || []) {
        if (a.family === 'IPv4' && !a.internal) {
          console.log(`  LAN: http://${a.address}:${PORT}/  (${name})`);
        }
      }
    }
  }
});
