// admin-password.js — 初始化口令策略（I01 / LOOP-H）
// 从 init-mx-db.js 抽出为纯函数（可测）：env 解析 + 创建/重置决策
// 规则：ADMIN_PASSWORD ≥12 位；缺省=dev 默认口令（打印警告）；已存在账号默认不动，RESET_ADMIN_PASSWORD=1 才重置
const bcrypt = require('bcryptjs');

const DEV_DEFAULT = 'admin123456';

/** env 解析：返回生效口令（null=用 dev 默认）；短口令直接抛错（不落弱口令） */
function resolveAdminPassword() {
  const pw = process.env.ADMIN_PASSWORD || '';
  if (pw && pw.length < 12) {
    const e = new Error('[init-mx-db] ADMIN_PASSWORD 长度须 ≥12 位（生产口令纪律）');
    e.code = 'ERR_WEAK_ADMIN_PASSWORD';
    throw e;
  }
  return pw || null;
}

/**
 * 初始化/重置决策（init-mx-db main 的 admin 分支调用）
 * @returns {action:'created'|'reset'|'kept', password}
 */
function applyAdminPassword(db, username) {
  const pw = resolveAdminPassword();
  const existing = db.prepare('SELECT id FROM admin WHERE username = ?').get(username);
  if (!existing) {
    const use = pw || DEV_DEFAULT;
    db.prepare('INSERT INTO admin (username, password, nickname, group_id, status) VALUES (?,?,?,?,1)')
      .run(username, bcrypt.hashSync(use, 10), 'Superadministrador MX', 1);
    if (pw) return { action: 'created', password: use, note: '口令=ADMIN_PASSWORD env' };
    return { action: 'created', password: use, note: '⚠ dev 默认口令——生产必须设 ADMIN_PASSWORD' };
  }
  if (process.env.RESET_ADMIN_PASSWORD === '1') {
    if (!pw) { const e = new Error('[init-mx-db] RESET_ADMIN_PASSWORD=1 需同时设置 ADMIN_PASSWORD'); e.code = 'ERR_RESET_NEEDS_PASSWORD'; throw e; }
    db.prepare('UPDATE admin SET password = ? WHERE username = ?').run(bcrypt.hashSync(pw, 10), username);
    return { action: 'reset', password: pw, note: '管理员口令已重置（RESET_ADMIN_PASSWORD=1）' };
  }
  return { action: 'kept', password: null, note: '账号已存在，口令未改动' };
}

module.exports = { resolveAdminPassword, applyAdminPassword, DEV_DEFAULT };
