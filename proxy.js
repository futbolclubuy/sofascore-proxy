const http  = require('http');
const https = require('https');
const { URL } = require('url');

const PORT = process.env.PORT || 3001;

// Rotar entre distintos User-Agents y configuraciones
const CONFIGS = [
  {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      'Accept': 'application/json',
      'Accept-Language': 'es-UY,es;q=0.9',
      'Referer': 'https://www.sofascore.com/',
      'Origin': 'https://www.sofascore.com',
    }
  },
  {
    headers: {
      'User-Agent': 'SofaScore/167 CFNetwork/1492.0.1 Darwin/23.3.0',
      'Accept': 'application/json',
      'Accept-Language': 'es',
      'X-Requested-With': 'com.sofascore.SofaScore',
    }
  },
  {
    headers: {
      'User-Agent': 'okhttp/4.12.0',
      'Accept': 'application/json',
      'Accept-Language': 'es-UY',
      'X-Requested-With': 'com.sofascore.SofaScore',
    }
  },
  {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36',
      'Accept': 'application/json',
      'Accept-Language': 'es-UY,es;q=0.9',
      'Referer': 'https://www.sofascore.com/',
      'Origin': 'https://www.sofascore.com',
    }
  },
];

let configIdx = 0;

function log(msg) {
  const t = new Date().toLocaleTimeString('es-UY');
  console.log(`[${t}] ${msg}`);
}

const cache = new Map();
const TTL = 30000;
function getCache(k) {
  const e = cache.get(k);
  if (!e) return null;
  if (Date.now() - e.ts > TTL) { cache.delete(k); return null; }
  return e.data;
}
function setCache(k, d) { cache.set(k, { data: d, ts: Date.now() }); }

function tryFetch(sofaPath, attempt, resolve, reject) {
  if (attempt >= CONFIGS.length) {
    reject(new Error('403 en todos los configs'));
    return;
  }

  const idx = (configIdx + attempt) % CONFIGS.length;
  const cfg = CONFIGS[idx];
  log(`Config [${idx}] → ${sofaPath}`);

  const options = {
    hostname: 'api.sofascore.com',
    path: `/api/v1${sofaPath}`,
    method: 'GET',
    headers: cfg.headers,
    timeout: 10000,
  };

  const req = https.request(options, res => {
    const chunks = [];
    res.on('data', c => chunks.push(c));
    res.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      if (res.statusCode === 200) {
        configIdx = idx;
        log(`✔ OK config [${idx}] → ${sofaPath}`);
        setCache(sofaPath, { status: 200, body });
        resolve({ status: 200, body });
      } else {
        log(`✘ [${idx}] status ${res.statusCode}`);
        tryFetch(sofaPath, attempt + 1, resolve, reject);
      }
    });
    res.on('error', () => tryFetch(sofaPath, attempt + 1, resolve, reject));
  });

  req.on('timeout', () => { req.destroy(); tryFetch(sofaPath, attempt + 1, resolve, reject); });
  req.on('error', () => tryFetch(sofaPath, attempt + 1, resolve, reject));
  req.end();
}

function fetchSofa(sofaPath) {
  return new Promise((resolve, reject) => {
    const cached = getCache(sofaPath);
    if (cached) { log(`Cache → ${sofaPath}`); return resolve(cached); }
    tryFetch(sofaPath, 0, resolve, reject);
  });
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const pathname = new URL(req.url, `http://localhost:${PORT}`).pathname;

  if (pathname === '/ping') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.writeHead(200); res.end('pong'); return;
  }

  if (!pathname.startsWith('/sofa/')) {
    res.writeHead(404); res.end(JSON.stringify({ error: 'Usa /sofa/<endpoint>' })); return;
  }

  const sofaPath = pathname.replace('/sofa', '');

  fetchSofa(sofaPath)
    .then(({ status, body }) => {
      res.writeHead(status);
      res.end(body);
    })
    .catch(err => {
      log(`ERROR: ${err.message}`);
      res.writeHead(502);
      res.end(JSON.stringify({ error: err.message }));
    });
});

server.listen(PORT, '0.0.0.0', () => {
  log(`Proxy SofaScore → puerto ${PORT}`);
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') { log(`Puerto ${PORT} en uso`); process.exit(1); }
  throw err;
});
