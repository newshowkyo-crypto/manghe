/**
 * MX 二开迁移 006：member 加 balance_mx（MX 站点不可提池，BIGINT 分）
 * 任务卡 J15 / M2。背景：V6MAX member.balance REAL 存元（legacy 冻结不动），
 * MX 全链金额为分——为杜绝双单位同列混写，MX 不可提池独立成列 balance_mx，
 * 可提池 prize_cash（003 已加）。wallet.js（lib/wallet.js）为这两列唯一写入口。
 * 运行：node migrations/006_mx_balance_mx.js
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const has = db.prepare('PRAGMA table_info(member)').all().some((c) => c.name === 'balance_mx');
  if (!has) {
    db.exec('ALTER TABLE member ADD COLUMN balance_mx BIGINT NOT NULL DEFAULT 0');
    return ['member.balance_mx'];
  }
  return [];
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[006_mx_balance_mx] applied:', applied.length ? applied.join(', ') : '(already up to date)');
}
