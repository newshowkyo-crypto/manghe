/**
 * 数据库迁移脚本
 * 用法：node scripts/migrate.js
 */
const { getDB } = require('../lib/db');

const db = getDB();

const migrations = [
  {
    name: 'prize_record 新增概率绑定列',
    sql: `
      ALTER TABLE prize_record ADD COLUMN odds_id INTEGER;
      ALTER TABLE prize_record ADD COLUMN odds_group_id INTEGER;
      ALTER TABLE prize_record ADD COLUMN snapshot_hash TEXT;
      ALTER TABLE prize_record ADD COLUMN rate_at_draw REAL;
    `,
    check: () => {
      const cols = db.prepare("PRAGMA table_info(prize_record)").all();
      return cols.some(c => c.name === 'odds_id');
    }
  },
  {
    name: 'blind_box_order 确保有 version_id',
    sql: `
      ALTER TABLE blind_box_order ADD COLUMN version_id INTEGER;
    `,
    check: () => {
      const cols = db.prepare("PRAGMA table_info(blind_box_order)").all();
      return cols.some(c => c.name === 'version_id');
    }
  }
];

let applied = 0;
let skipped = 0;

for (const m of migrations) {
  if (m.check()) {
    console.log(`⏭️  跳过（已存在）: ${m.name}`);
    skipped++;
    continue;
  }
  try {
    // SQLite ALTER TABLE 不支持多语句一次执行，逐条来
    const stmts = m.sql.split(';').filter(s => s.trim());
    for (const s of stmts) {
      db.exec(s);
    }
    console.log(`✅ 已应用: ${m.name}`);
    applied++;
  } catch (e) {
    console.error(`❌ 失败: ${m.name} — ${e.message}`);
  }
}

console.log(`\n迁移完成: ${applied} 应用, ${skipped} 跳过`);
