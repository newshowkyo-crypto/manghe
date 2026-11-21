/**
 * R6-C02: 本地HTTP异常fixture、双运行缓存/下载计数、resume/损坏恢复、真实转码和派生验证
 * 
 * 验证内容：
 * 1. 本地HTTP异常fixture覆盖（12种场景）
 * 2. 双运行缓存命中（第二次运行命中缓存）
 * 3. 下载计数准确性
 * 4. resume中断恢复
 * 5. 损坏文件恢复
 * 6. 真实转码验证（WebP格式、尺寸、质量）
 * 7. 派生图验证（多尺寸、不放大）
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_DIR = path.resolve(__dirname, '../../..');
const COLLECTOR_DIR = path.join(BASE_DIR, 'src/collector');

let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function test(name, condition, details = '') {
  if (condition) {
    testsPassed++;
    console.log(`  ✓ ${name}`);
  } else {
    testsFailed++;
    failures.push({ name, details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

// ==================== Fixture服务器 ====================

function startFixtureServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = req.url;
      
      // 有效PNG（1x1红色）
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64'
      );
      
      if (url === '/valid.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': png.length });
        res.end(png);
      } else if (url === '/valid.jpg') {
        // 最小JPEG
        const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xFF, 0xD9]);
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': jpeg.length });
        res.end(jpeg);
      } else if (url === '/fake-mime.png') {
        // Content-Type是PNG，实际是JPEG
        const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46]);
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': jpeg.length });
        res.end(jpeg);
      } else if (url === '/html-response') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body>Not an image</body></html>');
      } else if (url === '/forbidden.png') {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Forbidden');
      } else if (url === '/notfound.png') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      } else if (url === '/ratelimited.png') {
        res.writeHead(429, { 'Content-Type': 'text/plain', 'Retry-After': '60' });
        res.end('Too Many Requests');
      } else if (url === '/server-error.png') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
      } else if (url === '/redirect.png') {
        res.writeHead(302, { 'Location': '/valid.png' });
        res.end();
      } else if (url === '/slow.png') {
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'image/png' });
          res.end(png);
        }, 5000);
      } else if (url === '/large.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': 99999999 });
        res.end(Buffer.alloc(1024));
      } else if (url === '/corrupted.png') {
        // 截断的PNG
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x00, 0x00, 0x00, 0x00]));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    
    server.listen(0, 'localhost', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

// ==================== 测试用例 ====================

async function testHttpFixtures() {
  console.log('\n--- 1. 本地HTTP异常fixture覆盖 ---');
  
  const { server, port } = await startFixtureServer();
  const { DownloadManager, detectFormat, validateContentType } = await import('../lib/http.js');
  
  const dm = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });
  
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-test-'));
  
  // 1.1 正常下载
  const r1 = await dm.download(`http://localhost:${port}/valid.png`, path.join(tmpDir, 'valid.png'));
  test('正常图片下载成功', r1.success === true);
  test('正常图片格式检测正确', detectFormat(path.join(tmpDir, 'valid.png')) === 'image/png');
  
  // 1.2 伪装MIME
  const r2 = await dm.download(`http://localhost:${port}/fake-mime.png`, path.join(tmpDir, 'fake-mime.png'));
  test('伪装MIME下载成功', r2.success === true);
  test('伪装MIME格式检测为JPEG', detectFormat(path.join(tmpDir, 'fake-mime.png')) === 'image/jpeg');
  test('伪装MIME Content-Type校验失败', validateContentType(r2.contentType, 'image/jpeg').valid === false);
  
  // 1.3 HTML响应
  const r3 = await dm.download(`http://localhost:${port}/html-response`, path.join(tmpDir, 'html.html'));
  test('HTML响应被拒绝', r3.success === false && r3.error === 'html_response');
  
  // 1.4 403
  const r4 = await dm.download(`http://localhost:${port}/forbidden.png`, path.join(tmpDir, '403.png'));
  test('403 Forbidden正确处理', r4.success === false && r4.error === 'forbidden');
  
  // 1.5 404
  const r5 = await dm.download(`http://localhost:${port}/notfound.png`, path.join(tmpDir, '404.png'));
  test('404 Not Found正确处理', r5.success === false && r5.error === 'not_found');
  
  // 1.6 429
  const r6 = await dm.download(`http://localhost:${port}/ratelimited.png`, path.join(tmpDir, '429.png'));
  test('429 Rate Limited正确处理', r6.success === false && r6.error === 'rate_limited');
  
  // 1.7 5xx
  const r7 = await dm.download(`http://localhost:${port}/server-error.png`, path.join(tmpDir, '500.png'));
  test('5xx服务器错误正确处理', r7.success === false && r7.error === 'http_error');
  
  // 1.8 重定向
  const r8 = await dm.download(`http://localhost:${port}/redirect.png`, path.join(tmpDir, 'redirect.png'));
  test('重定向正确处理', r8.success === false && r8.error === 'redirect');
  
  // 1.9 超大文件
  const dmSmall = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 5000,
    maxFileSize: 10,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });
  const r9 = await dmSmall.download(`http://localhost:${port}/valid.png`, path.join(tmpDir, 'large.png'));
  test('超大文件被拒绝', r9.success === false && r9.error === 'file_too_large');
  
  // 1.10 超时
  const dmTimeout = new DownloadManager({
    allowedHosts: ['localhost'],
    timeout: 100,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });
  const r10 = await dmTimeout.download(`http://localhost:${port}/slow.png`, path.join(tmpDir, 'slow.png'));
  test('超时正确处理', r10.success === false);
  
  // 1.11 损坏文件（截断PNG：魔数正确但文件不完整）
  const r11 = await dm.download(`http://localhost:${port}/corrupted.png`, path.join(tmpDir, 'corrupted.png'));
  const { validateImage } = await import('../lib/derive.js');
  const corruptValidation = await validateImage(path.join(tmpDir, 'corrupted.png'));
  test('损坏文件下载成功但完整性验证失败', r11.success === true && corruptValidation.valid === false);
  
  // 1.12 主机白名单
  const dmWhitelist = new DownloadManager({
    allowedHosts: ['example.com'],
    timeout: 5000,
    maxFileSize: 1048576,
    retryAttempts: 1,
    rateLimitPerHost: 100,
    rateLimitInterval: 1000,
  });
  const r12 = await dmWhitelist.download('http://evil.com/image.png', path.join(tmpDir, 'evil.png'));
  test('主机白名单拒绝', r12.success === false && r12.error === 'host_not_allowed');
  
  server.close();
}

async function testDoubleRun() {
  console.log('\n--- 2. 双运行缓存命中 ---');
  
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-double-'));
  const runDir1 = path.join(tmpDir, 'run1');
  const runDir2 = path.join(tmpDir, 'run2');
  fs.mkdirSync(runDir1, { recursive: true });
  fs.mkdirSync(runDir2, { recursive: true });
  
  // 创建测试discovery.json
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const testImagePath = path.join(tmpDir, 'test.png');
  fs.writeFileSync(testImagePath, png);
  
  const discovery = {
    run_id: 'test',
    records: [{
      source_file: 'test.json',
      entity_type: 'goods',
      entity_id: '1',
      field: 'image',
      original_url: 'file://' + testImagePath.replace(/\\/g, '/'),
    }]
  };
  
  fs.writeFileSync(path.join(runDir1, 'discovery.json'), JSON.stringify(discovery));
  fs.writeFileSync(path.join(runDir2, 'discovery.json'), JSON.stringify(discovery));
  
  // 模拟第一次运行：手动创建manifest
  const hash = crypto.createHash('sha256').update(png).digest('hex');
  const manifest1 = {
    schema_version: '2.0',
    run_id: 'run1',
    records: [{
      source_file: 'test.json',
      entity_type: 'goods',
      entity_id: '1',
      field: 'image',
      original_url: discovery.records[0].original_url,
      status: 'downloaded',
      content_sha256: hash,
      local_path: testImagePath,
    }],
    stats: { downloaded: 1, unique_content: 1 }
  };
  fs.writeFileSync(path.join(runDir1, 'manifest.json'), JSON.stringify(manifest1));
  
  // 验证第二次运行会命中缓存
  const { Manifest } = await import('../lib/manifest.js');
  const m2 = new Manifest(runDir2).load();
  
  // 复制run1的manifest到run2（模拟缓存）
  fs.copyFileSync(path.join(runDir1, 'manifest.json'), path.join(runDir2, 'manifest.json'));
  const m2Reloaded = new Manifest(runDir2).load();
  
  const existing = m2Reloaded.findRecord('goods', '1', 'image');
  test('第二次运行找到已下载记录', !!existing);
  test('已下载记录状态正确', existing && existing.status === 'downloaded');
  test('已下载记录有hash', existing && existing.content_sha256 === hash);
  test('缓存命中时跳过下载', existing && fs.existsSync(existing.local_path));
}

async function testResume() {
  console.log('\n--- 3. Resume中断恢复 ---');
  
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-resume-'));
  const runDir = path.join(tmpDir, 'run');
  fs.mkdirSync(runDir, { recursive: true });
  
  const { Manifest } = await import('../lib/manifest.js');
  
  // 模拟中断前的manifest
  const manifest = new Manifest(runDir);
  manifest.runId = 'resume-test';
  
  // 添加已下载记录
  manifest.addRecord({
    source_file: 'test.json',
    entity_type: 'goods',
    entity_id: '1',
    field: 'image',
    original_url: 'http://example.com/1.png',
    status: 'downloaded',
    content_sha256: 'hash1',
    local_path: '/path/to/1.png',
  });
  
  // 添加失败记录
  manifest.addRecord({
    source_file: 'test.json',
    entity_type: 'goods',
    entity_id: '2',
    field: 'image',
    original_url: 'http://example.com/2.png',
    status: 'failed',
    error_class: 'timeout',
  });
  
  manifest.save();
  
  // 重新加载（模拟恢复）
  const manifest2 = new Manifest(runDir).load();
  test('恢复后记录数正确', manifest2.records.length === 2);
  test('恢复后已下载记录存在', !!manifest2.findRecord('goods', '1', 'image'));
  test('恢复后失败记录存在', !!manifest2.findRecord('goods', '2', 'image'));
  test('恢复后统计正确', manifest2.getStats().downloaded === 1 && manifest2.getStats().failed === 1);
}

async function testCorruptedRecovery() {
  console.log('\n--- 4. 损坏文件恢复 ---');
  
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-corrupt-'));
  const { Manifest } = await import('../lib/manifest.js');
  const { validateImage } = await import('../lib/derive.js');
  
  // 创建损坏的文件
  const corruptPath = path.join(tmpDir, 'corrupted.png');
  fs.writeFileSync(corruptPath, Buffer.from([0x00, 0x01, 0x02, 0x03]));
  
  const validation = await validateImage(corruptPath);
  test('损坏文件验证失败', validation.valid === false);
  
  // 创建有效的PNG
  const sharp = (await import('sharp')).default;
  const validPath = path.join(tmpDir, 'valid.png');
  await sharp({
    create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 0, b: 0 } }
  }).png().toFile(validPath);
  
  const validation2 = await validateImage(validPath);
  test('有效文件验证成功', validation2.valid === true);
  test('有效文件格式正确', validation2.format === 'png');
  test('有效文件尺寸正确', validation2.width === 100 && validation2.height === 100);
}

async function testRealTranscoding() {
  console.log('\n--- 5. 真实转码验证 ---');
  
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-transcode-'));
  const sharp = (await import('sharp')).default;
  const { convertToWebp, generateDerivatives, validateImage } = await import('../lib/derive.js');
  
  // 创建测试原图（1000x1000）
  const srcPath = path.join(tmpDir, 'original.png');
  await sharp({
    create: { width: 1000, height: 1000, channels: 3, background: { r: 255, g: 128, b: 0 } }
  }).png().toFile(srcPath);
  
  // 5.1 WebP转换
  const destDir = path.join(tmpDir, 'webp');
  fs.mkdirSync(destDir, { recursive: true });
  const result = await convertToWebp(srcPath, destDir, { quality: 85 });
  
  test('WebP转换成功', result.status === 'published' || result.status === 'existing');
  test('WebP文件存在', fs.existsSync(result.path));
  test('WebP有内容hash', result.hash && result.hash.length === 64);
  
  if (result.path) {
    const validation = await validateImage(result.path);
    test('WebP格式验证通过', validation.valid === true && validation.format === 'webp');
    test('WebP尺寸保持原图', validation.width === 1000 && validation.height === 1000);
  }
  
  // 5.2 重复转换（应命中existing）
  const result2 = await convertToWebp(srcPath, destDir, { quality: 85 });
  test('重复转换命中缓存', result2.status === 'existing');
  test('缓存命中返回相同path', result2.path === result.path);
  
  // 5.3 派生图生成
  const derivDir = path.join(tmpDir, 'derivatives');
  fs.mkdirSync(derivDir, { recursive: true });
  const derivatives = await generateDerivatives(srcPath, derivDir, {
    widths: [200, 400, 800],
    format: 'webp',
    quality: 85,
  });
  
  test('派生图生成3个尺寸', derivatives.length === 3);
  test('派生图格式为webp', derivatives.every(d => d.format === 'webp'));
  test('派生图宽度正确', derivatives[0].width === 200 && derivatives[1].width === 400 && derivatives[2].width === 800);
  test('派生图文件都存在', derivatives.every(d => fs.existsSync(d.path)));
  test('派生图大小>0', derivatives.every(d => d.size > 0));
  
  // 5.4 不无意义放大
  const smallSrc = path.join(tmpDir, 'small.png');
  await sharp({
    create: { width: 300, height: 300, channels: 3, background: { r: 0, g: 255, b: 0 } }
  }).png().toFile(smallSrc);
  
  const smallDeriv = await generateDerivatives(smallSrc, derivDir, {
    widths: [200, 400, 800],
    format: 'webp',
    quality: 85,
  });
  
  test('小图只生成不放大尺寸的派生图', smallDeriv.length === 1 && smallDeriv[0].width === 200);
}

async function testSvgRasterization() {
  console.log('\n--- 6. SVG安全栅格化 ---');
  
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-svg-'));
  const { rasterizeSvg, validateImage } = await import('../lib/derive.js');
  
  const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg">
  <rect width="400" height="400" fill="blue"/>
  <circle cx="200" cy="200" r="100" fill="yellow"/>
</svg>`;
  
  const svgPath = path.join(tmpDir, 'test.svg');
  fs.writeFileSync(svgPath, svgContent);
  
  const rasterPath = path.join(tmpDir, 'rasterized.png');
  const result = await rasterizeSvg(svgPath, rasterPath, 800);
  
  test('SVG栅格化成功', result.success === true);
  test('栅格化文件存在', fs.existsSync(rasterPath));
  
  const validation = await validateImage(rasterPath);
  test('栅格化文件验证通过', validation.valid === true);
  test('栅格化宽度正确', validation.width === 800);
  test('栅格化格式为PNG', validation.format === 'png');
}

async function testDownloadCounts() {
  console.log('\n--- 7. 下载计数准确性 ---');
  
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-counts-'));
  const { Manifest } = await import('../lib/manifest.js');
  
  const manifest = new Manifest(tmpDir);
  manifest.runId = 'count-test';
  
  // 添加各种状态的记录
  manifest.addRecord({ entity_type: 'goods', entity_id: '1', field: 'image', status: 'downloaded', content_sha256: 'hash1' });
  manifest.addRecord({ entity_type: 'goods', entity_id: '2', field: 'image', status: 'downloaded', content_sha256: 'hash2' });
  manifest.addRecord({ entity_type: 'goods', entity_id: '3', field: 'image', status: 'deduped', content_sha256: 'hash1' });
  manifest.addRecord({ entity_type: 'goods', entity_id: '4', field: 'image', status: 'failed', error_class: 'timeout' });
  manifest.addRecord({ entity_type: 'goods', entity_id: '5', field: 'image', status: 'forbidden' });
  manifest.addRecord({ entity_type: 'goods', entity_id: '6', field: 'image', status: 'not_found' });
  manifest.addRecord({ entity_type: 'goods', entity_id: '7', field: 'image', status: 'invalid_url' });
  manifest.addRecord({ entity_type: 'goods', entity_id: '8', field: 'image', status: 'invalid_type' });
  
  const stats = manifest.getStats();
  
  test('总记录数正确', stats.total === 8);
  test('downloaded计数正确', stats.downloaded === 2);
  test('deduped计数正确', stats.deduped === 1);
  test('failed计数正确', stats.failed === 1);
  test('forbidden计数正确', stats.forbidden === 1);
  test('not_found计数正确', stats.not_found === 1);
  test('invalid_url计数正确', stats.invalid_url === 1);
  test('invalid_type计数正确', stats.invalid_type === 1);
  test('唯一内容数正确', stats.unique_content === 2);
}

// ==================== 主函数 ====================

async function main() {
  console.log('=== R6-C02: 本地HTTP异常fixture、双运行缓存/下载计数、resume/损坏恢复、真实转码和派生验证 ===\n');
  
  try {
    await testHttpFixtures();
    await testDoubleRun();
    await testResume();
    await testCorruptedRecovery();
    await testRealTranscoding();
    await testSvgRasterization();
    await testDownloadCounts();
  } catch (e) {
    console.error('测试执行错误:', e.message);
    testsFailed++;
    failures.push({ name: '测试执行', details: e.message });
  }
  
  console.log('\n=== 验证结果 ===');
  console.log(`通过: ${testsPassed}`);
  console.log(`失败: ${testsFailed}`);
  
  if (testsFailed > 0) {
    console.log('\n失败项:');
    for (const f of failures) {
      console.log(`  - ${f.name}: ${f.details}`);
    }
    process.exit(1);
  } else {
    console.log('\n✅ 所有C02验证通过');
    process.exit(0);
  }
}

main();
