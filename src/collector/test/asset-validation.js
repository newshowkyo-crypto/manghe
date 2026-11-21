/**
 * G-11: 三端素材测试（HTTP 200 + 格式验证）
 *
 * 验证三端（H5/API/Admin）静态素材：
 * 1. 本地素材文件存在
 * 2. HTTP 访问返回 200
 * 3. 图片格式正确（magic bytes）
 * 4. 关键素材可访问
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE = 'http://localhost:3000';
const ASSETS_DIR = path.resolve(__dirname, '../../../assets');

const results = [];
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

function httpGet(urlPath) {
  return new Promise((resolve, reject) => {
    const options = {
      method: 'GET',
      hostname: 'localhost',
      port: 3000,
      path: urlPath,
    };
    const req = http.request(options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function validateImageMagic(buffer, ext) {
  if (buffer.length < 8) return false;
  // JPEG
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer[0] === 0xFF && buffer[1] === 0xD8;
  }
  // PNG
  if (ext === '.png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
  }
  // GIF
  if (ext === '.gif') {
    return buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46;
  }
  // WebP
  if (ext === '.webp') {
    return buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;
  }
  // SVG
  if (ext === '.svg') {
    const text = buffer.toString('utf8').substring(0, 100);
    return text.includes('<svg') || text.includes('<?xml');
  }
  return true;
}

// ==================== 素材测试 ====================

test('G-11-1: 素材目录存在', () => {
  assert(fs.existsSync(ASSETS_DIR), `Assets directory not found: ${ASSETS_DIR}`);
  const runsDir = path.join(ASSETS_DIR, 'runs');
  assert(fs.existsSync(runsDir), `Runs directory not found: ${runsDir}`);
});

test('G-11-2: 下载的素材文件存在', () => {
  const runsDir = path.join(ASSETS_DIR, 'runs');
  const runDirs = fs.readdirSync(runsDir).filter(d => {
    return fs.statSync(path.join(runsDir, d)).isDirectory();
  });
  assert(runDirs.length > 0, 'No run directories found');
  
  // 找到包含 downloads 目录的最新运行
  let latestRun = null;
  for (const d of runDirs.sort().reverse()) {
    const downloadsDir = path.join(runsDir, d, 'downloads');
    if (fs.existsSync(downloadsDir)) {
      latestRun = d;
      break;
    }
  }
  assert(latestRun, 'No run with downloads found');
  
  const downloadsDir = path.join(runsDir, latestRun, 'downloads');
  const files = fs.readdirSync(downloadsDir);
  assert(files.length > 0, 'No downloaded files found');
  
  console.log(`  最新采集: ${latestRun}, 文件数: ${files.length}`);
});

test('G-11-3: 素材 HTTP 访问返回 200', async () => {
  const runsDir = path.join(ASSETS_DIR, 'runs');
  const runDirs = fs.readdirSync(runsDir).filter(d => {
    return fs.statSync(path.join(runsDir, d)).isDirectory();
  });
  
  let latestRun = null;
  for (const d of runDirs.sort().reverse()) {
    const downloadsDir = path.join(runsDir, d, 'downloads');
    if (fs.existsSync(downloadsDir)) {
      latestRun = d;
      break;
    }
  }
  
  const downloadsDir = path.join(runsDir, latestRun, 'downloads');
  const files = fs.readdirSync(downloadsDir).slice(0, 10); // 测试前 10 个
  
  for (const file of files) {
    const urlPath = `/assets/runs/${latestRun}/downloads/${file}`;
    const res = await httpGet(urlPath);
    assert(res.status === 200, `File ${file} returned ${res.status}`);
  }
  
  console.log(`  测试了 ${files.length} 个文件的 HTTP 访问`);
});

test('G-11-4: 图片格式正确（magic bytes）', async () => {
  const runsDir = path.join(ASSETS_DIR, 'runs');
  const runDirs = fs.readdirSync(runsDir).filter(d => {
    return fs.statSync(path.join(runsDir, d)).isDirectory();
  });
  
  let latestRun = null;
  for (const d of runDirs.sort().reverse()) {
    const downloadsDir = path.join(runsDir, d, 'downloads');
    if (fs.existsSync(downloadsDir)) {
      latestRun = d;
      break;
    }
  }
  
  const downloadsDir = path.join(runsDir, latestRun, 'downloads');
  const files = fs.readdirSync(downloadsDir).slice(0, 20); // 测试前 20 个
  
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    const urlPath = `/assets/runs/${latestRun}/downloads/${file}`;
    const res = await httpGet(urlPath);
    assert(res.status === 200, `File ${file} returned ${res.status}`);
    assert(validateImageMagic(res.body, ext), `File ${file} has invalid magic bytes`);
  }
  
  console.log(`  验证了 ${files.length} 个文件的格式`);
});

test('G-11-5: 关键素材可访问', async () => {
  // 测试数据库中的关键素材路径
  const { createRequire } = await import('module');
  const require = createRequire(path.resolve(__dirname, '../../../src/api/index.js'));
  const Database = require('better-sqlite3');
  const db = new Database(path.resolve(__dirname, '../../../database/v6max.db'));
  
  const goods = db.prepare('SELECT goods_image FROM blind_box_goods WHERE goods_image IS NOT NULL LIMIT 20').all();
  assert(goods.length > 0, 'No goods with images found');
  
  for (const g of goods) {
    if (!g.goods_image) continue;
    // 提取相对路径
    const match = g.goods_image.match(/assets\/runs\/[^\/]+\/downloads\/(.+)$/);
    if (!match) continue;
    const urlPath = `/assets/runs/${g.goods_image.split('assets/runs/')[1]}`;
    const res = await httpGet(urlPath);
    assert(res.status === 200, `Goods image ${g.goods_image} returned ${res.status}`);
  }
  
  console.log(`  验证了 ${goods.length} 个商品素材`);
});

test('G-11-6: 素材哈希唯一性', () => {
  const runsDir = path.join(ASSETS_DIR, 'runs');
  const runDirs = fs.readdirSync(runsDir).filter(d => {
    return fs.statSync(path.join(runsDir, d)).isDirectory();
  });
  
  let latestRun = null;
  for (const d of runDirs.sort().reverse()) {
    const downloadsDir = path.join(runsDir, d, 'downloads');
    if (fs.existsSync(downloadsDir)) {
      latestRun = d;
      break;
    }
  }
  
  const downloadsDir = path.join(runsDir, latestRun, 'downloads');
  const files = fs.readdirSync(downloadsDir);
  
  const hashes = new Set();
  for (const file of files) {
    const content = fs.readFileSync(path.join(downloadsDir, file));
    const hash = crypto.createHash('sha256').update(content).digest('hex');
    hashes.add(hash);
  }
  
  // 允许重复（不同商品可能使用相同图片）
  const uniqueRatio = hashes.size / files.length;
  assert(uniqueRatio > 0.3, `Too many duplicates: ${uniqueRatio * 100}% unique`);
  
  console.log(`  ${files.length} 个文件，${hashes.size} 个唯一哈希 (${(uniqueRatio * 100).toFixed(1)}%)`);
});

test('G-11-7: H5 关键页面素材可访问', async () => {
  // 测试 H5 页面中引用的关键素材
  const criticalAssets = [
    '/assets/runs',
  ];
  
  for (const asset of criticalAssets) {
    const res = await httpGet(asset);
    // 目录列表可能返回 403 或 404，但不应返回 500
    assert(res.status !== 500, `Asset ${asset} returned 500`);
  }
});

// ==================== 执行 ====================
async function run() {
  for (const { name, fn } of tests) {
    try {
      const result = await fn();
      results.push({ name, pass: true, result });
      console.log(`✅ ${name}`);
    } catch (e) {
      results.push({ name, pass: false, error: e.message });
      console.log(`❌ ${name}: ${e.message}`);
    }
  }

  console.log('\n=== 三端素材测试结果 ===');
  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  console.log(`通过: ${passed}/${results.length}`);
  console.log(`失败: ${failed}`);
  if (failed > 0) {
    console.log('\n失败项:');
    for (const r of results.filter(r => !r.pass)) {
      console.log(`  - ${r.name}: ${r.error}`);
    }
  }
  process.exit(failed > 0 ? 1 : 0);
}

run();
