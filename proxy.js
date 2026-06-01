// ============================================================
//  PROXY.JS — Proxy SofaScore para Railway
//  Corre en la nube con IP limpia
// ============================================================

const http  = require('http');
const https = require('https');
const { URL } = require('url');

const PORT = process.env.PORT || 3001;

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'es-UY,es;q=0.9,en;q=0.8',
  'Referer': 'https://www.sofascore.com/',
  'Origin': 'https://www.sofascore.com',
  'Cache-Control': 'no-cache',
  'Sec-Fetch-Dest': 'empty',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Site': 'same-site',
  'sec-ch-ua': '"Chromium";v="124", "Google Chrome";v="124"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
};

function log(msg) {
  const t = new Date().toLocaleTimeString('es-UY');
  console.log(`[${t}] ${msg}`);
}

// Cache en memoria — 30 segundos por endpoint
const cache = new Map();
const CACHE_TTL = 30_000;
function getCache(k) {
  const e = cache.get(k);
  if (!e) return null;
  if (Date.now() - e.ts > CACHE_TTL) { cache.delete(k); return null; }
  return e.data;
}
function setCache(k, d) { cache.set(k, { data: d, ts: Date.now() }); }

function fetchSofa(sofaPath) {
  return new Promise((resolve, reject) => {
    const cached = getCache(sofaPath);
    if (cached) { log(`Cache → ${sofaPath}`); return resolve(cached); }

    const targetUrl = `https://api.sofascore.com/api/v1${sofaPath}`;
    log(`Fetch → ${targetUrl}`);

    const options = {
      hostname: 'api.sofascore.com',
      path: `/api/v1${sofaPath}`,
      method: 'GET',
      headers: BROWSER_HEADERS,
      timeout: 10000,
    };

    const req = https.request(options, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode === 200) {
          setCache(sofaPath, { status: 200, body });
          log(`✔ ${res.statusCode} → ${sofaPath}`);
          resolve({ status: 200, body });
        } else {
          log(`✘ ${res.statusCode} → ${sofaPath}`);
          reject(new Error(`SofaScore ${res.statusCode}`));
        }
      });
      res.on('error', reject);
    });

    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    req.on('error', reject);
    req.end();
  });
}

// ── Servidor ─────────────────────────────────────────────────
const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const pathname = new URL(req.url, `http://localhost:${PORT}`).pathname;

  if (pathname === '/ping') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('pong — proxy SofaScore activo');
    return;
  }

  if (!pathname.startsWith('/sofa/')) {
    res.writeHead(404);
    res.end('Usá /sofa/<endpoint>');
    return;
  }

  const sofaPath = pathname.replace('/sofa', '');

  fetchSofa(sofaPath)
    .then(({ status, body }) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(body);
    })
    .catch(err => {
      log(`ERROR: ${err.message}`);
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    });
});

server.listen(PORT, '0.0.0.0', () => {
  log(`══════════════════════════════════════`);
  log(` Proxy SofaScore → puerto ${PORT}`);
  log(` Cache: 30s por endpoint`);
  log(` Health: /ping`);
  log(`══════════════════════════════════════`);
});
