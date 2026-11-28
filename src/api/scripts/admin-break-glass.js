#!/usr/bin/env node
/**
 * LOOP-L L48（G-83）：紧急 break-glass——超管访问恢复的唯一库外直改通路。
 *   场景：最后一个启用超管被锁/停用/误改组，后台 API 层面（自我扩权封堵）已无人能恢复。
 *   双人审计：--operator 与 --approver 必须为不同两人，写两条 admin_audit_log（action=break_glass）。
 *   动作：unlock（status=1）| restore_super（归入 '*' 组并启用）。
 * 用法：node scripts/admin-break-glass.js --admin-id 4 --action unlock --operator OP-A --approver OP-B --note "motivo"
 *   无 MX_DB_PATH → exit 90（G-90）；同人双签/缺参/no-op → exit 2；目标不存在 → exit 2。
 */
const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  const k = String(process.argv[i] || '').replace(/^--/, '');
  args[k] = process.argv[i + 1];
}
const fail = (msg, code) => { console.error('[break-glass] ' + msg); process.exit(code); };

if (!process.env.MX_DB_PATH) fail('MX_DB_PATH es obligatorio (G-90: sin ruta de BD por defecto)', 90);
const operator = String(args.operator || '').trim();
const approver = String(args.approver || '').trim();
const note = String(args.note || '').trim();
if (!operator || !approver) fail('--operator y --approver son obligatorios (doble auditoria)', 2);
if (operator.toLowerCase() === approver.toLowerCase()) fail('operator y approver deben ser personas distintas (doble auditoria)', 2);
if (!note) fail('--note es obligatorio', 2);
const adminId = Number(args['admin-id']);
if (!Number.isInteger(adminId) || adminId <= 0) fail('--admin-id invalido', 2);
const action = String(args.action || '');
if (!['unlock', 'restore_super'].includes(action)) fail('--action debe ser unlock | restore_super', 2);

const { getDB } = require('../lib/db');
const db = getDB();
const target = db.prepare('SELECT * FROM admin WHERE id = ?').get(adminId);
if (!target) fail('admin no existe: ' + adminId, 2);

// 组的 rank 判定（与 middleware/admin-auth.groupRank 同形状——脚本独立实现避免载入整个中间件）
const rankOf = (groupId) => {
  const g = db.prepare('SELECT rules FROM auth_group WHERE id = ?').get(groupId);
  let rules = [];
  try { rules = JSON.parse((g && g.rules) || '[]'); } catch { /* rank 0 */ }
  return Array.isArray(rules) && rules.includes('*') ? 3 : 0;
};

let noOp = false;
if (action === 'unlock' && target.status === 1) noOp = true;
if (action === 'restore_super' && target.status === 1 && rankOf(target.group_id) === 3) noOp = true;
if (noOp) fail('no-op: el admin ya esta en el estado solicitado (nada que hacer, sin auditoria)', 2);

let effect = '';
if (action === 'unlock') {
  db.prepare("UPDATE admin SET status = 1, session_version = session_version + 1 WHERE id = ?").run(adminId);
  effect = 'status=1';
} else {
  const superGroup = db.prepare('SELECT id, rules FROM auth_group WHERE status = 1').all()
    .find((g) => { try { return JSON.parse(g.rules || '[]').includes('*'); } catch { return false; } });
  if (!superGroup) fail('no existe un grupo superadmin (*) al que restaurar', 2);
  db.prepare("UPDATE admin SET status = 1, group_id = ?, session_version = session_version + 1 WHERE id = ?").run(superGroup.id, adminId);
  effect = 'group_id=' + superGroup.id + ',status=1';
}

// 双人审计：两条独立署名行（operator 发起 / approver 确认）
const ins = db.prepare(`INSERT INTO admin_audit_log (admin_id, admin_username, action, resource, resource_id, details, ip, user_agent)
  VALUES (?, ?, 'break_glass', 'admin', ?, ?, 'cli', 'admin-break-glass')`);
ins.run(target.id, operator, String(adminId), JSON.stringify({ action, note, approver, effect, role: 'operator' }));
ins.run(target.id, approver, String(adminId), JSON.stringify({ action, note, operator, effect, role: 'approver' }));

console.log(`[break-glass] ok admin:${adminId} ${action} (${effect}) doble auditoria: ${operator} / ${approver}`);
