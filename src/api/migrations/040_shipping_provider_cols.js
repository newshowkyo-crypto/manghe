/**
 * LOOP-L L34：Skydropx 建单持久化列——mx_shipping 加 provider_request_id / label_url / provider_raw。
 *   provider_request_id TEXT  —— Provider 侧请求/单号（Skydropx shipment id；重试与对账依据）
 *   label_url TEXT            —— 面单 PDF 下载地址（运营打印用）
 *   provider_raw TEXT         —— 建单响应原文（JSON，形状核对与排障；不含凭证）
 * 迁移幂等：PRAGMA 探测列存在性。
 * 运行：node migrations/040_shipping_provider_cols.js（需显式 MX_DB_PATH，G-90）
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const applied = [];
  const addCol = (table, col, ddl) => {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (!has) { db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`); applied.push(`${table}.${col}`); }
  };
  addCol('mx_shipping', 'provider_request_id', 'TEXT');
  addCol('mx_shipping', 'label_url', 'TEXT');
  addCol('mx_shipping', 'provider_raw', 'TEXT');
  return applied;
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[040_shipping_provider_cols] 未指定 MX_DB_PATH：拒绝运行（G-90——迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(90);
  }
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[040_shipping_provider_cols] applied:', applied.join(', ') || '(列已存在)');
}
