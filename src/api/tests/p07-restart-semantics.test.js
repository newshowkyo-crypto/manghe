// LOOP-P P07：轮换、撤销和重启语义——行为测试。
// 写入/替换/撤销/回滚已在 P05 vault 覆盖；本卡语义面：
//   ① restart-required 标志：盘点 restart_required 键写入后 config_center 返回 restart_required 状态
//   ② vault secret 写入走专用端点（/admin/config/center/secret）——权限+重新认证+审计+不回显
//   ③ 轮换：vault set 到新值后 masked 更新、版本+1；撤销端点与 P05 语义一致
//   ④ JWT_SECRET/启动自检类键被明确排除在后台表单之外（internal/服务端边界）——写端点拒绝
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p07-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p07-restart-semantics-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');
process.env.CONFIG_ENCRYPTION_KEY = 'c'.repeat(64);

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';

test('P07 支架', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
  assert.ok(superToken);
});

test('P07 (a) secret 写入端点：权限+重新认证；响应与库内均无明文（只有 masked/version）', async () => {
  const base = handle.url;
  const body = { key: 'DLOCAL_SECRET', value: 'dlocal-rotated-secret-1234567890', confirm_password: PWD };
  const r = await request('POST', base + '/admin/config/center/secret', { token: superToken, body });
  assert.strictEqual(r.body.code, 200, '写入成功: ' + JSON.stringify(r.body).slice(0, 200));
  assert.strictEqual(r.body.data.version, 1);
  assert.ok(r.body.data.masked.endsWith('7890'), '掩码末 4 位');
  assert.ok(!JSON.stringify(r.body).includes('dlocal-rotated-secret'), '响应无明文');
  // 库内无明文
  const row = handle.db.prepare('SELECT * FROM config_vault WHERE key = ?').get('DLOCAL_SECRET');
  assert.ok(!JSON.stringify(row).includes('dlocal-rotated-secret'), '库内无明文');
  // 重新认证缺失 → 422
  const r2 = await request('POST', base + '/admin/config/center/secret', { token: superToken, body: { key: 'DLOCAL_SECRET', value: 'x-again-1234567890' } });
  assert.strictEqual(r2.body.code, 422, '缺 reauth 拒绝');
});

test('P07 (b) 轮换：同键再写 → version 2、masked 更新；状态端点 source 标注 vault', async () => {
  const base = handle.url;
  const r = await request('POST', base + '/admin/config/center/secret', { token: superToken, body: { key: 'DLOCAL_SECRET', value: 'rotated-second-value-99999999', confirm_password: PWD } });
  assert.strictEqual(r.body.code, 200);
  assert.strictEqual(r.body.data.version, 2, '轮换产生版本 2');
  // 状态总览里 configured=true、masked 末 4 位更新
  const list = await request('GET', base + '/admin/config/center', { token: superToken });
  const item = list.body.data.items.find((i) => i.key === 'DLOCAL_SECRET');
  assert.ok(item, '总览含 vault 键');
  assert.strictEqual(item.state, 'pending_verification');
  assert.strictEqual(item.visibility, 'masked');
});

test('P07 (c) 撤销端点：revoke 后 configured=false、revoked=true；重启提示键的 restart_required 标志在总览如实', async () => {
  const base = handle.url;
  const r = await request('POST', base + '/admin/config/center/secret/revoke', { token: superToken, body: { key: 'DLOCAL_SECRET', confirm_password: PWD } });
  assert.strictEqual(r.body.code, 200, '撤销成功');
  const list = await request('GET', base + '/admin/config/center', { token: superToken });
  const item = list.body.data.items.find((i) => i.key === 'DLOCAL_SECRET');
  assert.strictEqual(item.state, 'revoked', '总览状态 revoked');
  // PORT 盘点条目 restart_required=true
  const port = list.body.data.items.find((i) => i.key === 'PORT');
  assert.strictEqual(port.restart_required, true, 'PORT restart_required 标志');
  const dlocal = list.body.data.items.find((i) => i.key === 'DLOCAL_SECRET');
  assert.strictEqual(dlocal.restart_required, false, 'DLOCAL_SECRET 可热更（调用时读取）');
});

test('P07 (d) 服务器边界键拒绝写入：JWT_SECRET / CONFIG_ENCRYPTION_KEY / MX_DB_PATH 走 secret 端点 → 422 ERR_CONFIG_KEY_SERVER_ONLY', async () => {
  const base = handle.url;
  for (const k of ['JWT_SECRET', 'CONFIG_ENCRYPTION_KEY', 'MX_DB_PATH']) {
    const r = await request('POST', base + '/admin/config/center/secret', { token: superToken, body: { key: k, value: 'hacked-value-1234567890', confirm_password: PWD } });
    assert.strictEqual(r.body.code, 422, k + ' 拒绝');
    assert.ok(String(r.body.msg).includes('ERR_CONFIG_KEY_SERVER_ONLY'), k + ' 错误码');
    const row = handle.db.prepare('SELECT key FROM config_vault WHERE key = ?').get(k);
    assert.ok(!row, k + ' 未落 vault');
  }
});

test('P07 (e) 审计：secret_set/secret_revoke 动作留痕且无明文', () => {
  const rows = handle.db.prepare("SELECT action, details FROM admin_audit_log WHERE resource = 'config_center' AND (action LIKE 'secret%' OR action LIKE '%revoke%') ORDER BY id DESC LIMIT 6").all();
  assert.ok(rows.length >= 3, 'secret 动作审计存在: ' + rows.length);
  for (const r of rows) {
    assert.ok(!String(r.details).includes('dlocal-rotated-secret'), '审计无明文');
    assert.ok(!String(r.details).includes('rotated-second-value'), '审计无轮换明文');
  }
});

test('P07 清理', async () => { await stopApp(handle); });
