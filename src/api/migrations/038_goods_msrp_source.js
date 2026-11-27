/**
 * MX 二开迁移 038：goods.msrp_source（LOOP-K N47 / G-14 / 红线 14）
 * 估值来源列（TEXT 可空）：绝对的 http(s) 链接，或 'nominal'（面值即估值，如现金券）。
 * 形式校验在应用层（src/api/lib/msrp-source.js），本迁移只加列；可重复执行。
 * 运行：MX_DB_PATH=<库路径> node migrations/038_goods_msrp_source.js
 */
function runMigration(db) {
  const has = db.prepare('PRAGMA table_info(goods)').all().some((c) => c.name === 'msrp_source');
  if (has) return { ok: true, column: 'goods.msrp_source', existed: true };
  db.pragma('legacy_alter_table = ON');
  db.exec('ALTER TABLE goods ADD COLUMN msrp_source TEXT');
  return { ok: true, column: 'goods.msrp_source', added: true };
}

module.exports = runMigration;

// 直接运行（G-06/G-90）：必须显式指定 MX_DB_PATH，不设默认值；检查放在打开任何数据库之前
if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[038_goods_msrp_source] 未指定 MX_DB_PATH：拒绝运行（本迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(1);
  }
  const { getDB } = require('../lib/db');
  const r = runMigration(getDB());
  console.log('[038] goods.msrp_source:', r.existed ? '已存在，跳过' : '已添加');
  process.exit(0);
}
