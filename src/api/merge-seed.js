/**
 * 合并旧的 src/database/v6max.db（seed 数据所在）到主库 database/v6max.db
 * 幂等：按主键 upsert，已存在的行跳过。
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const OLD = 'E:/逆向/1/src/database/v6max.db';
const MAIN = 'E:/逆向/1/database/v6max.db';

if (!fs.existsSync(OLD)) { console.log('旧库不存在，跳过'); process.exit(0); }

const oldDb = new Database(OLD, { readonly: true });
const main = new Database(MAIN);
main.pragma('journal_mode = WAL');

// 只合并主库缺失或数据较少的表
const TABLES = [
  'member', 'member_level', 'member_consumption_level', 'currency', 'currency_rate',
  'country_currency', 'admin', 'auth_group', 'sys_config', 'goods_category', 'goods',
  'buy_plan', 'member_level', 'tower_level',
];

let total = 0;
for (const t of TABLES) {
  let oldCols, mainCols;
  try {
    oldCols = oldDb.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
    mainCols = main.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
  } catch { continue; }
  if (!oldCols.length || !mainCols.length) continue;

  const shared = oldCols.filter(c => mainCols.includes(c));
  if (!shared.length) continue;

  const rows = oldDb.prepare(`SELECT ${shared.join(',')} FROM ${t}`).all();
  if (!rows.length) continue;

  const mainCount = main.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
  if (mainCount >= rows.length) {
    console.log(`  ${t}: 主库已有 ${mainCount} 条 ≥ 旧库 ${rows.length}，跳过`);
    continue;
  }

  const pk = oldDb.prepare(`PRAGMA table_info(${t})`).all().find(c => c.pk === 1)?.name || 'id';
  const hasPk = shared.includes(pk);

  const ph = shared.map(() => '?').join(',');
  let sql = `INSERT OR REPLACE INTO ${t} (${shared.join(',')}) VALUES (${ph})`;
  if (hasPk) {
    sql = `INSERT INTO ${t} (${shared.join(',')}) VALUES (${ph})` +
      ` ON CONFLICT(${pk}) DO NOTHING`;
  }
  const stmt = main.prepare(sql);
  const tx = main.transaction(() => {
    for (const r of rows) {
      try { stmt.run(...shared.map(c => r[c])); total++; } catch { /* 跳过不兼容行 */ }
    }
  });
  tx();
  console.log(`  ${t}: 合并 ${rows.length} 行`);
}

console.log(`\n共合并 ${total} 行`);
const stats = {};
for (const t of ['member', 'sys_config', 'blind_box', 'blind_box_goods', 'goods', 'probability_version', 'currency']) {
  try { stats[t] = main.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c; } catch { stats[t] = '-'; }
}
console.log('主库统计:', JSON.stringify(stats));
oldDb.close(); main.close();
