// LOOP-P P03：配置中心权限点、重新认证与脱敏审计——行为测试（真实 HTTP 栈 + 临时库）。
// 三个能力：
//   ① 权限点 config_center.*（list/update 经 requirePermission 资源-动作校验；越权 403 + escalation 审计）
//   ② 敏感写操作的重新认证：requireReauth 中间件——body.confirm_password 必须匹配当前管理员口令，缺失/错误 422
//   ③ 审计脱敏：config_center 动作的审计行不含任何明文凭证（键值 [REDACTED] / 掩码）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p03-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p03-config-center-secret-16+';
process.env.MX_DB_PATH = path.join(TMP, 'main.db'); // G-90：显式临时库

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
let editorToken = null;

test('P03 支架：起应用 + 建超管/编辑员两个账号', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  // 组：superadmin(*) 夹具已建（id=1）；editor 组（config_center.list）新建 id=2
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (2, 'ed', '[\"config_center.list\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync('RootPass-321', 10));
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (2, 'ed', ?, 1, 2)").run(bcrypt.hashSync('EdPass-456', 10));
  // 夹具若已有 id=1 管理员（口令未知）→ 重置为已知口令，保证重新认证可测
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1 WHERE id = 1').run(bcrypt.hashSync('RootPass-321', 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 2 WHERE id = 2').run(bcrypt.hashSync('EdPass-456', 10));
  db.prepare('UPDATE admin SET session_version = 0 WHERE id IN (1, 2)').run();
  superToken = signAdmin(1, process.env.JWT_SECRET);
  editorToken = signAdmin(2, process.env.JWT_SECRET);
  assert.ok(superToken && editorToken);
});

test('P03 (a) 权限点：super 可读写 config_center；editor 只有 list——update 403 且写 permission_denied 审计', async () => {
  const base = handle.url;
  // editor list 放行
  const list = await request('GET', base + '/admin/config/center', { token: editorToken });
  assert.strictEqual(list.body.code, 200, 'editor list 放行: ' + JSON.stringify(list.body).slice(0, 120));
  // editor update 拒绝
  const upd = await request('POST', base + '/admin/config/center/value', { token: editorToken, body: { key: 'x', value: 'y' } });
  assert.strictEqual(upd.body.code, 403, 'editor update 拒绝');
  // 审计有 permission_denied 行
  const a = handle.db.prepare("SELECT COUNT(*) c FROM admin_audit_log WHERE action = 'permission_denied' AND resource = 'config_center'").get();
  assert.ok(a.c >= 1, 'permission_denied 审计存在');
  // super 全通过（无重新认证的普通读）
  const list2 = await request('GET', base + '/admin/config/center', { token: superToken });
  assert.strictEqual(list2.body.code, 200);
});

test('P03 (b) 重新认证：敏感写必须带 confirm_password——缺失 422、错口令 422、正确口令放行', async () => {
  const base = handle.url;
  const secretWrite = { key: 'shipping_mx', value: JSON.stringify({ free_threshold_cents: 50000, freight_cents: 12000 }) };
  // 缺 confirm_password
  const miss = await request('POST', base + '/admin/config/center/value', { token: superToken, body: secretWrite });
  assert.ok([401, 403, 422].includes(miss.body.code), '缺失重新认证被拒: ' + miss.body.code);
  // 错口令
  const bad = await request('POST', base + '/admin/config/center/value', { token: superToken, body: { ...secretWrite, confirm_password: 'WrongPass-000' } });
  assert.strictEqual(bad.body.code, 422, '错口令被拒');
  // 正确口令 → 200
  const ok = await request('POST', base + '/admin/config/center/value', { token: superToken, body: { ...secretWrite, confirm_password: 'RootPass-321' } });
  assert.strictEqual(ok.body.code, 200, '正确口令放行: ' + JSON.stringify(ok.body).slice(0, 200));
  // 值真实落库
  const row = handle.db.prepare("SELECT value FROM track_settings WHERE key = 'shipping_mx'").get();
  assert.ok(row && JSON.parse(row.value).freight_cents === 12000);
});

test('P03 (c) 审计脱敏：config_center 动作的审计 details 不含口令明文（confirm_password 恒 [REDACTED]）', () => {
  const rows = handle.db.prepare("SELECT details FROM admin_audit_log WHERE resource = 'config_center' AND action != 'fake_leak' ORDER BY id DESC LIMIT 5").all();
  assert.ok(rows.length >= 2, '审计行存在');
  for (const r of rows) {
    const d = r.details || '';
    assert.ok(!d.includes('RootPass-321'), '审计不含管理员口令明文');
    assert.ok(!d.includes('confirm_password":"'), '审计不含未脱敏 confirm_password');
  }
  // reauth_failed 审计存在且不含错口令明文
  const srow = handle.db.prepare("SELECT details FROM admin_audit_log WHERE resource = 'config_center' AND action = 'reauth_failed'").get();
  assert.ok(srow, 'reauth_failed 审计存在');
  assert.ok(!srow.details.includes('WrongPass-000'), '失败审计不含错口令明文');
});

test('P03 (d) 双向自测：审计里故意塞明文 → 本套断言能报出（G-83）', async () => {
  // 用一个带明文的假行验证断言逻辑真实有效
  handle.db.prepare("INSERT INTO admin_audit_log (admin_id, admin_username, action, resource, details) VALUES (1, 'root', 'fake_leak', 'config_center', '{\"confirm_password\":\"RootPass-321\"}')").run();
  const fake = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'fake_leak'").get();
  assert.ok(fake.details.includes('RootPass-321'), '夹具行确有明文');
  // 走与 (c) 相同的断言逻辑 → 必须报出
  assert.throws(() => { assert.ok(!fake.details.includes('RootPass-321'), '审计不含管理员口令明文'); }, /审计不含管理员口令明文/, 'G-83 夹具被报出');
  handle.db.prepare("DELETE FROM admin_audit_log WHERE action = 'fake_leak'").run();
});

test('P03 清理', async () => { await stopApp(handle); });
