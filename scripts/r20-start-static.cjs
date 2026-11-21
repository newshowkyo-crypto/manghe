#!/usr/bin/env node
// R20 静态服务器启动器
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const evidenceDir = 'E:/逆向/1/docs/evidence/r15-20261110T130257Z-9be28d';
const h5Dist = 'E:/逆向/1/src/h5/dist';
const adminDist = 'E:/逆向/1/src/admin/dist';
const apiPort = 3670;

function startStatic(role, distDir, port) {
  const script = `
    const http = require('node:http');
    const fs = require('node:fs');
    const path = require('node:path');
    const distDir = ${JSON.stringify(distDir)};
    const port = ${port};
    const apiPort = ${apiPort};
    const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.svg':'image/svg+xml','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.ico':'image/x-icon'};
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      // R19-03: 不再屏蔽 sw.js/registerSW.js，让 PWA 正常工作
      if (urlPath.startsWith('/api/') || urlPath.startsWith('/admin/')) {
        const apiReq = http.request({ hostname: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: { ...req.headers, host: '127.0.0.1:' + apiPort } }, apiRes => { res.writeHead(apiRes.statusCode, apiRes.headers); apiRes.pipe(res); });
        apiReq.on('error', () => { res.writeHead(502); res.end('Bad Gateway'); });
        req.pipe(apiReq);
        return;
      }
      let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
      const resolvedDist = path.resolve(distDir);
      const resolvedFile = path.resolve(filePath);
      if (!resolvedFile.startsWith(resolvedDist + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(distDir, 'index.html');
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => console.log('static server on ' + port));
  `;
  const child = spawn(process.execPath, ['-e', script], {
    cwd: 'E:/逆向/1',
    env: { ...process.env, NODE_ENV: 'production' },
    detached: false,
    stdio: ['ignore', fs.openSync(path.join(evidenceDir, role + '.log'), 'w'), fs.openSync(path.join(evidenceDir, role + '.log'), 'w')],
    windowsHide: true,
  });
  fs.writeFileSync(path.join(evidenceDir, role + '.pid'), String(child.pid) + '\n');
  console.log(JSON.stringify({ role, pid: child.pid, port, dist: distDir }));
}

startStatic('h5', h5Dist, 5743);
startStatic('admin', adminDist, 5744);
