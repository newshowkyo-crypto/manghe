/**
 * MX 二开迁移 007：mx_kyc（任务卡 J17 / M10 最小版 / 约束 B8）
 * cashout ≥ MX$2,000 触发 KYC；无既有存储表，故建轻表。
 * 运行：node migrations/007_mx_kyc.js
 */
module.exports = function runMigration(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS mx_kyc (
    member_id     INTEGER PRIMARY KEY,
    status        TEXT DEFAULT 'none',  -- none|pending|approved|rejected
    id_image_url  TEXT,                 -- 身份证影像（LFPIORPI >325 UMA 必传）
    full_name     TEXT,
    reviewed_by   INTEGER,
    reviewed_at   TEXT,
    created_at    TEXT DEFAULT (datetime('now')),
    updated_at    TEXT DEFAULT (datetime('now'))
  )`);
  return ['mx_kyc'];
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[007_mx_kyc] applied:', applied.join(', '));
}
