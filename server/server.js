'use strict';
// Zero-dependency static content server for Solace Client.
// Serves ./public, rebuilds the legal pages when content/ or site.json change.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { build } = require('./build');

const SEC = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const PUBLIC = fs.realpathSync(path.join(__dirname, 'public'));
const PORT = Number(process.env.SERVER_PORT || process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const TYPES = {
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mrpack': 'application/octet-stream',
  '.jar': 'application/java-archive',
  '.zip': 'application/zip',
};
const COMPRESSIBLE = new Set(['.json', '.html', '.md', '.txt', '.svg']);
const REWRITES = { '/': '/index.html', '/legal/terms': '/legal/terms.html', '/legal/privacy': '/legal/privacy.html' };

// Fixed-window rate limit per client, memory only. Fails open if the table gets huge.
const RATE_LIMIT = 300; // requests per minute per client
const hits = new Map();
setInterval(() => hits.clear(), 60_000).unref();
function limited(ip) {
  if (hits.size > 50_000) return false;
  const n = (hits.get(ip) || 0) + 1;
  hits.set(ip, n);
  return n > RATE_LIMIT;
}

function send(res, code, body, headers = {}) {
  res.writeHead(code, { ...SEC, 'Access-Control-Allow-Origin': '*', ...headers });
  res.end(body);
}
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });

function locate(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return null; }
  if (p.includes('\0') || p.split('/').some((s) => s.startsWith('.'))) return null;
  p = REWRITES[p] || p;
  const full = path.normalize(path.join(PUBLIC, p));
  if (full !== PUBLIC && !full.startsWith(PUBLIC + path.sep)) return null;
  try {
    const real = fs.realpathSync(full); // blocks symlinks that point outside public/
    if (!real.startsWith(PUBLIC + path.sep)) return null;
    const st = fs.statSync(real);
    return st.isFile() ? { file: real, st } : null;
  } catch { return null; }
}

const server = http.createServer((req, res) => {
  const started = Date.now();
  const urlPath = (req.url || '/').split('?')[0];
  res.on('finish', () => console.log(`${new Date().toISOString()} ${req.method} ${urlPath} ${res.statusCode} ${Date.now() - started}ms`));

  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method not allowed' });
  if (urlPath === '/health') return send(res, 200, 'ok', { 'Content-Type': TYPES['.txt'], 'Cache-Control': 'no-store' });

  const ip = req.headers['cf-connecting-ip'] || req.socket.remoteAddress || 'unknown';
  if (limited(ip)) return json(res, 429, { error: 'too many requests' });

  const hit = locate(urlPath);
  if (!hit) return json(res, 404, { error: 'not found' });

  const ext = path.extname(hit.file).toLowerCase();
  const etag = `W/"${hit.st.size.toString(16)}-${Math.floor(hit.st.mtimeMs).toString(16)}"`;
  const headers = {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    ETag: etag,
    'Last-Modified': hit.st.mtime.toUTCString(),
    'Cache-Control': ext === '.json' ? 'public, max-age=300' : 'public, max-age=3600',
  };
  if (req.headers['if-none-match'] === etag) return send(res, 304, '', headers);

  const gzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && hit.st.size < 5_000_000;
  if (gzip) { headers.Vary = 'Accept-Encoding'; headers['Content-Encoding'] = 'gzip'; }
  if (req.method === 'HEAD') return send(res, 200, '', headers);

  if (gzip) return send(res, 200, zlib.gzipSync(fs.readFileSync(hit.file)), headers);
  headers['Content-Length'] = hit.st.size;
  res.writeHead(200, { ...SEC, 'Access-Control-Allow-Origin': '*', ...headers });
  fs.createReadStream(hit.file).on('error', () => res.destroy()).pipe(res);
});

function rebuild() { try { build(); } catch (err) { console.error('build failed:', err.message); } }
rebuild();
for (const f of ['site.json', 'content/terms.md', 'content/privacy.md']) {
  fs.watchFile(path.join(__dirname, f), { interval: 3000 }, rebuild);
}

server.listen(PORT, HOST, () => console.log(`Solace server listening on ${HOST}:${PORT}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
