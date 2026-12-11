#!/usr/bin/env node
/**
 * 商品缩略图生成（上线前优化，2026-12-11）。
 * 读取 src/h5/public/assets/mx/manifest.json 的 goods 清单，为每张原图生成最长边 480px 的 WebP，
 * 写到 src/h5/public/assets/mx/goods-thumb/<id>.webp。商城卡片、盒子详情奖品行、商品详情头图用的就是这些缩略图
 * （原图 500 张共 73MB、单张 100KB–1.2MB、最大边 3024px，不能直接上卡片；缩略图 500 张共 6.6MB，单张中位数约 12.6KB）。
 *
 * 480 的取法：商城卡片约 170 CSS px 宽（3 倍屏约 510 设备像素），商品详情头图约 390 CSS px 宽，一套图同时供两处使用。
 *
 * 用法（仓库根目录）：node scripts/make-goods-thumbs.mjs
 * 新导入商品图（manifest.json 的 goods 增项）后重跑一次即可；已存在的缩略图会被覆盖成同样内容。
 * sharp 取自 src/api 的依赖。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'src/api/package.json'));
const sharp = require('sharp');

const PUBLIC = path.join(ROOT, 'src/h5/public');
const TARGET = path.join(PUBLIC, 'assets/mx/goods-thumb');
const SIZE = 480;
const QUALITY = 76;

const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'assets/mx/manifest.json'), 'utf8'));
const entries = Object.entries(manifest.goods || {});
if (!entries.length) {
  console.error('manifest.json 里没有 goods 清单');
  process.exit(1);
}
fs.mkdirSync(TARGET, { recursive: true });

let ok = 0;
let failed = 0;
let srcBytes = 0;
let outBytes = 0;
for (const [id, info] of entries) {
  try {
    const result = await sharp(path.join(PUBLIC, info.url))
      .rotate()
      .resize(SIZE, SIZE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: QUALITY, effort: 5 })
      .toFile(path.join(TARGET, `${id}.webp`));
    ok++;
    srcBytes += fs.statSync(path.join(PUBLIC, info.url)).size;
    outBytes += result.size;
  } catch (e) {
    failed++;
    console.error(`goods ${id} (${info.url}): ${e.message}`);
  }
}

const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
console.log(`缩略图 ${ok} 张，失败 ${failed} 张；原图 ${mb(srcBytes)} → 缩略图 ${mb(outBytes)}；输出目录 ${path.relative(ROOT, TARGET)}`);
process.exit(failed ? 1 : 0);
