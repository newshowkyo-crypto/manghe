// R21 Static server startup script - H5 and Admin
const http = require('http');
const fs = require('fs');
const path = require('path');

const H5_PORT = 5723;
const ADMIN_PORT = 5724;
const API_PROXY = 'http://127.0.0.1:3650';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
};

function createServer(rootDir, port, proxyApi) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    let pathname = decodeURIComponent(url.pathname);

    // Proxy API requests
    if (pathname.startsWith('/api/')) {
      const proxyReq = http.request({
        hostname: '127.0.0.1',
        port: new URL(proxyApi).port,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, host: `127.0.0.1:${new URL(proxyApi).port}` }
      }, (proxyRes) => {
        res.writeHead(proxyRes.statusCode, proxyRes.headers);
        proxyRes.pipe(res);
      });
      proxyReq.on('error', (err) => {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: 502, msg: 'Bad Gateway', data: null }));
      });
      req.pipe(proxyReq);
      return;
    }

    // Serve static files
    let filePath = path.join(rootDir, pathname);
    
    // Try file directly
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': contentType });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // Try with .html extension
    if (fs.existsSync(filePath + '.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(filePath + '.html').pipe(res);
      return;
    }

    // Try index.html in directory
    if (fs.existsSync(path.join(filePath, 'index.html'))) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(path.join(filePath, 'index.html')).pipe(res);
      return;
    }

    // SPA fallback to index.html
    const indexPath = path.join(rootDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(indexPath).pipe(res);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404 Not Found');
  });
}

// Start H5 server
const h5Root = path.join(__dirname, '..', 'src', 'h5', 'dist');
if (fs.existsSync(h5Root)) {
  const h5Server = createServer(h5Root, H5_PORT, API_PROXY);
  h5Server.listen(H5_PORT, '127.0.0.1', () => {
    console.log(`H5 server running at http://127.0.0.1:${H5_PORT}`);
  });
} else {
  console.error(`H5 dist not found: ${h5Root}`);
}

// Start Admin server
const adminRoot = path.join(__dirname, '..', 'src', 'admin', 'dist');
if (fs.existsSync(adminRoot)) {
  const adminServer = createServer(adminRoot, ADMIN_PORT, API_PROXY);
  adminServer.listen(ADMIN_PORT, '127.0.0.1', () => {
    console.log(`Admin server running at http://127.0.0.1:${ADMIN_PORT}`);
  });
} else {
  console.error(`Admin dist not found: ${adminRoot}`);
}
