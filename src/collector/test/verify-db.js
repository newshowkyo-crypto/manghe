import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(__dirname, '../../api');
const require = createRequire(pathToFileURL(path.join(apiDir, 'index.js')));
const Database = require('better-sqlite3');

const dbPath = process.argv[2] || '../../database/v6max.db';
const db = new Database(dbPath, { readonly: true });

// 统计
const total = db.prepare('SELECT COUNT(*) as c FROM blind_box_goods').get().c;
const updated = db.prepare("SELECT COUNT(*) as c FROM blind_box_goods WHERE goods_image LIKE '%assets/runs%'").get().c;
const notUpdated = db.prepare("SELECT COUNT(*) as c FROM blind_box_goods WHERE goods_image NOT LIKE '%assets/runs%' OR goods_image IS NULL").get().c;

console.log('总商品数:', total);
console.log('已更新(本地路径):', updated);
console.log('未更新:', notUpdated);

// 抽样
const samples = db.prepare('SELECT id, goods_image FROM blind_box_goods LIMIT 5').all();
console.log('\n样本:');
for (const s of samples) {
  console.log(`  ${s.id}: ${s.goods_image}`);
}

// 验证文件存在性
const manifestPath = process.argv[3];
if (manifestPath && fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  let exists = 0, missing = 0;
  for (const r of manifest.records) {
    if (r.status === 'downloaded') {
      if (fs.existsSync(r.local_path)) exists++;
      else missing++;
    }
  }
  console.log(`\n文件存在: ${exists}, 缺失: ${missing}`);
}

db.close();
