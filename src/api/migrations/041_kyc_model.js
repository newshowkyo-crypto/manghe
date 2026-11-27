/**
 * LOOP-L L41：KYC 数据模型补齐——mx_kyc 加审核版本/保留期限/provider reference 列。
 *   kyc_version INTEGER DEFAULT 1   —— 每次重新提交（rejected→pending）递增；审核依据可追溯
 *   retention_until TEXT            —— 保留期限（拒绝单法律最短保留；approved 单按法定长期，NULL=不限）
 *   provider_ref TEXT               —— 外部 KYC Provider reference（未接外部 Provider 时 NULL，预留）
 *   rejection_count INTEGER DEFAULT 0 —— 驳回次数（审核行为审计补充）
 * 迁移幂等（PRAGMA 探测）；submitKyc/reviewKyc 读写新列。
 * 运行：node migrations/041_kyc_model.js（需显式 MX_DB_PATH，G-90）
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const applied = [];
  const addCol = (table, col, ddl) => {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (!has) { db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`); applied.push(`${table}.${col}`); }
  };
  addCol('mx_kyc', 'kyc_version', 'INTEGER NOT NULL DEFAULT 1');
  addCol('mx_kyc', 'retention_until', 'TEXT');
  addCol('mx_kyc', 'provider_ref', 'TEXT');
  addCol('mx_kyc', 'rejection_count', 'INTEGER NOT NULL DEFAULT 0');
  return applied;
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[041_kyc_model] 未指定 MX_DB_PATH：拒绝运行（G-90——迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(90);
  }
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[041_kyc_model] applied:', applied.join(', ') || '(列已存在)');
}
