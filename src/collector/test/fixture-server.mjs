/**
 * 采集器测试 fixture 服务器
 * 模拟各种 HTTP 响应：正常、403、404、429、5xx、超时、伪装等
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 测试图片（1x1 PNG）
const PNG_1x1 = Buffer.from([
  0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
  0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xDE, 0x00, 0x00, 0x00, 0x0C, 0x49, 0x44, 0x41,
  0x54, 0x08, 0xD7, 0x63, 0xF8, 0xCF, 0xC0, 0x00,
  0x00, 0x00, 0x02, 0x00, 0x01, 0xE2, 0x21, 0xBC,
  0x33, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E,
  0x44, 0xAE, 0x42, 0x60, 0x82
]);

// HTML 伪装图片
const HTML_DISGUISED = Buffer.from('<html><body>Not an image</body></html>');

export function startFixtureServer(port = 0) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);

    // 路由
    if (url.pathname === '/valid.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG_1x1.length });
      res.end(PNG_1x1);
    } else if (url.pathname === '/forbidden.png') {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
    } else if (url.pathname === '/notfound.png') {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    } else if (url.pathname === '/ratelimited.png') {
      res.writeHead(429, { 'Content-Type': 'text/plain', 'Retry-After': '60' });
      res.end('Too Many Requests');
    } else if (url.pathname === '/servererror.png') {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Internal Server Error');
    } else if (url.pathname === '/disguised.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': HTML_DISGUISED.length });
      res.end(HTML_DISGUISED);
    } else if (url.pathname === '/timeout.png') {
      // 不响应，让客户端超时
      setTimeout(() => {}, 60000);
    } else if (url.pathname === '/large.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': 99999999 });
      res.end(Buffer.alloc(1024));
    } else if (url.pathname === '/redirect.png') {
      res.writeHead(302, { 'Location': '/valid.png' });
      res.end();
    } else {
      res.writeHead(404);
      res.end('Not Found');
    }
  });

  return new Promise((resolve) => {
    server.listen(port, () => {
      const actualPort = server.address().port;
      resolve({ server, port: actualPort, url: `http://localhost:${actualPort}` });
    });
  });
}
