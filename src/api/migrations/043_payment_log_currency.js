/**
 * LOOP-L L59：payment_log 币种列补齐（G-90e）。
 * pay.js recharge_balance 写 payment_log.currency——但迁移链从未建列（旧库手工列，新库 SqliteError 500）。
 * PRAGMA 幂等加列：currency TEXT DEFAULT 'MXN'（M1/M2 会员币种口径——MXN/COP/CLP/PEN，L59 守卫在路由层）。
 * 运行：node migrations/043_payment_log_currency.js（需显式 MX_DB_PATH，G-90）
 */
module.exports = function runMigration(db) {
  const cols = db.prepare('PRAGMA table_info(payment_log)').all().map((c) => c.name);
  const added = [];
  if (!cols.includes('currency')) {
    db.exec("ALTER TABLE payment_log ADD COLUMN currency TEXT DEFAULT 'MXN'");
    added.push('payment_log.currency');
  }
  return added;
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[043_payment_log_currency] 未指定 MX_DB_PATH：拒绝运行（G-90——迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(90);
  }
  const { getDB } = require('../lib/db');
  const added = module.exports(getDB());
  console.log('[043_payment_log_currency] applied:', added.join(', ') || '(列已存在)');
}
