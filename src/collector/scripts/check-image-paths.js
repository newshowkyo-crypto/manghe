import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const apiDir = path.resolve(__dirname, '../../api');
const Database = require(path.join(apiDir, 'node_modules', 'better-sqlite3'));
const db = new Database(path.resolve(__dirname, '../../../database/v6max.db'), { readonly: true });

console.log('=== 图片路径检查 ===\n');

const samples = db.prepare('SELECT id, goods_name, goods_image FROM blind_box_goods LIMIT 10').all();
for (const row of samples) {
  console.log(`  ${row.id}: ${row.goods_name}`);
  console.log(`    ${row.goods_image}`);
}

// 检查本地路径
const localPaths = db.prepare("SELECT COUNT(*) c FROM blind_box_goods WHERE goods_image LIKE '%assets%'").get().c;
console.log(`\n包含 'assets' 的路径: ${localPaths}`);

const absPaths = db.prepare("SELECT COUNT(*) c FROM blind_box_goods WHERE goods_image LIKE 'E:%'").get().c;
console.log(`绝对路径: ${absPaths}`);

const urlPaths = db.prepare("SELECT COUNT(*) c FROM blind_box_goods WHERE goods_image LIKE 'http%'").get().c;
console.log(`URL 路径: ${urlPaths}`);

const nullPaths = db.prepare("SELECT COUNT(*) c FROM blind_box_goods WHERE goods_image IS NULL OR goods_image = ''").get().c;
console.log(`空路径: ${nullPaths}`);

db.close();
