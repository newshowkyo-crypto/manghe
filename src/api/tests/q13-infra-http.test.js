// LOOP-Q Q13/Q18：基础设施运营中心 API——真实 HTTP 栈（权限/protected 拒绝/探测审计）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'q13-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'q13-infra-http-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');
process.env.CONFIG_ENCRYPTION_KEY = 'c'.repeat(64);

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
let editorToken = null;
const PWD = 'RootPass-321';

test('Q13 支架', async () => {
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

test('Q13 (a) 未登录 401 ×5 端点；editor 读 200/写 403', async () => {
  const base = handle.url;
  for (const [m, p] of [['GET', '/admin/infra/kms'], ['GET', '/admin/infra/backup'], ['GET', '/admin/infra/agent'], ['POST', '/admin/infra/backup'], ['POST', '/admin/infra/dns-probe']]) {
    const r = await request(m, base + p, { body: m === 'POST' ? {} : undefined });
    assert.strictEqual(r.status, 401, m + ' ' + p + ' 未登录 401');
  }
  const rl = await request('GET', base + '/admin/infra/kms', { token: editorToken });
  assert.strictEqual(rl.body.code, 200, 'editor 读放行');
  const rw = await request('POST', base + '/admin/infra/backup', { token: editorToken, body: { interval_hours: 6 } });
  assert.strictEqual(rw.body.code, 403, 'editor 写 403');
});

test('Q13 (b) kms 健康面：healthy + key_id 指纹（不回显 key）', async () => {
  const r = await request('GET', handle.url + '/admin/infra/kms', { token: superToken });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  assert.strictEqual(d.healthy, true);
  assert.ok(d.key_id && d.key_id.length === 16);
  assert.ok(!JSON.stringify(r.body).includes('c'.repeat(64)), '响应无 master key');
});

test('Q13 (c) backup 配置：合法保存+审计；protected 路径 422；坏间隔 422', async () => {
  const base = handle.url;
  const ok = await request('POST', base + '/admin/infra/backup', { token: superToken, body: { backup_path: path.join(TMP, 'bk'), interval_hours: 12, retention_days: 30, enabled: true } });
  assert.strictEqual(ok.body.code, 200);
  const prot = await request('POST', base + '/admin/infra/backup', { token: superToken, body: { backup_path: path.join(handle.url ? '' : '', '') } });
  const prot2 = await request('POST', base + '/admin/infra/backup', { token: superToken, body: { backup_path: path.join(BASE_DIR(), 'database', 'blindbox-mx.db') } });
  assert.strictEqual(prot2.body.code, 422, 'protected 路径拒');
  const bad = await request('POST', base + '/admin/infra/backup', { token: superToken, body: { interval_hours: 0 } });
  assert.strictEqual(bad.body.code, 422, '坏间隔拒');
  const a = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'backup_config' ORDER BY id DESC LIMIT 1").get();
  assert.ok(a, 'backup_config 审计');
});

test('Q13 (d) DNS 探测端点：坏域 422；探测返回协议形状 + dns_probe 审计', async () => {
  const base = handle.url;
  const bad = await request('POST', base + '/admin/infra/dns-probe', { token: superToken, body: { host: 'not a host' } });
  assert.strictEqual(bad.body.code, 422);
  const ok = await request('POST', base + '/admin/infra/dns-probe', { token: superToken, body: { host: 'example.invalid' } });
  assert.strictEqual(ok.body.code, 200);
  assert.strictEqual(typeof ok.body.data.resolved, 'boolean');
  assert.strictEqual(ok.body.data.executed_by_panel, false);
  const a = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'dns_probe' ORDER BY id DESC LIMIT 1").get();
  assert.ok(a, 'dns_probe 审计');
});

function BASE_DIR() { return path.resolve(__dirname, '..', '..', '..', '..'); }

test('Q13 清理', async () => { await stopApp(handle); });
