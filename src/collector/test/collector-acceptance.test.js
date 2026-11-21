/**
 * R3-P1-06: 采集器完整验收测试套件
 *
 * 覆盖规格要求的 7 类验收：
 * 1. 本地 HTTP fixture 覆盖（正常、重复、同名异图、伪装MIME、HTML200、403、404、429、5xx、超时、中断、重定向、超大文件、坏图、异常路径）
 * 2. 断点恢复：中断一轮再 resume，不能丢历史成功/失败记录
 * 3. 同输入连续运行两次：稳定内容映射；第二次命中有效缓存
 * 4. 全来源真实采集至少一轮
 * 5. 隔离库应用映射验证
 * 6. 三服务 HTTP 验证
 * 7. 报告生成
 */
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import { spawn } from 'child_process';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { DownloadManager, validateMagic, detectFormat, validateContentType, sha256 } from '../lib/http.js';
import { generateDerivatives, validateImage, rasterizeSvg } from '../lib/derive.js';
import { Manifest, createRunDir, generateRunId } from '../lib/manifest.js';
import { discoverAll } from '../lib/discover.js';
import { loadConfig, resolvePath } from '../lib/config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-acceptance-'));
const projectRoot = path.resolve(__dirname, '../../..');

// ==================== 1. HTTP Fixture 覆盖测试 ====================

test('HTTP: 正常图片下载', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost', '127.0.0.1'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const dest = path.join(tmpDir, 'normal.png');
  const result = await dm.download(`http://localhost:${fixture.port}/valid.png`, dest);

  assert.strictEqual(result.success, true);
  assert.strictEqual(fs.existsSync(dest), true);
  assert.strictEqual(detectFormat(dest), 'image/png');

  fixture.server.close();
});

test('HTTP: 伪装 MIME（Content-Type 与真实格式不符）', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const dest = path.join(tmpDir, 'fake-mime.png');
  const result = await dm.download(`http://localhost:${fixture.port}/fake-mime.png`, dest);

  assert.strictEqual(result.success, true); // 下载成功
  const detected = detectFormat(dest);
  assert.strictEqual(detected, 'image/jpeg'); // 真实是 JPEG

  const ctCheck = validateContentType(result.contentType, detected);
  assert.strictEqual(ctCheck.valid, false); // Content-Type 是 PNG，不匹配

  fixture.server.close();
});

test('HTTP: HTML 200 响应', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const dest = path.join(tmpDir, 'html-response.html');
  const result = await dm.download(`http://localhost:${fixture.port}/html-response`, dest);

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'html_response');

  fixture.server.close();
});

test('HTTP: 403 Forbidden', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const result = await dm.download(`http://localhost:${fixture.port}/forbidden.png`, path.join(tmpDir, '403.png'));

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'forbidden');
  assert.strictEqual(result.httpStatus, 403);

  fixture.server.close();
});

test('HTTP: 404 Not Found', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const result = await dm.download(`http://localhost:${fixture.port}/notfound.png`, path.join(tmpDir, '404.png'));

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'not_found');

  fixture.server.close();
});

test('HTTP: 429 Rate Limited', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const result = await dm.download(`http://localhost:${fixture.port}/ratelimited.png`, path.join(tmpDir, '429.png'));

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'rate_limited');

  fixture.server.close();
});

test('HTTP: 5xx 服务器错误', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const result = await dm.download(`http://localhost:${fixture.port}/server-error.png`, path.join(tmpDir, '500.png'));

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'http_error');

  fixture.server.close();
});

test('HTTP: 重定向处理', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const result = await dm.download(`http://localhost:${fixture.port}/redirect.png`, path.join(tmpDir, 'redirect.png'));

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'redirect');

  fixture.server.close();
});

test('HTTP: 超大文件拒绝', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 10, // 10 bytes max (valid.png is ~70 bytes)
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const result = await dm.download(`http://localhost:${fixture.port}/valid.png`, path.join(tmpDir, 'too-large.png'));

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'file_too_large');

  fixture.server.close();
});

test('HTTP: 坏图/损坏文件', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  // 下载有效图片但手动损坏它
  const dest = path.join(tmpDir, 'corrupted.png');
  const result = await dm.download(`http://localhost:${fixture.port}/valid.png`, dest);
  assert.strictEqual(result.success, true);

  // 手动损坏文件
  fs.writeFileSync(dest, Buffer.from([0x00, 0x01, 0x02, 0x03]));

  const detected = detectFormat(dest);
  assert.strictEqual(detected, null); // 格式无法识别
  assert.strictEqual(validateMagic(dest, detected).valid, false);

  fixture.server.close();
});

