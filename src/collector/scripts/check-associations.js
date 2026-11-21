import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const apiDir = path.resolve(__dirname, '../../api');
const Database = require(path.join(apiDir, 'node_modules', 'better-sqlite3'));

const dbPath = path.resolve(__dirname, '../../../database/v6max.db');
const db = new Database(dbPath, { readonly: true });

console.log('=== 关联检查 ===\n');

// 1. 盲盒数量
const boxCount = db.prepare('SELECT COUNT(*) c FROM blind_box').get().c;
console.log(`盲盒数量: ${boxCount}`);

// 2. 奖品数量
const goodsCount = db.prepare('SELECT COUNT(*) c FROM blind_box_goods').get().c;
console.log(`奖品数量: ${goodsCount}`);

// 3. 概率分组
const oddsGroupCount = db.prepare('SELECT COUNT(*) c FROM odds_group').get().c;
console.log(`概率分组: ${oddsGroupCount}`);

// 4. 概率版本
const versionCount = db.prepare('SELECT COUNT(*) c FROM probability_version').get().c;
console.log(`概率版本: ${versionCount}`);

// 5. 每个盲盒的奖品数
console.log('\n--- 每个盲盒的奖品数 ---');
const boxGoods = db.prepare(`
  SELECT b.id, b.name, COUNT(g.id) as goods_count
  FROM blind_box b
  LEFT JOIN blind_box_goods g ON g.box_id = b.id
  GROUP BY b.id
  ORDER BY b.id
`).all();
for (const row of boxGoods.slice(0, 10)) {
  console.log(`  盲盒 ${row.id} (${row.name}): ${row.goods_count} 个奖品`);
}
if (boxGoods.length > 10) {
  console.log(`  ... 共 ${boxGoods.length} 个盲盒`);
}

// 6. 等级分布
console.log('\n--- 奖品等级分布 ---');
const levels = db.prepare(`
  SELECT goods_level, COUNT(*) c
  FROM blind_box_goods
  GROUP BY goods_level
  ORDER BY c DESC
`).all();
for (const row of levels) {
  console.log(`  ${row.goods_level}: ${row.c}`);
}

// 7. 运营关联（盲盒 -> 概率分组 -> 概率版本）
console.log('\n--- 运营关联 ---');
const boxWithOdds = db.prepare(`
  SELECT b.id, b.name, b.odds_group_id, og.name as odds_name, og.status as odds_status
  FROM blind_box b
  LEFT JOIN odds_group og ON og.id = b.odds_group_id
  LIMIT 10
`).all();
for (const row of boxWithOdds) {
  console.log(`  盲盒 ${row.id} (${row.name}) -> 分组 ${row.odds_group_id} (${row.odds_name}) [${row.odds_status === 1 ? '启用' : '禁用'}]`);
}

// 8. 图片覆盖
console.log('\n--- 图片覆盖 ---');
const totalGoods = db.prepare('SELECT COUNT(*) c FROM blind_box_goods').get().c;
const goodsWithImage = db.prepare("SELECT COUNT(*) c FROM blind_box_goods WHERE goods_image IS NOT NULL AND goods_image != ''").get().c;
console.log(`  奖品图片覆盖: ${goodsWithImage}/${totalGoods} (${(goodsWithImage/totalGoods*100).toFixed(1)}%)`);

const totalBoxes = db.prepare('SELECT COUNT(*) c FROM blind_box').get().c;
const boxesWithImage = db.prepare("SELECT COUNT(*) c FROM blind_box WHERE cover_image IS NOT NULL AND cover_image != ''").get().c;
console.log(`  盲盒封面覆盖: ${boxesWithImage}/${totalBoxes} (${(boxesWithImage/totalBoxes*100).toFixed(1)}%)`);

// 9. 本地图片路径
console.log('\n--- 本地图片路径 ---');
const localImages = db.prepare("SELECT COUNT(*) c FROM blind_box_goods WHERE goods_image LIKE '/assets/%' OR goods_image LIKE 'assets/%'").get().c;
console.log(`  本地路径奖品: ${localImages}/${totalGoods}`);

db.close();
