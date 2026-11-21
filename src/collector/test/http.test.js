/**
 * 采集器 HTTP 模块测试
 */
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { DownloadManager, validateMagic, detectFormat, sha256 } from '../lib/http.js';
import { startFixtureServer } from './fixture-server.mjs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-test-'));

test('validateMagic: 验证 PNG 魔数', () => {
  const filePath = path.join(tmpDir, 'test.png');
  fs.writeFileSync(filePath, Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00]));
  const result = validateMagic(filePath, 'image/png');
  assert.strictEqual(result.valid, true);
});

test('validateMagic: 拒绝伪装文件', () => {
  const filePath = path.join(tmpDir, 'fake.png');
  fs.writeFileSync(filePath, Buffer.from('<html>not an image</html>'));
  const result = validateMagic(filePath, 'image/png');
  assert.strictEqual(result.valid, false);
});

test('detectFormat: 检测 PNG', () => {
  const filePath = path.join(tmpDir, 'detect.png');
  fs.writeFileSync(filePath, Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
  assert.strictEqual(detectFormat(filePath), 'image/png');
});

test('detectFormat: 检测 JPEG', () => {
  const filePath = path.join(tmpDir, 'detect.jpg');
  fs.writeFileSync(filePath, Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]));
  assert.strictEqual(detectFormat(filePath), 'image/jpeg');
});

test('detectFormat: 检测 GIF', () => {
  const filePath = path.join(tmpDir, 'detect.gif');
  fs.writeFileSync(filePath, Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]));
  assert.strictEqual(detectFormat(filePath), 'image/gif');
});

test('detectFormat: 检测 WebP', () => {
  const filePath = path.join(tmpDir, 'detect.webp');
  fs.writeFileSync(filePath, Buffer.from([0x52, 0x49, 0x46, 0x46]));
  assert.strictEqual(detectFormat(filePath), 'image/webp');
});

test('detectFormat: 未知格式返回 null', () => {
  const filePath = path.join(tmpDir, 'unknown.bin');
  fs.writeFileSync(filePath, Buffer.from([0x00, 0x01, 0x02, 0x03]));
  assert.strictEqual(detectFormat(filePath), null);
});

test('sha256: 计算文件哈希', () => {
  const filePath = path.join(tmpDir, 'hash.txt');
  fs.writeFileSync(filePath, 'hello world');
  const hash = sha256(filePath);
  assert.strictEqual(hash.length, 64);
  assert.match(hash, /^[0-9a-f]+$/);
});

test('DownloadManager: 下载正常图片', async () => {
  const { server, port } = await startFixtureServer(0);
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const destPath = path.join(tmpDir, 'downloaded.png');
  const result = await dm.download(`http://localhost:${port}/valid.png`, destPath);

  assert.strictEqual(result.success, true);
  assert.strictEqual(fs.existsSync(destPath), true);

  server.close();
});

test('DownloadManager: 403 forbidden', async () => {
  const { server, port } = await startFixtureServer(0);
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const destPath = path.join(tmpDir, 'forbidden.png');
  const result = await dm.download(`http://localhost:${port}/forbidden.png`, destPath);

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'forbidden');

  server.close();
});

test('DownloadManager: 404 not found', async () => {
  const { server, port } = await startFixtureServer(0);
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const destPath = path.join(tmpDir, 'notfound.png');
  const result = await dm.download(`http://localhost:${port}/notfound.png`, destPath);

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'not_found');

  server.close();
});

test('DownloadManager: 429 rate limited', async () => {
  const { server, port } = await startFixtureServer(0);
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });

  const destPath = path.join(tmpDir, 'ratelimited.png');
  const result = await dm.download(`http://localhost:${port}/ratelimited.png`, destPath);

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'rate_limited');

  server.close();
});

test('DownloadManager: 主机白名单拒绝', async () => {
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