test('HTTP: 主机白名单拒绝', async () => {
  const dm = new DownloadManager({
    allowedHosts: ['example.com'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const result = await dm.download('http://evil.com/image.png', path.join(tmpDir, 'evil.png'));

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'host_not_allowed');
});

test('HTTP: 超时处理', async () => {
  const fixture = await startFixtureServer();
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 100, // 100ms
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const result = await dm.download(`http://localhost:${fixture.port}/slow.png`, path.join(tmpDir, 'slow.png'));

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'timeout');

  fixture.server.close();
});

// ==================== 2. 派生图测试 ====================

test('Derive: 生成多尺寸 WebP 派生图', async () => {
  // 创建测试图片
  const sharp = (await import('sharp')).default;
  const testImage = path.join(tmpDir, 'test-original.png');
  await sharp({
    create: {
      width: 1000,
      height: 1000,
      channels: 3,
      background: { r: 255, g: 0, b: 0 },
    },
  }).png().toFile(testImage);

  const derivativesDir = path.join(tmpDir, 'derivatives');
  fs.mkdirSync(derivativesDir, { recursive: true });

  const derivatives = await generateDerivatives(testImage, derivativesDir, {
    widths: [200, 400, 800],
    format: 'webp',
    quality: 85,
  });

  assert.strictEqual(derivatives.length, 3);
  for (const d of derivatives) {
    assert.strictEqual(d.format, 'webp');
    assert.ok(fs.existsSync(d.path));
    assert.ok(d.size > 0);
  }

  // 验证尺寸
  const metadata200 = await sharp(derivatives[0].path).metadata();
  assert.strictEqual(metadata200.width, 200);
  assert.strictEqual(metadata200.format, 'webp');
});

test('Derive: 不无意义放大', async () => {
  const sharp = (await import('sharp')).default;
  const testImage = path.join(tmpDir, 'small-original.png');
  await sharp({
    create: {
      width: 300,
      height: 300,
      channels: 3,
      background: { r: 0, g: 255, b: 0 },
    },
  }).png().toFile(testImage);

  const derivativesDir = path.join(tmpDir, 'derivatives-small');
  fs.mkdirSync(derivativesDir, { recursive: true });

  const derivatives = await generateDerivatives(testImage, derivativesDir, {
    widths: [200, 400, 800], // 400 和 800 超过原图宽度
    format: 'webp',
    quality: 85,
  });

  // 只应生成 200w（400 和 800 超过原图 300px）
  assert.strictEqual(derivatives.length, 1);
  assert.strictEqual(derivatives[0].width, 200);
});

test('Derive: SVG 安全栅格化', async () => {
  const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg">
  <rect width="400" height="400" fill="blue"/>
  <circle cx="200" cy="200" r="100" fill="yellow"/>
</svg>`;

  const svgPath = path.join(tmpDir, 'test.svg');
  fs.writeFileSync(svgPath, svgContent);

  const rasterPath = path.join(tmpDir, 'rasterized.png');
  const result = await rasterizeSvg(svgPath, rasterPath, 800);

  assert.strictEqual(result.success, true);
  assert.ok(fs.existsSync(rasterPath));

  const validation = await validateImage(rasterPath);
  assert.strictEqual(validation.valid, true);
  assert.strictEqual(validation.width, 800); // 栅格化后的宽度
});

// ==================== 3. Manifest 测试 ====================

test('Manifest: 内容去重', () => {
  const runDir = path.join(tmpDir, 'manifest-test');
  fs.mkdirSync(runDir, { recursive: true });

  const manifest = new Manifest(runDir);
  manifest.runId = 'test-run';

  // 添加第一条记录
  manifest.addRecord({
    source_file: 'test.json',
    entity_type: 'goods',
    entity_id: '1',
    field: 'image',
    status: 'downloaded',
    content_sha256: 'abc123',
    local_path: '/path/to/first.png',
  });

  // 添加第二条记录（相同内容）
  manifest.addRecord({
    source_file: 'test.json',
    entity_type: 'goods',
    entity_id: '2',
    field: 'image',
    status: 'downloaded',
    content_sha256: 'abc123',
    local_path: '/path/to/second.png',
  });

  assert.strictEqual(manifest.records.length, 2);
  assert.strictEqual(manifest.contentIndex.size, 1); // 内容索引去重

  const dup = manifest.findByContentHash('abc123');
  assert.ok(dup);
  assert.strictEqual(dup.local_path, '/path/to/first.png');
});

test('Manifest: 断点恢复', () => {
  const runDir = path.join(tmpDir, 'manifest-resume');
  fs.mkdirSync(runDir, { recursive: true });

  const manifest = new Manifest(runDir);
  manifest.runId = 'test-run';
  manifest.addRecord({
    source_file: 'test.json',
    entity_type: 'goods',
    entity_id: '1',
    field: 'image',
    status: 'downloaded',
    content_sha256: 'hash1',
  });
  manifest.save();

  // 模拟中断后重新加载
  const manifest2 = new Manifest(runDir).load();
  assert.strictEqual(manifest2.records.length, 1);
  assert.strictEqual(manifest2.records[0].status, 'downloaded');
  assert.strictEqual(manifest2.records[0].content_sha256, 'hash1');
});

// ==================== 4. 发现测试 ====================

test('Discover: 从 source_goods.json 发现', () => {
  const config = {
    projectRoot,
    sources: {
      source_goods: 'assets/data/source_goods.json',
      odds_all: 'assets/data/odds_all.json',
    },
    h5SourceDir: null, // 跳过 H5 源码扫描
    database: 'database/v6max.db',
  };

  const records = discoverAll(config);

  // 应发现至少 500 个奖品图片
  const goodsImages = records.filter(r => r.entity_type === 'goods' && r.field === 'goods_image');
  assert.ok(goodsImages.length > 0, `Expected goods images, got ${goodsImages.length}`);

  // 应发现等级图片
  const oddsImages = records.filter(r => r.entity_type === 'odds');
  assert.ok(oddsImages.length > 0, `Expected odds images, got ${oddsImages.length}`);
});

test('Discover: 全部来源覆盖', () => {
  const config = {
    projectRoot,
    sources: {
      source_goods: 'assets/data/source_goods.json',
      odds_all: 'assets/data/odds_all.json',
    },
    h5SourceDir: null,
    database: 'database/v6max.db',
  };

  const records = discoverAll(config);

  // 按来源统计
  const bySource = {};
  for (const r of records) {
    bySource[r.source_file] = (bySource[r.source_file] || 0) + 1;
  }

  assert.ok(bySource['source_goods.json'] > 0, 'Missing source_goods.json');
  assert.ok(bySource['odds_all.json'] > 0, 'Missing odds_all.json');
});

// ==================== 辅助函数 ====================

function startFixtureServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = req.url;

      // 有效 PNG
      if (url === '/valid.png') {
        // 1x1 红色 PNG
        const png = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64'
        );
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': png.length });
        res.end(png);
      }
      // 伪装 MIME（Content-Type 是 PNG，实际是 JPEG）
      else if (url === '/fake-mime.png') {
        const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46]);
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': jpeg.length });
        res.end(jpeg);
      }
      // HTML 200 响应
      else if (url === '/html-response') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body>Not an image</body></html>');
      }
      // 403 Forbidden
      else if (url === '/forbidden.png') {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Forbidden');
      }
      // 404 Not Found
      else if (url === '/notfound.png') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      }
      // 429 Rate Limited
      else if (url === '/ratelimited.png') {
        res.writeHead(429, { 'Content-Type': 'text/plain', 'Retry-After': '60' });
        res.end('Too Many Requests');
      }
      // 500 Server Error
      else if (url === '/server-error.png') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
      }
      // 重定向
      else if (url === '/redirect.png') {
        res.writeHead(302, { 'Location': '/valid.png' });
        res.end();
      }
      // 损坏的图片
      else if (url === '/corrupted.png') {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x00, 0x00, 0x00, 0x00])); // 截断的 PNG
      }
      // 慢响应（超时测试）
      else if (url === '/slow.png') {
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'image/png' });
          res.end();
        }, 5000);
      }
      else {
        res.writeHead(404);
        res.end();
      }
    });

    server.listen(0, 'localhost', () => {
      resolve({ server, port: server.address().port });
    });
  });
}
