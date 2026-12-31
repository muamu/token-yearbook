#!/usr/bin/env node
// Minimal zero-dependency static server for Token Yearbook 2026.
// Usage: node tools/serve.mjs [port] [host]

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const BASE_PORT = Number(process.argv[2] || process.env.PORT || 4188);
const HOST = process.argv[3] || process.env.HOST || '127.0.0.1';
let port = BASE_PORT;
let portTries = 0;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function safeResolve(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0]);
  } catch (_) {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  const target = path.resolve(ROOT, rel || 'index.html');
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) return null;
  return target;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    ...headers,
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (!req.url) return send(res, 400, 'Bad Request');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed');
  const target = safeResolve(req.url);
  if (!target) return send(res, 403, 'Forbidden');

  fs.stat(target, (err, st) => {
    if (err) return send(res, 404, 'Not Found');
    let file = target;
    if (st.isDirectory()) {
      file = path.join(target, 'index.html');
      if (!fs.existsSync(file)) return send(res, 404, 'Not Found');
    }
    fs.stat(file, (err2, st2) => {
      if (err2 || !st2.isFile()) return send(res, 404, 'Not Found');
      const ext = path.extname(file).toLowerCase();
      const type = MIME[ext] || 'application/octet-stream';
      const size = st2.size;
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (m) {
          let start = m[1] === '' ? null : parseInt(m[1], 10);
          let end = m[2] === '' ? null : parseInt(m[2], 10);
          if (start === null && end !== null) {
            start = Math.max(0, size - end);
            end = size - 1;
          } else {
            if (start === null) start = 0;
            if (end === null || end >= size) end = size - 1;
          }
          if (start > end || start >= size) {
            return send(res, 416, 'Range Not Satisfiable', { 'Content-Range': `bytes */${size}` });
          }
          const chunk = end - start + 1;
          res.writeHead(206, {
            'Content-Type': type,
            'Content-Length': chunk,
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store',
          });
          if (req.method === 'HEAD') return res.end();
          fs.createReadStream(file, { start, end }).pipe(res);
          return;
        }
      }
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  });
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE' && portTries < 12) {
    // Another local server already owns this port — move to the next one instead of giving up,
    // so the film never gets confused with a different app on the same port.
    portTries++;
    console.log(`Port ${port} is already in use, trying ${port + 1} …`);
    port++;
    setTimeout(() => server.listen(port, HOST), 30);
  } else {
    console.log('Server error:', err && err.message ? err.message : err);
    process.exitCode = 1;
  }
});

server.on('listening', () => {
  const addr = server.address();
  if (addr && typeof addr === 'object') port = addr.port;
  console.log(`Token Yearbook 2026 · local server`);
  console.log(`  http://localhost:${port}/`);
  console.log(`  http://${HOST}:${port}/`);
  console.log(`Root: ${ROOT}`);
  console.log(`Interactive mode: http://localhost:${port}/?mode=interactive`);
  console.log(`Clean capture:    http://localhost:${port}/?clean=1`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    try { server.close(); } catch (_) {}
    process.exit(0);
  });
}

server.listen(port, HOST);
