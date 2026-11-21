// R6-P1-05: 显式配置 DB_PATH，拒绝主库
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const apiDir = path.resolve(__dirname, '../../api');
const Database = require(path.join(apiDir, 'node_modules', 'better-sqlite3'));
const { getDbPath, assertNotMainDb } = require(path.join(apiDir, 'lib/test-config'));

const dbPath = getDbPath(true);
assertNotMainDb(dbPath);
const db = new Database(dbPath, { readonly: false });

console.log('=== 转换为相对路径 ===\n');

const projectRoot = path.resolve(__dirname, '../../..');
const rows = db.prepare("SELECT id, goods_image FROM blind_box_goods WHERE goods_image LIKE 'E:%'").all();
console.log(`找到 ${rows.length} 条绝对路径记录`);

let updated = 0;
const tx = db.transaction(() => {
  const stmt = db.prepare('UPDATE blind_box_goods SET goods_image = ? WHERE id = ?');
  for (const row of rows) {
    const absolutePath = row.goods_image;
    const relativePath = path.relative(projectRoot, absolutePath).replace(/\\/g, '/');
    stmt.run(relativePath, row.id);
    updated++;
  }
});
tx();

console.log(`已更新 ${updated} 条记录`);

// 验证
const samples = db.prepare('SELECT id, goods_name, goods_image FROM blind_box_goods LIMIT 5').all();
console.log('\n样本:');
for (const row of samples) {
  console.log(`  ${row.id}: ${row.goods_image}`);
}

db.close();
