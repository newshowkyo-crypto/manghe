/**
 * LOOP-L L45：法律协议数据模型补齐。
 *   agreement 加列：version INTEGER（每次后台编辑递增）、effective_at TEXT（法务确认后的生效期）、
 *                  legal_status TEXT（draft|pending_legal|approved——pending_legal 期间 H5 不下发 content）、
 *                  language TEXT（es-MX 缺省；G-04 语言口径）
 *   新表 agreement_acceptance：用户接受记录（member_id, agreement_type, version, accepted_at）
 *     —— UNIQUE(member_id, agreement_type, version) 幂等；查询「当前协议」只回 legal_status='approved' 的行。
 * 迁移幂等（PRAGMA 探测）；旧行与种子行 legal_status 默认 approved（LOOP-K N29 已交付 H5 展示——状态翻转由后台显式改 draft/pending_legal）。
 * 运行：node migrations/042_legal_agreement_model.js（需显式 MX_DB_PATH，G-90）
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const applied = [];
  const addCol = (table, col, ddl) => {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (!has) { db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`); applied.push(`${table}.${col}`); }
  };
  addCol('agreement', 'version', "INTEGER NOT NULL DEFAULT 1");
  addCol('agreement', 'effective_at', 'TEXT');
  addCol('agreement', 'legal_status', "TEXT NOT NULL DEFAULT 'approved'");
  addCol('agreement', 'language', "TEXT NOT NULL DEFAULT 'es-MX'");
  db.exec(`CREATE TABLE IF NOT EXISTS agreement_acceptance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    agreement_type TEXT NOT NULL,
    version INTEGER NOT NULL,
    accepted_at TEXT DEFAULT (datetime('now')),
    UNIQUE(member_id, agreement_type, version)
  )`);
  return applied;
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[042_legal_agreement_model] 未指定 MX_DB_PATH：拒绝运行（G-90——迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(90);
  }
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[042_legal_agreement_model] applied:', applied.join(', ') || '(列已存在)');
}
