// LOOP-P P23：浏览器/权限/安全回归——配置中心全端点的安全面汇总：
//   ① 未登录 401 全端点；② editor 只读账号对全部写端点 403；③ 全端点响应无凭证明文/无中文；
//   ④ 轮换+撤销+回滚端到端（真实栈）；⑤ 重新认证不可绕过（reauth 字段改名无效）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p23-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p23-security-regression-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');
process.env.CONFIG_ENCRYPTION_KEY = 'a'.repeat(64);

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
let editorToken = null;
const PWD = 'RootPass-321';
const SECRET_VALUE = 'p23-secret-value-99999999';

const WRITE_ENDPOINTS = [
  ['/admin/config/center/value', { key: 'shipping_mx', value: '{}' }],
  ['/admin/config/center/secret', { key: 'DLOCAL_SECRET', value: SECRET_VALUE }],
  ['/admin/config/center/secret/revoke', { key: 'DLOCAL_SECRET' }],
  ['/admin/config/center/secret/rollback', { key: 'DLOCAL_SECRET', version: 1 }],
  ['/admin/config/center/providers/save', { group: 'psp.generic', values: {} }],
  ['/admin/config/center/channels/save', { channel: 'fx', values: {} }],
  ['/admin/config/center/capi', { track_mock: false }],
  ['/admin/config/center/compliance', { type: 'privacy', action: 'approve' }],
  ['/admin/config/center/compliance/aml', { country: 'CO', provisional: false }],
  ['/admin/config/center/deployment', {}],
  ['/admin/config/center/deployment/cert', { cert_pem: 'x' }],
  ['/admin/config/center/deployment/install-bundle', {}],
  ['/admin/config/center/operations/service', { whatsapp: '5512345678' }],
  ['/admin/config/center/operations/ship_from', { zip: '01000' }],
  ['/admin/config/center/msrp/import', { csv: 'id,msrp_mx,fuente' }],
  ['/admin/config/center/codes/import', { csv: 'goods_id,vendor,code' }],
  ['/admin/config/center/verify', { action: 'config_audit' }],
];

const READ_ENDPOINTS = [
  '/admin/config/center',
  '/admin/config/center/audit',
  '/admin/config/center/providers',
  '/admin/config/center/channels',
  '/admin/config/center/capi',
  '/admin/config/center/compliance',
  '/admin/config/center/deployment',
  '/admin/config/center/operations',
  '/admin/config/center/readiness',
  '/admin/config/center/materials',
  '/admin/config/center/verify/evidence',
];

