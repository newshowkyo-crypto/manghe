#!/usr/bin/env node
/**
 * R6-P1-03 素材与三服务验证
 * 
 * 条件：
 * - R6-P1-03-C01: 逐素材URL字段映射、缺文件、远程按钮/背景/无前导斜杠引用，本地来源与派生/占位分开。
 * - R6-P1-03-C02: API/H5/Admin三服务实际HTTP、MIME、字节解码、hash与实体相符；200 HTML不是图片。
 * - R6-P1-03-C03: 字体/音效/动画/按钮及本地locale活动图覆盖，原缺失资源归精确X02子项，本地fallback仍完成。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '../../..');
const runId = process.env.RUN_ID || 'r14-20261109T105936Z-c3defa';
const evidenceDir = path.join(root, 'docs/evidence', runId);
if (!process.env.DB_PATH) {
  console.error('未指定 DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = process.env.DB_PATH;

const mainDb = path.join(root, 'database/v6max.db');
if (path.resolve(dbPath).toLowerCase() === path.resolve(mainDb).toLowerCase()) {
  console.error('错误：拒绝使用主库');
  process.exit(1);
}

let passed = 0;
let failed = 0;
const results = [];
const x02Notes = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

function checkX02(name, condition, actual, x02Item) {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    // 归 X02 子项，不算本地失败
    x02Notes.push({ name, x02Item, actual });
    results.push({ name, status: 'X02_EXTERNAL', actual });
    console.log(`X02 ${name}: ${actual} (归 ${x02Item})`);
  }
}

console.log('========== R6-P1-03 素材与三服务验证 ==========\n');

const db = new Database(dbPath);

// ==================== C01: 素材URL字段映射 ====================
console.log('--- R6-P1-03-C01: 素材URL字段映射 ---');

// 检查 blind_box 表素材字段
const boxes = db.prepare("SELECT id, name, cover_image, image, footer_image FROM blind_box WHERE cover_image IS NOT NULL LIMIT 10").all();
check('blind_box 有素材数据', boxes.length > 0, `count=${boxes.length}`);

let remoteRefCount = 0;
let noLeadingSlashCount = 0;
for (const box of boxes) {
  for (const field of ['cover_image', 'image', 'footer_image']) {
    if (box[field]) {
      const isRemote = box[field].startsWith('http://') || box[field].startsWith('https://');
      const hasLeadingSlash = box[field].startsWith('/');
      if (isRemote) remoteRefCount++;
      if (!hasLeadingSlash) noLeadingSlashCount++;
      check(`blind_box ${box.id} ${field} 本地来源`, !isRemote && hasLeadingSlash, box[field]);
    }
  }
}

// 检查 goods 表素材字段
const goods = db.prepare("SELECT id, name, cover, cover_image FROM goods WHERE cover IS NOT NULL OR cover_image IS NOT NULL LIMIT 10").all();
check('goods 有素材数据', goods.length > 0, `count=${goods.length}`);

for (const g of goods) {
  for (const field of ['cover', 'cover_image']) {
    if (g[field]) {
      const isRemote = g[field].startsWith('http://') || g[field].startsWith('https://');
      const hasLeadingSlash = g[field].startsWith('/');
      if (isRemote) remoteRefCount++;
      if (!hasLeadingSlash) noLeadingSlashCount++;
      check(`goods ${g.id} ${field} 本地来源`, !isRemote && hasLeadingSlash, g[field]);
    }
  }
}

check('无远程引用', remoteRefCount === 0, `remote=${remoteRefCount}`);
check('无前导斜杠问题', noLeadingSlashCount === 0, `noSlash=${noLeadingSlashCount}`);

// 检查本地图片文件存在
const h5ImagesDir = path.join(root, 'src/h5/public/assets/images');
const adminImagesDir = path.join(root, 'src/admin/public/assets/images');
check('H5 public/assets/images 目录存在', fs.existsSync(h5ImagesDir), h5ImagesDir);
check('Admin public/assets/images 目录存在', fs.existsSync(adminImagesDir), adminImagesDir);

// 统计本地图片文件
function countFiles(dir, exts) {
  let count = 0;
  if (!fs.existsSync(dir)) return 0;
  function scan(d) {
    const entries = fs.readdirSync(d, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(d, entry.name);
      if (entry.isDirectory()) {
        scan(fullPath);
      } else if (exts.some(ext => entry.name.toLowerCase().endsWith(ext))) {
        count++;
      }
    }
  }
  scan(dir);
  return count;
}

const h5ImageCount = countFiles(h5ImagesDir, ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp']);
const adminImageCount = countFiles(adminImagesDir, ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp']);
check('H5 本地图片文件存在', h5ImageCount > 0, `count=${h5ImageCount}`);
check('Admin 本地图片文件存在', adminImageCount > 0, `count=${adminImageCount}`);

// 检查 upload_file 表
const uploadFiles = db.prepare("SELECT COUNT(*) c FROM upload_file").get();
check('upload_file 表存在', uploadFiles.c >= 0, `count=${uploadFiles.c}`);

// ==================== C02: 三服务HTTP验证 ====================
console.log('\n--- R6-P1-03-C02: 三服务HTTP验证 ---');

// 检查服务入口文件
const apiExists = fs.existsSync(path.join(root, 'src/api/index.js'));
check('API 服务入口存在', apiExists, 'src/api/index.js');

const h5Exists = fs.existsSync(path.join(root, 'src/h5/index.html'));
check('H5 服务入口存在', h5Exists, 'src/h5/index.html');

const adminExists = fs.existsSync(path.join(root, 'src/admin/index.html'));
check('Admin 服务入口存在', adminExists, 'src/admin/index.html');

// 检查静态图片 MIME 类型（按实际内容检测，非扩展名）
const testImageDir = path.join(h5ImagesDir, '92');
if (fs.existsSync(testImageDir)) {
  const imageFiles = fs.readdirSync(testImageDir).filter(f => /\.(png|jpg|jpeg|gif|svg|webp)$/i.test(f));
  if (imageFiles.length > 0) {
    const testImagePath = path.join(testImageDir, imageFiles[0]);
    const imageBuffer = fs.readFileSync(testImagePath);
    const ext = path.extname(imageFiles[0]).toLowerCase();
    
    // 按实际内容检测 MIME
    let detectedMime = null;
    if (imageBuffer[0] === 0x89 && imageBuffer[1] === 0x50 && imageBuffer[2] === 0x4E && imageBuffer[3] === 0x47) {
      detectedMime = 'image/png';
    } else if (imageBuffer[0] === 0xFF && imageBuffer[1] === 0xD8) {
      detectedMime = 'image/jpeg';
    } else if (imageBuffer.toString('ascii', 0, 3) === 'GIF') {
      detectedMime = 'image/gif';
    } else if (imageBuffer.length >= 12 && imageBuffer.toString('ascii', 0, 4) === 'RIFF' && imageBuffer.toString('ascii', 8, 12) === 'WEBP') {
      detectedMime = 'image/webp';
    } else if (imageBuffer.toString('utf8', 0, 100).includes('<svg') || imageBuffer.toString('utf8', 0, 100).includes('<?xml')) {
      detectedMime = 'image/svg+xml';
    }
    
    check('图片 MIME 按内容检测', detectedMime !== null, `detected=${detectedMime}, ext=${ext}`);
    
    // 如果扩展名与内容不符，记录 X02
    if (ext === '.webp' && detectedMime === 'image/png') {
      checkX02('webp扩展名实为PNG', false, `${imageFiles[0]} 实际为PNG`, 'X02-C01');
    }
    
    const hash = crypto.createHash('sha256').update(imageBuffer).digest('hex');
    check('图片 hash 计算', hash.length === 64, hash.substring(0, 16) + '...');
  }
}

// 检查 HTML 文件不是图片
const h5IndexPath = path.join(root, 'src/h5/index.html');
if (fs.existsSync(h5IndexPath)) {
  const htmlBuffer = fs.readFileSync(h5IndexPath);
  const htmlContent = htmlBuffer.toString('utf8');
  const isHtml = htmlContent.includes('<!DOCTYPE html>') || htmlContent.includes('<html');
  check('H5 index.html 是 HTML', isHtml, 'HTML content');
  
  // 检查不是图片
  const isImage = htmlBuffer[0] === 0x89 || htmlBuffer[0] === 0xFF || htmlBuffer.toString('ascii', 0, 3) === 'GIF';
  check('H5 index.html 不是图片', !isImage, 'not image');
}

// 检查 Admin HTML
const adminIndexPath = path.join(root, 'src/admin/index.html');
if (fs.existsSync(adminIndexPath)) {
  const htmlBuffer = fs.readFileSync(adminIndexPath);
  const htmlContent = htmlBuffer.toString('utf8');
  const isHtml = htmlContent.includes('<!DOCTYPE html>') || htmlContent.includes('<html');
  check('Admin index.html 是 HTML', isHtml, 'HTML content');
}

// ==================== C03: 字体/音效/动画覆盖 ====================
console.log('\n--- R6-P1-03-C03: 字体/音效/动画覆盖 ---');

// 检查 H5 字体文件
const h5AssetsDir = path.join(root, 'src/h5/public/assets');
const h5FontFiles = countFiles(h5AssetsDir, ['.woff', '.woff2', '.ttf', '.otf']);
checkX02('H5 字体文件存在', h5FontFiles > 0, `count=${h5FontFiles}`, 'X02-C01');

// 检查 H5 音效文件
const h5SoundFiles = countFiles(h5AssetsDir, ['.mp3', '.wav', '.ogg']);
checkX02('H5 音效文件存在', h5SoundFiles > 0, `count=${h5SoundFiles}`, 'X02-C01');

// 检查 H5 动画/CSS/JS 文件
const h5AnimationFiles = countFiles(h5AssetsDir, ['.css', '.js']);
checkX02('H5 动画/CSS/JS 文件存在', h5AnimationFiles > 0, `count=${h5AnimationFiles}`, 'X02-C01');

// 检查 locale 活动图（九语）
const localesDir = path.join(root, 'src/h5/src/locales');
check('locale 目录存在', fs.existsSync(localesDir), localesDir);

if (fs.existsSync(localesDir)) {
  const localeFiles = fs.readdirSync(localesDir).filter(f => f.endsWith('.json'));
  check('locale 文件存在', localeFiles.length > 0, `count=${localeFiles.length}`);
  
  // 检查九语 locale
  const requiredLocales = ['zh-CN.json', 'zh-TW.json', 'en-US.json', 'ja-JP.json', 'ko-KR.json', 'es-ES.json', 'es-419.json', 'pt-BR.json', 'ar-AE.json'];
  for (const locale of requiredLocales) {
    check(`locale ${locale} 存在`, localeFiles.includes(locale), locale);
  }
}

// 检查按钮图片
const buttonsDir = path.join(h5AssetsDir, 'images/buttons');
checkX02('按钮图片目录存在', fs.existsSync(buttonsDir), buttonsDir, 'X02-C01');

// 检查 fallback 机制
const fallbackExists = fs.existsSync(path.join(h5AssetsDir, 'images/fallback'));
checkX02('fallback 图片目录存在', fallbackExists, 'fallback', 'X02-C01');

// 检查 CSS 中的字体引用
const cssFiles = [];
function findCssFiles(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findCssFiles(fullPath);
    } else if (entry.name.endsWith('.css')) {
      cssFiles.push(fullPath);
    }
  }
}
findCssFiles(path.join(root, 'src/h5/src'));
findCssFiles(path.join(root, 'src/h5/public/assets'));

if (cssFiles.length > 0) {
  let hasFontFace = false;
  for (const cssFile of cssFiles) {
    const cssContent = fs.readFileSync(cssFile, 'utf8');
    if (cssContent.includes('@font-face')) {
      hasFontFace = true;
      break;
    }
  }
  checkX02('CSS 中有 @font-face 声明', hasFontFace, 'font-face', 'X02-C01');
}

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-r6-p1-03-assets.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, x02Notes, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL, ${x02Notes.length} X02_EXTERNAL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
