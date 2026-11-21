/**
 * MX 二开迁移 013：清仓限定盒（任务卡 K10 / M22-B / 红线 A2 兼容）
 * blind_box 加 run 三列（NULL=普通盒不受影响）；prize_record 加 last_one 标记（goods_level='LASTONE' 方案二选一——采用独立列更明确）
 * 运行：node migrations/013_mx_box_run.js
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const applied = [];
  const addCol = (table, col, ddl) => {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (!has) { db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`); applied.push(`${table}.${col}`); }
  };
  addCol('blind_box', 'run_total', 'INTEGER');
  addCol('blind_box', 'run_left', 'INTEGER');
  addCol('blind_box', 'last_one_goods_id', 'INTEGER');
  addCol('prize_record', 'last_one', 'INTEGER DEFAULT 0');
  return applied;
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[013_mx_box_run] applied:', applied.join(', '));
}
