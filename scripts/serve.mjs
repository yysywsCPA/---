import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DIST = path.join(ROOT, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const FIXTURE_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>测试通知中心</title></head>
<body>
  <main>
    <h1>测试通知中心</h1>
    <ul class="notice-list">
      <li class="notice-item">
        <a class="notice-link" href="/messages/101"><span class="notice-title">新订单通知</span></a>
        <p class="notice-content">客户咨询了终末地托管服务，请尽快回复。</p>
        <time class="notice-time">2026-12-19T10:30:00+08:00</time>
      </li>
      <li class="notice-item">
        <a class="notice-link" href="/messages/102"><span class="notice-title">售后回复通知</span></a>
        <p class="notice-content">客户回复：好的，晚上开始代肝。</p>
        <time class="notice-time">2026-12-19T09:15:00+08:00</time>
      </li>
    </ul>
  </main>
</body></html>`;

function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 64 * 1024) {
        reject(Object.assign(new Error('请求内容过大'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(Object.assign(new Error('请求 JSON 格式错误'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

const mockDavFiles = new Map();
// 模拟坚果云 WebDAV 的目录规则：MKCOL 必须以 / 结尾且父目录存在，PUT/GET 需父目录存在，父目录缺失返回 409
const jgyFolders = new Set(['']);
const jgyFiles = new Map();
let httpSyncBody = '';

/** 自定义 HTTP 同步接口夹具：GET/PUT 同一地址，需 Bearer http-token */
async function handleHttpSyncFixture(req, res) {
  if ((req.headers.authorization || '') !== 'Bearer http-token') {
    res.writeHead(401, { 'Content-Type': 'text/plain' }).end('Unauthorized');
    return;
  }
  if (req.method === 'GET') {
    if (!httpSyncBody) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(httpSyncBody);
    return;
  }
  if (req.method === 'PUT') {
    try {
      httpSyncBody = await readRawBody(req);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
    } catch (e) {
      res.writeHead(e.statusCode || 400).end(String(e.message || e));
    }
    return;
  }
  res.writeHead(405).end('Method Not Allowed');
}

async function handleJgyDav(req, res, url) {
  const rel = decodeURIComponent(url.pathname.replace(/^\/__jgy\/?/, ''));
  if (req.method === 'MKCOL') {
    if (!rel.endsWith('/')) {
      res.writeHead(409).end('Conflict');
      return;
    }
    const folder = rel.replace(/\/+$/, '');
    const parent = folder.split('/').slice(0, -1).join('/');
    if (parent && !jgyFolders.has(parent)) {
      res.writeHead(409).end('Conflict');
      return;
    }
    if (jgyFolders.has(folder)) {
      res.writeHead(405).end('Method Not Allowed');
      return;
    }
    jgyFolders.add(folder);
    res.writeHead(201).end('Created');
    return;
  }
  if (!rel) {
    res.writeHead(405).end('Method Not Allowed');
    return;
  }
  const parent = rel.split('/').slice(0, -1).join('/');
  if (parent && !jgyFolders.has(parent)) {
    res.writeHead(409).end('Conflict');
    return;
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (!jgyFiles.has(rel)) {
      res.writeHead(404).end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : jgyFiles.get(rel));
    return;
  }
  if (req.method === 'PUT') {
    try {
      const body = await readRawBody(req);
      jgyFiles.set(rel, body);
      res.writeHead(201).end('Created');
    } catch (e) {
      res.writeHead(e.statusCode || 400).end(String(e.message || e));
    }
    return;
  }
  res.writeHead(405).end('Method Not Allowed');
}

function readRawBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求内容过大'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleMockDav(req, res, url) {
  const key = decodeURIComponent(url.pathname.replace(/^\/__dav\//, '')).replace(/^\/+/, '');
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (!mockDavFiles.has(key)) {
      res.writeHead(404).end('Not Found');
      return;
    }
    const body = mockDavFiles.get(key);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }
  if (req.method === 'PUT') {
    try {
      const body = await readRawBody(req);
      mockDavFiles.set(key, body);
      res.writeHead(201).end('Created');
    } catch (e) {
      res.writeHead(e.statusCode || 400).end(String(e.message || e));
    }
    return;
  }
  if (req.method === 'MKCOL') {
    res.writeHead(201).end('Created');
    return;
  }
  res.writeHead(405).end('Method Not Allowed');
}

async function handleApi(req, res, url) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: '仅支持 POST' });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    sendJson(res, e.statusCode || 400, { ok: false, code: 'BAD_REQUEST', error: e.message });
    return;
  }
  if (url.pathname === '/api/sync/pull' || url.pathname === '/api/sync/push') {
    const sync = await import('./sync.mjs');
    if (url.pathname === '/api/sync/pull') {
      sendJson(res, 200, await sync.pullRemoteSync(body));
    } else {
      sendJson(res, 200, await sync.pushRemoteSync(body));
    }
    return;
  }
  const reader = await import('./reader.mjs');
  if (url.pathname === '/api/reader/read') {
    sendJson(res, 200, await reader.readNotifications(body));
    return;
  }
  if (url.pathname === '/api/reader/open') {
    sendJson(res, 200, await reader.openReaderWindow(body));
    return;
  }
  if (url.pathname === '/api/reader/close') {
    sendJson(res, 200, await reader.closeReaderWindow());
    return;
  }
  sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: '接口不存在' });
}

export function startServer({ port = Number(process.env.PORT) || 5178 } = {}) {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('未找到 dist/index.html，请先运行 npm run build');
  }
  const server = http.createServer((req, res) => {
    void (async () => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
        return;
      }
      if (process.env.ENABLE_TEST_FIXTURES === '1' && url.pathname === '/__fixture/notifications') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(FIXTURE_HTML);
        return;
      }
      if (process.env.ENABLE_TEST_FIXTURES === '1' && url.pathname.startsWith('/__dav/')) {
        await handleMockDav(req, res, url);
        return;
      }
      if (process.env.ENABLE_TEST_FIXTURES === '1' && url.pathname.startsWith('/__jgy/')) {
        await handleJgyDav(req, res, url);
        return;
      }
      if (process.env.ENABLE_TEST_FIXTURES === '1' && url.pathname === '/__http/sync') {
        await handleHttpSyncFixture(req, res);
        return;
      }
      let pathname = decodeURIComponent(url.pathname);
      let filePath = path.normalize(path.join(DIST, pathname));
      if (!filePath.startsWith(DIST)) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        filePath = path.join(DIST, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      });
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      if (!res.headersSent) sendJson(res, 500, { ok: false, code: 'SERVER_ERROR', error: String((err && err.message) || err) });
      else res.end();
    }
    })();
  });
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const tryListen = (p) => {
      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && attempt < 10) {
          attempt += 1;
          tryListen(p + 1);
        } else {
          reject(err);
        }
      });
      server.listen(p, '127.0.0.1', () => resolve({ server, port: p }));
    };
    tryListen(port);
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startServer()
    .then(({ port }) => console.log(`本地服务已启动：http://127.0.0.1:${port}`))
    .catch((err) => {
      console.error('启动失败：', err.message);
      process.exit(1);
    });
}
