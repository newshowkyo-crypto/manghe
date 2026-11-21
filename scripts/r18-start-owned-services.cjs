#!/usr/bin/env node
// Start exactly one R18 API/H5/Admin service using real production builds.
// H5/Admin are served by a static file server (no Vite preview).
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const [role, runId, profile, evidenceDir] = process.argv.slice(2);
const ports = JSON.parse(fs.readFileSync(path.join(root, 'config/ports.json'), 'utf8'));
const group = ports[profile];
const port = group[role];
const dbPath = path.join(evidenceDir, 'runtime.db');
if (!['api', 'h5', 'admin'].includes(role) || !group || !runId || !evidenceDir) throw new Error('Usage: r18-start-owned-services.cjs ROLE RUN_ID PROFILE EVIDENCE_DIR');
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
function listenerPid(port) {
  try {
    const raw = execFileSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    const match = raw.split(/\r?\n/).find(line => line.includes(`:${port}`) && /\sLISTENING\s/.test(line));
    return match ? Number(match.match(/LISTENING\s+(\d+)/)?.[1]) : null;
  } catch { return null; }
}
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};
function createStaticServer(distDir, apiPort) {
  return http.createServer((req, res) => {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    // PWA Service Worker is disabled in this run's static server to prevent
    // the offline.html NavigationRoute from intercepting all app navigation.
    if (urlPath === '/sw.js' || urlPath === '/registerSW.js') {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    // Proxy /api/* and /admin/* to the real API server so the SPA can use relative URLs.
    if (urlPath.startsWith('/api/') || urlPath.startsWith('/admin/')) {
      const apiReq = http.request({ hostname: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${apiPort}` } }, apiRes => {
        res.writeHead(apiRes.statusCode, apiRes.headers);
        apiRes.pipe(res);
      });
      apiReq.on('error', () => { res.writeHead(502); res.end('Bad Gateway'); });
      req.pipe(apiReq);
      return;
    }
    let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
    if (!filePath.startsWith(distDir)) { res.writeHead(403); res.end('Forbidden'); return; }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
    fs.createReadStream(filePath).pipe(res);
  });
}
async function build(role) {
  const cwd = path.join(root, 'src', role);
  const buildScript = path.join(cwd, 'node_modules/vite/bin/vite.js');
  if (!fs.existsSync(buildScript)) throw new Error(`Missing vite for ${role}`);
  console.log(`[${role}] building production dist...`);
  execFileSync(process.execPath, [buildScript, 'build'], { cwd, env: { ...process.env, NODE_ENV: 'production' }, stdio: 'inherit' });
  const distDir = path.join(cwd, 'dist');
  if (!fs.existsSync(path.join(distDir, 'index.html'))) throw new Error(`Build failed: ${distDir}/index.html missing`);
  console.log(`[${role}] build OK -> ${distDir}`);
  return distDir;
}
async function main() {
  if (listenerPid(port)) throw new Error(`Port ${port} already has a LISTENING process; refusing to start or register another process.`);
  if (role === 'api' && !fs.existsSync(dbPath)) throw new Error('Missing bootstrap DB');
  const cwd = path.join(root, 'src', role);
  let child;
  if (role === 'api') {
    const command = path.join(cwd, 'index.js');
    const env = {
      ...process.env,
      RUN_ID: runId,
      V6_PROFILE: profile,
      PORT: String(port),
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      API_PROXY_TARGET: `http://127.0.0.1:${group.api}`,
      CORS_ORIGIN: `http://localhost:${group.h5},http://127.0.0.1:${group.h5},http://localhost:${group.admin},http://127.0.0.1:${group.admin}`,
      DB_PATH: dbPath,
    };
    child = spawn(process.execPath, [command], { cwd, env, detached: false, stdio: 'ignore', windowsHide: true });
  } else {
    const distDir = await build(role);
    child = spawn(process.execPath, ['-e', `
      const http = require('node:http');
      const fs = require('node:fs');
      const path = require('node:path');
      const distDir = ${JSON.stringify(distDir)};
      const port = ${port};
      const MIME = ${JSON.stringify(MIME)};
      const apiPort = ${group.api};
      const server = http.createServer((req, res) => {
        const urlPath = decodeURIComponent(req.url.split('?')[0]);
        if (urlPath === '/sw.js' || urlPath === '/registerSW.js') { res.writeHead(404); res.end('Not Found'); return; }
        if (urlPath.startsWith('/api/') || urlPath.startsWith('/admin/')) {
          const apiReq = http.request({ hostname: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: { ...req.headers, host: '127.0.0.1:' + apiPort } }, apiRes => { res.writeHead(apiRes.statusCode, apiRes.headers); apiRes.pipe(res); });
          apiReq.on('error', () => { res.writeHead(502); res.end('Bad Gateway'); });
          req.pipe(apiReq);
          return;
        }
        let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
        if (!filePath.startsWith(distDir)) { res.writeHead(403); res.end('Forbidden'); return; }
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(distDir, 'index.html');
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
        fs.createReadStream(filePath).pipe(res);
      });
      server.listen(port, '127.0.0.1', () => console.log('static server on ' + port));
    `], { cwd, env: { ...process.env, NODE_ENV: 'production' }, detached: false, stdio: 'ignore', windowsHide: true });
  }
  if (!Number.isInteger(child.pid)) throw new Error('Failed to spawn child');
  let owner = null;
  for (let i = 0; i < 100 && !owner; i++) {
    await wait(100);
    owner = listenerPid(port);
  }
  if (owner !== child.pid) throw new Error(`Child PID ${child.pid} did not become the LISTENING owner of ${port}; refusing to register.`);
  child.stdout?.destroy?.(); child.stderr?.destroy?.();
  fs.writeFileSync(path.join(evidenceDir, `${role}.pid`), String(child.pid) + '\n');
  console.log(JSON.stringify({ role, run_id: runId, profile, pid: child.pid, port, db_path: role === 'api' ? dbPath : null, node_env: 'production', command: role === 'api' ? 'src/api/index.js' : 'static-server', dist: role === 'api' ? null : path.join(cwd, 'dist') }));
}
main().catch(e => { console.error(e.message); process.exit(1); });
