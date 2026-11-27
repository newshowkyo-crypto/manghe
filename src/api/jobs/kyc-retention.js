/**
 * LOOP-L L43：KYC 留存到期扫描与删除。
 *
 * 口径（L41 保留期限 + LFPIORPI 最短保留）：
 *   - 仅 rejected 单（retention_until 非空且已到期）可删除——影像文件 + 影像引用；
 *   - pending/approved 单永不删除（approved 法定长期 retention_until=NULL）；
 *   - 删除动作写审计（admin_audit_log，actor=system/retention-job）——审计完整性：删除行为本身可追溯；
 *   - 输出仅含 hash/引用/时间，不含影像内容；
 *   - 幂等：重复 job 对已删行跳过；文件已缺失 → 仍清 DB 引用（容错）。
 *
 * 用法：node jobs/kyc-retention.js（需显式 MX_DB_PATH，G-90）；或 runRetentionScan(db, { now }) 可测。
 */
module.exports = function runRetentionScan(db, { now = new Date(), actor = 'system/retention-job' } = {}) {
  const auditLib = require('../lib/audit-schema');
  const nowStr = now.toISOString().slice(0, 19).replace('T', ' ');
  const due = db.prepare("SELECT member_id, id_image_url, retention_until FROM mx_kyc WHERE status = 'rejected' AND retention_until IS NOT NULL AND id_image_url IS NOT NULL AND retention_until <= ?").all(nowStr);
  const deleted = [];
  const skipped = [];
  for (const row of due) {
    const dir = process.env.KYC_PRIVATE_DIR || require('path').join(__dirname, '../../private-kyc');
    const file = row.id_image_url ? require('path').join(dir, row.id_image_url) : null;
    let fileRemoved = false;
    if (file && require('fs').existsSync(file)) {
      try { require('fs').unlinkSync(file); fileRemoved = true; } catch (e) { skipped.push({ member_id: row.member_id, reason: 'unlink failed: ' + e.code }); continue; }
    } else if (file) {
      fileRemoved = false; // 文件已缺失——仍清 DB 引用（容错）
    }
    db.prepare("UPDATE mx_kyc SET id_image_url = NULL, updated_at = datetime('now') WHERE member_id = ?").run(row.member_id);
    // 审计：actor/system + action/删除对象（仅引用与时间，不含影像）
    try {
      db.prepare("INSERT INTO admin_audit_log (admin_username, action, resource, resource_id, details) VALUES ('system/retention-job', 'kyc_retention_delete', 'mx_kyc', ?, ?)").run(String(row.member_id), JSON.stringify({ ref: row.id_image_url ? row.id_image_url.slice(0, 8) + '…' : null, retention_until: row.retention_until }));
    } catch (e) { console.error('[kyc-retention] audit:', e.message); }
    deleted.push({ member_id: row.member_id, ref: row.id_image_url ? row.id_image_url.slice(0, 8) + '…' : null, file_removed: fileRemoved, retention_until: row.retention_until });
  }
  return { scanned: due.length, deleted: deleted.length, deletedRows: deleted, skipped };
};

// 直接运行（G-90）
if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[kyc-retention] 未指定 MX_DB_PATH：拒绝运行（G-90——job 不设默认库路径，防止误碰受保护的库）');
    process.exit(90);
  }
  const { getDB } = require('../lib/db');
  const r = module.exports(getDB());
  console.log(`[kyc-retention] scanned=${r.scanned} deleted=${r.deleted} skipped=${r.skipped.length}`);
  for (const d of r.deletedRows) console.log('  deleted member=' + d.member_id + ' ref=' + (d.ref || '—') + ' file=' + (d.file_removed ? 'removed' : 'missing'));
  process.exit(0);
}
