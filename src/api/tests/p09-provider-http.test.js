// LOOP-P P09 (HTTP 面)：provider 分组端点——真实 HTTP 栈（权限/reauth/格式校验/无明文回显）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p09-http-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p09-http-provider-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');
process.env.CONFIG_ENCRYPTION_KEY = 'c'.repeat(64);

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';

test('P09 支架', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
});

test('P09 (f) GET providers：五组状态返回；secret 键只回掩码', async () => {
  const r = await request('GET', handle.url + '/admin/config/center/providers', { token: superToken });
  assert.strictEqual(r.body.code, 200);
  const groups = r.body.data.groups;
  for (const g of ['psp.dlocal', 'psp.generic', 'payout.generic', 'tpl.skydropx', 'tpl.estafeta']) {
    assert.ok(groups[g], '分组在响应: ' + g);
    assert.strictEqual(typeof groups[g].active, 'boolean');
  }
  assert.ok(!JSON.stringify(r.body).includes('c'.repeat(64)), '响应无 master key');
});

test('P09 (g) save：格式错整单 422 ERR_FORMAT；合法值落 vault；routing 键拒改；响应只有 masked', async () => {
  const base = handle.url;
  // 坏格式整单拒绝
  const bad = await request('POST', base + '/admin/config/center/providers/save', { token: superToken, body: { group: 'psp.generic', values: { GENERIC_PSP_BASE_URL: 'ftp://bad', GENERIC_PSP_API_KEY: 'valid-api-key-1', GENERIC_PSP_SECRET: 's'.repeat(32) }, confirm_password: PWD } });
  assert.strictEqual(bad.body.code, 422, '坏 URL 整单拒: ' + JSON.stringify(bad.body).slice(0, 160));
  assert.ok(String(bad.body.msg).includes('ERR_FORMAT'));
  // vault 行不应产生
  const n = handle.db.prepare("SELECT COUNT(*) c FROM config_vault WHERE key = 'GENERIC_PSP_BASE_URL'").get();
  assert.strictEqual(n.c, 0, '拒绝时零写入');
  // 合法保存
  const ok = await request('POST', base + '/admin/config/center/providers/save', { token: superToken, body: { group: 'psp.generic', values: { GENERIC_PSP_BASE_URL: 'https://psp.example.com/v1', GENERIC_PSP_API_KEY: 'valid-api-key-1', GENERIC_PSP_SECRET: 'g'.repeat(32) }, confirm_password: PWD } });
  assert.strictEqual(ok.body.code, 200, '合法保存: ' + JSON.stringify(ok.body).slice(0, 200));
  for (const s of ok.body.data.saved) {
    assert.ok(!JSON.stringify(s).includes('g'.repeat(32)), '响应无明文');
    assert.ok(s.masked, '有掩码');
    assert.ok(s.version >= 1);
  }
  // routing 键（PSP_MX）拒改
  const rj = await request('POST', base + '/admin/config/center/providers/save', { token: superToken, body: { group: 'psp.dlocal', values: { PSP_MX: 'dlocal' }, confirm_password: PWD } });
  assert.strictEqual(rj.body.code, 200);
  assert.ok(rj.body.data.rejected.includes('PSP_MX'), 'routing 键 rejected');
  assert.strictEqual(handle.db.prepare("SELECT COUNT(*) c FROM config_vault WHERE key = 'PSP_MX'").get().c, 0, 'PSP_MX 未落 vault');
});

test('P09 (h) dry-run 端点：保存后 ok=true；mock 态标注（DLOCAL_MOCK≠off 时 mock=true）', async () => {
  const base = handle.url;
  // 路由开关属 env 部署面（保存端点拒改）——dry-run 判 active 需要它
  process.env.PSP_MX = 'generic';
  const dr = await request('POST', base + '/admin/config/center/providers/dry-run', { token: superToken, body: { group: 'psp.generic' } });
  assert.strictEqual(dr.body.code, 200);
  assert.strictEqual(dr.body.data.ok, true, '保存后 dry-run ok');
  assert.strictEqual(dr.body.data.active, true);
  // dlocal：配置了凭证但路由未启用 → active=false 如实（ok=false）
  await request('POST', base + '/admin/config/center/providers/save', { token: superToken, body: { group: 'psp.dlocal', values: { DLOCAL_LOGIN: 'login-x', DLOCAL_TRANS_KEY: 'trans-key-long-ok', DLOCAL_SECRET: 'd'.repeat(32) }, confirm_password: PWD } });
  const dr2 = await request('POST', base + '/admin/config/center/providers/dry-run', { token: superToken, body: { group: 'psp.dlocal' } });
  assert.strictEqual(dr2.body.data.active, false, 'env 未启用 dlocal → active=false');
  assert.strictEqual(dr2.body.data.ok, false);
  // 启用路由后 → active、凭证齐 → ok=true、DLOCAL_MOCK≠off → mock=true
  process.env.PSP_MX = 'dlocal';
  const dr3 = await request('POST', base + '/admin/config/center/providers/dry-run', { token: superToken, body: { group: 'psp.dlocal' } });
  assert.strictEqual(dr3.body.data.active, true);
  assert.strictEqual(dr3.body.data.ok, true);
  assert.strictEqual(dr3.body.data.mock, true, 'DLOCAL_MOCK 缺省 → mock=true 如实');
  delete process.env.PSP_MX;
});

test('P09 (i) 审计：provider_save 动作留痕（saved_keys 无值只有键名）', () => {
  const row = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'provider_save' ORDER BY id DESC LIMIT 1").get();
  assert.ok(row, 'provider_save 审计存在');
  assert.ok(!String(row.details).includes('g'.repeat(32)), '审计无明文');
});

test('P09 清理', async () => { await stopApp(handle); });
