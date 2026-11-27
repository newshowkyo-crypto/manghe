/**
 * LOOP-L L26：代付状态机列扩展——cashout 加 provider_status / provider_txn / payout_events。
 * cashout.status 保持业务状态机（review/approved/rejected/paid，既有语义不变）；
 * 新增列承载 Provider 侧生命周期（accepted/processing/paid/failed/retryable）：
 *   provider_status TEXT      —— 最近一次已知的 Provider 状态（NULL=未提交代付）
 *   provider_txn   TEXT       —— Provider 交易号（提交代付时写入 spei_ref 同值，回调时补写）
 *   payout_events  TEXT       —— JSON 数组 [{at, from, to, by, note}] 状态迁移审计事件
 * 迁移幂等：PRAGMA 探测列存在性；新库由 init-mx-db 经 runAllMigrations 应用。
 * 运行：node migrations/039_payout_state_machine.js（需显式 MX_DB_PATH，G-90）
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const applied = [];
  const addCol = (table, col, ddl) => {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (!has) { db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`); applied.push(`${table}.${col}`); }
  };
  addCol('cashout', 'provider_status', 'TEXT');
  addCol('cashout', 'provider_txn', 'TEXT');
  addCol('cashout', 'payout_events', 'TEXT');
  return applied;
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[039_payout_state_machine] 未指定 MX_DB_PATH：拒绝运行（G-90——迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(90); // L01 约定：未带库路径 → 90
  }
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[039_payout_state_machine] applied:', applied.join(', ') || '(列已存在)');
}
