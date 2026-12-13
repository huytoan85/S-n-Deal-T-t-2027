import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (k && process.env[k] === undefined) {
      process.env[k] = v;
    }
  }
}

loadEnvFile(path.join(ROOT, '.env.local'));
loadEnvFile(path.join(ROOT, '.env'));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp'
};

const API_ROUTES = new Map([
  ['/api/products', { file: path.join(ROOT, 'api', 'products.js') }],
  ['/api/track-click', { file: path.join(ROOT, 'api', 'track-click.js') }],
  ['/api/admin/login', { file: path.join(ROOT, 'api', 'admin', 'login.js') }],
  ['/api/admin/logout', { file: path.join(ROOT, 'api', 'admin', 'logout.js') }],
  ['/api/admin/session', { file: path.join(ROOT, 'api', 'admin', 'session.js') }],
  ['/api/admin/analytics', { file: path.join(ROOT, 'api', 'admin', 'analytics.js') }],
  ['/api/admin/products', { file: path.join(ROOT, 'api', 'admin', 'products.js') }]
]);

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function handleApi(req, res, route, urlObj) {
  const mod = await import(pathToFileURL(route.file).href);
  const fn = mod[req.method];
  if (typeof fn !== 'function') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
    return;
  }

  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) {
      for (const item of v) headers.append(k, item);
    } else if (v !== undefined) {
      headers.set(k, v);
    }
  }

  const bodyBuf = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);
  const webReq = new Request(urlObj.toString(), {
    method: req.method,
    headers,
    body: bodyBuf && bodyBuf.length > 0 ? bodyBuf : undefined
  });

  const webRes = await fn(webReq);
  const outHeaders = {};
  for (const [k, v] of webRes.headers.entries()) {
    if (k.toLowerCase() !== 'set-cookie') outHeaders[k] = v;
  }
  if (typeof webRes.headers.getSetCookie === 'function') {
    const cookies = webRes.headers.getSetCookie();
    if (cookies.length > 0) outHeaders['Set-Cookie'] = cookies;
  } else if (webRes.headers.get('set-cookie')) {
    outHeaders['Set-Cookie'] = webRes.headers.get('set-cookie');
  }

  const outBuf = Buffer.from(await webRes.arrayBuffer());
  res.writeHead(webRes.status, outHeaders);
  res.end(outBuf);
}

export function createDevServer() {
  return http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1:8765';
      const urlObj = new URL(req.url || '/', `http://${host}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      const apiRoute = API_ROUTES.get(pathname);
      if (apiRoute) {
        await handleApi(req, res, apiRoute, urlObj);
        return;
      }

      let relPath;
      if (pathname === '/') {
        relPath = 'index.html';
      } else if (pathname === '/admin' || pathname === '/admin/') {
        relPath = path.join('admin', 'index.html');
      } else {
        relPath = pathname.replace(/^\/+/, '');
      }

      const target = path.resolve(ROOT, relPath);
      if (!target.startsWith(ROOT) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      const ext = path.extname(target).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const extraHeaders = pathname.startsWith('/admin')
        ? { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }
        : {};
      res.writeHead(200, { 'Content-Type': mime, ...extraHeaders });
      fs.createReadStream(target).pipe(res);
    } catch (err) {
      console.error('dev-server error:', err);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8765);
  const host = process.env.HOST || '127.0.0.1';
  const server = createDevServer();
  server.listen(port, host, () => {
    console.log(`Preview server running at http://${host}:${port}/ (Admin: http://${host}:${port}/admin)`);
  });
}