test('P23 支架', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (2, 'ed', '[\"config_center.list\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (2, 'ed', ?, 1, 2)").run(bcrypt.hashSync('EdPass-456', 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 2, session_version = 0 WHERE id = 2').run(bcrypt.hashSync('EdPass-456', 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
  editorToken = signAdmin(2, process.env.JWT_SECRET);
});

test('P23 (a) 未登录：全部端点 401（读+写 28 端点）', async () => {
  const base = handle.url;
  for (const p of READ_ENDPOINTS) {
    const r = await request('GET', base + p);
    assert.strictEqual(r.status, 401, 'GET ' + p + ' 未登录 401');
  }
  for (const [p, body] of WRITE_ENDPOINTS) {
    const r = await request('POST', base + p, { body });
    assert.strictEqual(r.status, 401, 'POST ' + p + ' 未登录 401');
  }
});

test('P23 (b) editor（只有 config_center.list）：全部写端点 403（17 端点）', async () => {
  const base = handle.url;
  for (const [p, body] of WRITE_ENDPOINTS) {
    const r = await request('POST', base + p, { token: editorToken, body });
    assert.strictEqual(r.body.code, 403, 'editor POST ' + p + ' → 403, got ' + r.body.code);
  }
  // 读全放行
  for (const p of READ_ENDPOINTS) {
    const r = await request('GET', base + p, { token: editorToken });
    assert.strictEqual(r.body.code, 200, 'editor GET ' + p + ' → 200');
  }
});

test('P23 (c) 重新认证不可绕过：字段改名（password/pwd/confirmPassword）无效——secret 写入仍 422', async () => {
  const base = handle.url;
  for (const field of ['password', 'pwd', 'confirmPassword', 'admin_password']) {
    const r = await request('POST', base + '/admin/config/center/secret', { token: superToken, body: { key: 'DLOCAL_SECRET', value: SECRET_VALUE, [field]: PWD } });
    assert.strictEqual(r.body.code, 422, '字段 ' + field + ' 不能绕过 reauth');
  }
  // 正确字段 + 正确口令才通过
  const ok = await request('POST', base + '/admin/config/center/secret', { token: superToken, body: { key: 'DLOCAL_SECRET', value: SECRET_VALUE, confirm_password: PWD } });
  assert.strictEqual(ok.body.code, 200);
});

test('P23 (d) 轮换→撤销→回滚端到端（真实栈）：版本链与状态一致', async () => {
  const base = handle.url;
  const w = (body) => ({ token: superToken, body: { confirm_password: PWD, ...body } });
  await request('POST', base + '/admin/config/center/secret', w({ key: 'SMS_TWILIO_AUTH_TOKEN', value: 'tok-v1-aaaaaaaaaaaaaaaa' }));
  const v2 = await request('POST', base + '/admin/config/center/secret', w({ key: 'SMS_TWILIO_AUTH_TOKEN', value: 'tok-v2-bbbbbbbbbbbbbbbb' }));
  assert.strictEqual(v2.body.data.version, 2);
  // 撤销
  await request('POST', base + '/admin/config/center/secret/revoke', w({ key: 'SMS_TWILIO_AUTH_TOKEN' }));
  const list = await request('GET', base + '/admin/config/center', { token: superToken });
  assert.strictEqual(list.body.data.items.find((i) => i.key === 'SMS_TWILIO_AUTH_TOKEN').state, 'revoked');
  // 回滚到 v1（解除撤销并回到旧值）
  const rb = await request('POST', base + '/admin/config/center/secret/rollback', w({ key: 'SMS_TWILIO_AUTH_TOKEN', version: 1 }));
  assert.strictEqual(rb.body.code, 200);
  assert.strictEqual(rb.body.data.version, 3, '回滚产生新版本 3');
  // 全响应无明文
  assert.ok(!JSON.stringify(v2.body).includes('tok-v2') && !JSON.stringify(rb.body).includes('tok-v1'), '轮换/回滚响应无明文');
});

test('P23 (e) 全读端点响应：无凭证明文、无中文（泄漏扫描）', async () => {
  const base = handle.url;
  const zhRe = /[\u4e00-\u9fff]/;
  for (const p of READ_ENDPOINTS) {
    const r = await request('GET', base + p, { token: superToken });
    const body = r.text || '';
    assert.ok(!body.includes(SECRET_VALUE), p + ' 无 secret 明文');
    assert.ok(!body.includes(PWD), p + ' 无管理员口令');
    assert.ok(!zhRe.test(body), p + ' 响应无中文');
  }
});

test('P23 (f) 审计完整性：permission_denied/reauth_missing/reauth_failed/secret_set/secret_revoke/secret_rollback 动作全部留痕', async () => {
  // 补发一次「错口令」触发 reauth_failed
  await request('POST', handle.url + '/admin/config/center/secret', { token: superToken, body: { key: 'SMS_TWILIO_AUTH_TOKEN', value: 'x'.repeat(20), confirm_password: 'WrongPass-000' } });
  const actions = handle.db.prepare("SELECT DISTINCT action FROM admin_audit_log WHERE resource = 'config_center'").all().map((r) => r.action);
  for (const need of ['permission_denied', 'reauth_missing', 'reauth_failed', 'secret_set', 'secret_revoke', 'secret_rollback']) {
    assert.ok(actions.includes(need), '审计动作在: ' + need + '（实际: ' + actions.join(',') + '）');
  }
  // 失败审计无错口令明文
  const f = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'reauth_failed' ORDER BY id DESC LIMIT 1").get();
  assert.ok(f && !f.details.includes('WrongPass-000'), 'reauth_failed 审计无口令明文');
});

test('P23 清理', async () => { await stopApp(handle); });
