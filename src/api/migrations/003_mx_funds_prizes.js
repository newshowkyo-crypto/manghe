/**
 * MX 二开迁移 003：资金双池 + 货盘扩展 + 支付/出金/发码表
 *
 * 任务卡：docs/tasks/J02.md（M2/M5/M13）
 * 表名映射（docs 名 → schema.sql 实际名）：
 *   users        → member
 *   user_goods   → prize_record（status: 0在仓库=持有可操作）
 *   奖品表       → goods
 * 幂等：PRAGMA table_info 探测列存在性；CREATE TABLE/INDEX 用 IF NOT EXISTS。
 * 金额一律 MXN 整数分（BIGINT）；rate 用 bps。
 *
 * ⚠️ 经验教训（勿回退）：ALTER TABLE ADD COLUMN 的 DDL 里禁止 `--` 行内注释——
 * SQLite 改表是文本拼接（不加换行），注释会吞掉拼接的右括号导致
 * "error in table xxx after add column: near FOREIGN"。列注释一律写在本文件 JS 注释里。
 *
 * 列语义注释：
 *   member.prize_cash        可提现池（回购），MXN 整数分，NOT NULL DEFAULT 0
 *   goods.deliverable_countries  JSON 数组，"*"=全球，默认 '["MX"]'
 *   goods.fulfill_type       digital|dropship|stock，默认 dropship
 *   goods.cashout_rate       回收率 bps（9200=92%），默认 8500
 *   goods.msrp_mx            市价锚 MXN 分，默认 0
 *   goods.stock_qty          -1=不限（数字品），默认 0
 *   goods.age_affinity       18-24|25-34|35-44|45+|all，默认 all
 *   goods.special            special=cash_direct 现金直出券（回收率 100%）
 *   prize_record.value_basis 获得时价值 MXN 分（防回购操纵），默认 0
 *
 * 运行：node migrations/003_mx_funds_prizes.js（需先 export MX_DB_PATH 或由 init-mx-db.js 调用）
 */
module.exports = function runMigration(db) {
  // schema.sql 的 member/goods 表定义内联追加了历史列（列写在 FOREIGN KEY 之后），
  // 现代版 SQLite ALTER 重解析会报错；legacy 模式跳过重解析，ADD COLUMN 才能成功。
  db.pragma('legacy_alter_table = ON');
  const applied = [];

  const hasColumn = (table, col) =>
    db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);

  const addCol = (table, col, ddl) => {
    if (!hasColumn(table, col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
      applied.push(`${table}.${col}`);
    }
  };

  // ---- M2 双余额 ----
  addCol('member', 'prize_cash', 'BIGINT NOT NULL DEFAULT 0');

  // ---- M5/M13 货盘扩展 ----
  addCol('goods', 'deliverable_countries', `TEXT DEFAULT '["MX"]'`);
  addCol('goods', 'fulfill_type', "TEXT DEFAULT 'dropship'");
  addCol('goods', 'cashout_rate', 'INTEGER DEFAULT 8500');
  addCol('goods', 'msrp_mx', 'BIGINT DEFAULT 0');
  addCol('goods', 'stock_qty', 'INTEGER DEFAULT 0');
  addCol('goods', 'age_affinity', "TEXT DEFAULT 'all'");
  addCol('goods', 'special', 'TEXT');

  // ---- M3 回购 value_basis ----
  addCol('prize_record', 'value_basis', 'BIGINT DEFAULT 0');

  // ---- M1 支付充值单（provider_txn_id 唯一 = 回调幂等红线 A4）----
  db.exec(`CREATE TABLE IF NOT EXISTS mxpay_order (
    pay_id          TEXT PRIMARY KEY,
    member_id       INTEGER NOT NULL,
    channel         TEXT NOT NULL,
    amount          BIGINT NOT NULL,
    bonus           BIGINT DEFAULT 0,
    status          TEXT DEFAULT 'pending',
    provider_txn_id TEXT UNIQUE,
    voucher_json    TEXT,
    country_code    TEXT DEFAULT 'MX',
    created_at      TEXT DEFAULT (datetime('now')),
    expires_at      TEXT,
    paid_at         TEXT
  )`);
  addCol('mxpay_order', 'response', 'TEXT');  // 回调入账/失败审计备注（J14）
  db.exec(`CREATE INDEX IF NOT EXISTS idx_mxpay_member ON mxpay_order(member_id, status)`);

  // ---- M2 出金单（红线 A1：唯一现金出口，只从 prize_cash 扣）----
  db.exec(`CREATE TABLE IF NOT EXISTS cashout (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    cashout_id           TEXT UNIQUE NOT NULL,
    member_id            INTEGER NOT NULL,
    amount               BIGINT NOT NULL,
    fee                  BIGINT DEFAULT 0,
    clabe                TEXT NOT NULL,
    clabe_name           TEXT NOT NULL,
    status               TEXT DEFAULT 'review',
    kyc_ok               INTEGER DEFAULT 0,
    uif_report_required  INTEGER DEFAULT 0,
    uma_snapshot         REAL,
    audit_admin_id       INTEGER,
    audit_note           TEXT,
    spei_ref             TEXT,
    created_at           TEXT DEFAULT (datetime('now')),
    updated_at           TEXT DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cashout_member ON cashout(member_id, status)`);

  // ---- M6 数字品发码池（红线 A7：code+vendor 唯一防重发）----
  db.exec(`CREATE TABLE IF NOT EXISTS digital_code (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    goods_id   INTEGER NOT NULL,
    vendor     TEXT NOT NULL,
    code       TEXT NOT NULL,
    status     TEXT DEFAULT 'available',
    issued_to  INTEGER,
    issued_at  TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(code, vendor)
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_digital_pool ON digital_code(goods_id, status)`);

  return applied;
};

// 直接运行支持：node migrations/003_mx_funds_prizes.js
if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[003_mx_funds_prizes] applied:', applied.length ? applied.join(', ') : '(already up to date)');
}
