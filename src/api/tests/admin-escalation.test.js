/**
 * LOOP-L L48：后台权限自我扩权封堵（G-83）。
 *   三条扩权通路全堵：①自改权限（group_id/status）；②绕过角色层级（auth_group 规则/角色指派）；③删除最后一个启用超管。
 *   批量面封死：admin/auth_group 的 batchDelete/batchUpdate/batchStatus/import 一律 403。
 *   层级 rank 从 auth_group.rules 实时推导（不信任 JWT role——令牌可陈旧）。
 *   收口决策：保留紧急 break-glass（scripts/admin-break-glass.js，双人审计 operator≠approver，两条审计行）。
 * 按 index.js 顺序挂载真实 admin → admin-mx → admin-crud，走真实 adminAuth。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const express = require('express');

const DB_PATH = path.resolve(__dirname, 'fixtures', 'admin-escalation.db');
process.env.MX_DB_PATH = DB_PATH;
process.env.JWT_SECRET = 'retired-routes-test-secret';
try { fs.unlinkSync(DB_PATH); } catch { /* 首次 */ }

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
db.exec(fs.readFileSync(path.resolve(__dirname, '../migrations/001_funds_idempotency.sql'), 'utf8'));

// 角色组：rank2（admin）= admin.*；rank3（superadmin）= '*'；rank1（editor 只读）
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (1, 'ops', '[\"admin.*\",\"auth_group.*\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (2, 'super', '[\"*\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (3, 'ro', '[\"member.list\"]', 1)").run();
// 管理员：jefe(1,rank2) / root(2,rank3,唯一启用超管) / aux(3,rank2) / backup(4,rank3,停用)
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (1, 'jefe', 'x', 1, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (2, 'root', 'x', 2, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (3, 'aux', 'x', 1, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (4, 'backup', 'x', 2, 0)").run();

const jwt = require('jsonwebtoken');
const { fingerprint } = require('../lib/session-state');
const rankRules = { 1: 'admin', 2: 'superadmin' };
const signAdmin = (id) => {
  const a = db.prepare('SELECT * FROM admin WHERE id = ?').get(id);
  return jwt.sign({ id: a.id, username: a.username, role: rankRules[a.group_id] || 'viewer', group_id: a.group_id, auth_state: fingerprint('admin', a, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
};
const JEFE = signAdmin(1);
const ROOT = signAdmin(2);

const app = express();
app.use(express.json());
app.use('/admin', require('../routes/admin')); // 真实顺序：admin(207) 先于 mx(208)/crud(214)
app.use('/admin', require('../routes/admin-mx'));
app.use('/admin', require('../routes/admin-crud'));
app.use((req, res) => res.status(404).json({ code: 404, msg: 'Not Found' }));

let server = null;
let base = '';
const call = (token, method, p, body) => fetch(base + p, {
  method,
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: body === undefined ? undefined : JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

const adminCol = (id, col) => db.prepare(`SELECT ${col} AS v FROM admin WHERE id = ?`).get(id).v;
const groupRules = (id) => db.prepare('SELECT rules AS v FROM auth_group WHERE id = ?').get(id).v;
const enabledSupers = () => db.prepare("SELECT a.id FROM admin a JOIN auth_group g ON g.id = a.group_id WHERE a.status = 1").all()
  .filter((r) => { const g = db.prepare('SELECT rules FROM auth_group WHERE id = (SELECT group_id FROM admin WHERE id = ?)').get(r.id); let rules = []; try { rules = JSON.parse(g.rules || '[]'); } catch { /* ignore */ } return rules.includes('*'); })
  .map((r) => r.id);

test.before(async () => { server = app.listen(0); base = 'http://127.0.0.1:' + server.address().port; });

// ---------- (a) 自改权限封堵 ----------
test('L48 (a1) 非超管自改 group_id → 403 ERR_ADMIN_SELF_LOCKED，库值不变', async () => {
  const r = await call(JEFE, 'POST', '/admin/admin/update', { id: 1, group_id: 2 });
  assert.strictEqual(r.body.code, 403, JSON.stringify(r.body));
  assert.ok(String(r.body.msg).includes('ERR_ADMIN_SELF_LOCKED'));
  assert.strictEqual(adminCol(1, 'group_id'), 1, 'group_id 未被改动');
});

test('L48 (a2) 唯一启用超管自停用 → 409 ERR_LAST_ADMIN（自停也不得留下零超管）', async () => {
  assert.deepStrictEqual(enabledSupers(), [2]);
  const r = await call(ROOT, 'POST', '/admin/admin/update', { id: 2, status: 0 });
  assert.strictEqual(r.body.code, 409, JSON.stringify(r.body));
  assert.ok(String(r.body.msg).includes('ERR_LAST_ADMIN'));
  assert.strictEqual(adminCol(2, 'status'), 1, 'root 仍启用');
});

test('L48 (a3) 自改被拒写入 escalation_blocked 审计（actor/target/details）', async () => {
  const row = db.prepare("SELECT * FROM admin_audit_log WHERE action = 'escalation_blocked' ORDER BY id DESC LIMIT 1").get();
  assert.ok(row, '存在 escalation_blocked 审计行');
  assert.ok(String(row.details).includes('"self"') || String(row.details).includes('admin:1'), 'details 含目标：' + row.details);
});

// ---------- (b) 角色层级封堵 ----------
test('L48 (b1) 非超管改 auth_group 规则（通用 CRUD）→ 403 ERR_ROLE_HIERARCHY', async () => {
  const r = await call(JEFE, 'POST', '/admin/auth_group/update', { id: 1, rules: '["*"]' });
  assert.strictEqual(r.body.code, 403, JSON.stringify(r.body));
  assert.ok(String(r.body.msg).includes('ERR_ROLE_HIERARCHY'));
  assert.notStrictEqual(groupRules(1), '["*"]', 'rules 未被改成 *');
});

test('L48 (b2) 非超管改角色权限（/admin/auth/permissions）→ 403 ERR_ROLE_HIERARCHY', async () => {
  const r = await call(JEFE, 'POST', '/admin/auth/permissions', { role_id: 1, permissions: ['*'] });
  assert.strictEqual(r.body.code, 403, JSON.stringify(r.body));
  assert.notStrictEqual(groupRules(1), '["*"]', 'rules 未被改成 *');
});

test('L48 (b3) 非超管给他人指派更高组 → 403 ERR_ROLE_HIERARCHY', async () => {
  const r = await call(JEFE, 'POST', '/admin/admin/update', { id: 3, group_id: 2 });
  assert.strictEqual(r.body.code, 403, JSON.stringify(r.body));
  assert.strictEqual(adminCol(3, 'group_id'), 1, 'aux 组未变');
});

test('L48 (b4) 非超管创建超管账号 → 403 ERR_ROLE_HIERARCHY', async () => {
  // 口令列是 NEVER_WRITABLE（N03 走专用改密流）——不带 password 即达守卫
  const r = await call(JEFE, 'POST', '/admin/admin/create', { username: 'nuevo', group_id: 2, status: 1 });
  assert.strictEqual(r.body.code, 403, JSON.stringify(r.body));
  assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM admin WHERE username = 'nuevo'").get().c, 0);
});

test('L48 (b5) 超管例外：可管理他人（改组/改角色）——角色管理本身合法', async () => {
  const r = await call(ROOT, 'POST', '/admin/admin/update', { id: 3, group_id: 3 });
  assert.strictEqual(r.body.code, 200, JSON.stringify(r.body));
  assert.strictEqual(adminCol(3, 'group_id'), 3);
  const p = await call(ROOT, 'POST', '/admin/auth/permissions', { role_id: 3, permissions: ['member.list', 'member.detail'] });
  assert.strictEqual(p.body.code, 200, JSON.stringify(p.body));
  // 还原 aux 组，后续用例依赖 rank2
  await call(ROOT, 'POST', '/admin/admin/update', { id: 3, group_id: 1 });
  assert.strictEqual(adminCol(3, 'group_id'), 1);
});

// ---------- (c) 越权目标与批量面 ----------
test('L48 (c1) 低权删除高权 → 403 ERR_ADMIN_TARGET_TOO_HIGH', async () => {
  // b5 改过 aux 的组（session_version+1）——按最新库态重签令牌（auth_state 指纹校验）
  const r = await call(signAdmin(3), 'POST', '/admin/admin/delete', { id: 2 });
  assert.strictEqual(r.body.code, 403, JSON.stringify(r.body));
  assert.ok(String(r.body.msg).includes('ERR_ADMIN_TARGET_TOO_HIGH'));
  assert.ok(adminCol(2, 'status') !== undefined, 'root 仍存在');
});

test('L48 (c2) admin 表批量删除/批量状态/导入 → 403 ERR_ADMIN_BULK_FORBIDDEN', async () => {
  const d = await call(ROOT, 'POST', '/admin/admin/batchDelete', { ids: [1, 3] });
  assert.strictEqual(d.body.code, 403, JSON.stringify(d.body));
  assert.ok(String(d.body.msg).includes('ERR_ADMIN_BULK_FORBIDDEN'));
  const s = await call(ROOT, 'POST', '/admin/admin/batchStatus', { ids: [1, 3], status: 0 });
  assert.strictEqual(s.body.code, 403, JSON.stringify(s.body));
  const i = await call(ROOT, 'POST', '/admin/admin/import', { rows: [{ username: 'mas', password: 'x', group_id: 2 }] });
  assert.strictEqual(i.body.code, 403, JSON.stringify(i.body));
  assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM admin WHERE username = 'mas'").get().c, 0);
  assert.strictEqual(adminCol(1, 'status'), 1, '批量未生效');
});

test('L48 (c3) auth_group 表批量/导入同样封死', async () => {
  const d = await call(ROOT, 'POST', '/admin/auth_group/batchDelete', { ids: [3] });
  assert.strictEqual(d.body.code, 403, JSON.stringify(d.body));
  const i = await call(ROOT, 'POST', '/admin/auth_group/import', { rows: [{ name: 'rogue', rules: '["*"]' }] });
  assert.strictEqual(i.body.code, 403, JSON.stringify(i.body));
  assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM auth_group WHERE name = 'rogue'").get().c, 0);
});

// ---------- (d) 并发（mock：同时多路管理员操作，逐请求按库实况裁决） ----------
test('L48 (d1) 并发两路扩权尝试 → 均 403，库态零漂移', async () => {
  const [a, b] = await Promise.all([
    call(JEFE, 'POST', '/admin/auth_group/update', { id: 1, rules: '["*"]' }),
    call(JEFE, 'POST', '/admin/admin/update', { id: 1, group_id: 2 }),
  ]);
  assert.strictEqual(a.body.code, 403, JSON.stringify(a.body));
  assert.strictEqual(b.body.code, 403, JSON.stringify(b.body));
  assert.notStrictEqual(groupRules(1), '["*"]');
  assert.strictEqual(adminCol(1, 'group_id'), 1);
});

// ---------- (e) 审计日志不可经通用 CRUD 删除（收口决策） ----------
test('L48 (e1) admin_audit_log 不可删除（EXCLUDED_TABLES）', async () => {
  const row = db.prepare('SELECT id FROM admin_audit_log ORDER BY id DESC LIMIT 1').get();
  const r = await call(ROOT, 'POST', '/admin/admin_audit_log/delete', { id: row.id });
  assert.notStrictEqual(r.body.code, 200, JSON.stringify(r.body));
  assert.ok(db.prepare('SELECT id FROM admin_audit_log WHERE id = ?').get(row.id), '审计行仍在');
});

// ---------- (f) 最后管理员恢复通路：break-glass（双人审计） ----------
test('L48 (f1) break-glass 解锁 backup：双人审计两行，operator≠approver', () => {
  const out = execFileSync(process.execPath, ['scripts/admin-break-glass.js', '--admin-id', '4', '--action', 'unlock',
    '--operator', 'OP-A', '--approver', 'OP-B', '--note', 'Recuperacion de acceso superadmin'], {
    env: { ...process.env, MX_DB_PATH: DB_PATH }, cwd: path.join(__dirname, '..'), encoding: 'utf8',
  });
  assert.ok(out.includes('break-glass'), out);
  assert.strictEqual(adminCol(4, 'status'), 1, 'backup 已解锁');
  const rows = db.prepare("SELECT admin_username, details FROM admin_audit_log WHERE action = 'break_glass' ORDER BY id").all();
  assert.strictEqual(rows.length, 2, '恰两条审计：' + JSON.stringify(rows));
  const actors = rows.map((r) => r.admin_username).sort();
  assert.deepStrictEqual(actors, ['OP-A', 'OP-B'], '双人署名');
});

test('L48 (f2) break-glass 同人双签 → 拒绝（exit 2），零改动', () => {
  let code = 0;
  try {
    execFileSync(process.execPath, ['scripts/admin-break-glass.js', '--admin-id', '1', '--action', 'unlock',
      '--operator', 'SAME', '--approver', 'SAME', '--note', 'x'], { env: { ...process.env, MX_DB_PATH: DB_PATH }, cwd: path.join(__dirname, '..'), stdio: 'pipe' });
  } catch (e) { code = e.status; }
  assert.strictEqual(code, 2, '应 exit 2');
  assert.strictEqual(adminCol(1, 'status'), 1, '零改动（本来 enabled）');
  const c = db.prepare("SELECT COUNT(*) c FROM admin_audit_log WHERE action = 'break_glass'").get().c;
  assert.strictEqual(c, 2, '未新增审计行');
});

test('L48 (f3) break-glass 无 MX_DB_PATH → 90（G-90）', () => {
  let code = 0;
  try {
    const env = { ...process.env };
    delete env.MX_DB_PATH;
    execFileSync(process.execPath, ['scripts/admin-break-glass.js', '--admin-id', '4', '--action', 'unlock',
      '--operator', 'A', '--approver', 'B', '--note', 'x'], { env, cwd: path.join(__dirname, '..'), stdio: 'pipe' });
  } catch (e) { code = e.status; }
  assert.strictEqual(code, 90, '应 exit 90');
});

// ---------- (g) 通路收尾：恢复路径仍可用（库态为后续里程碑保持一致） ----------
test('L48 (g1) 正常管理流不受影响：root 停用 backup 后再启用（有其他启用超管时的合法自保）', async () => {
  // backup(4) 已由 break-glass 启用：root 可停用（root 自身仍启用，不触 LAST_ADMIN）
  const d = await call(ROOT, 'POST', '/admin/admin/update', { id: 4, status: 0 });
  assert.strictEqual(d.body.code, 200, JSON.stringify(d.body));
  assert.strictEqual(adminCol(4, 'status'), 0);
  // 再启用恢复
  const e = await call(ROOT, 'POST', '/admin/admin/update', { id: 4, status: 1 });
  assert.strictEqual(e.body.code, 200, JSON.stringify(e.body));
});

test.after(() => { try { server && server.close(); server && server.closeIdleConnections && server.closeIdleConnections(); } catch { /* 清理 */ } });
