/**
 * MX 二开迁移 034：统一钱包流水（LOOP-K N05 / G-77）
 * 两池的每一次入账与扣账都记一行；恒等式：池余额 = 该池全部流水的有符号之和（G-25/G-60：没有期初余额）。
 * 运行：MX_DB_PATH=<库路径> node migrations/034_wallet_ledger.js
 */
function runMigration(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mx_wallet_ledger (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id           INTEGER NOT NULL,
      pool                TEXT NOT NULL,             -- balance | prize_cash
      direction           TEXT NOT NULL,             -- credit | debit
      amount_cents        INTEGER NOT NULL,          -- 正整数（本币最小单位）
      source              TEXT NOT NULL,             -- 与来源清单同名
      biz_ref             TEXT NOT NULL DEFAULT '',
      request_key         TEXT,                      -- 可空；唯一（幂等键）
      balance_after_cents INTEGER NOT NULL,          -- 记账后的池余额
      meta_json           TEXT,                      -- 可空（JSON）
      created_at          TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (member_id) REFERENCES member(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_ledger_request_key ON mx_wallet_ledger(request_key) WHERE request_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_wallet_ledger_member ON mx_wallet_ledger(member_id, id);
    CREATE INDEX IF NOT EXISTS idx_wallet_ledger_source ON mx_wallet_ledger(source, created_at);
  `);
  return { ok: true, table: 'mx_wallet_ledger' };
}

module.exports = runMigration;

// 直接运行（G-06/G-90）：必须显式指定 MX_DB_PATH，不设默认值；检查放在打开任何数据库之前
if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[034_wallet_ledger] 未指定 MX_DB_PATH：拒绝运行（本迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(1);
  }
  const { getDB } = require('../lib/db');
  const r = runMigration(getDB());
  console.log('[034_wallet_ledger] applied:', JSON.stringify(r));
}
