/**
 * LOOP-L L52：运营审计日志统一（G-87）。
 *   ①actor/action/target/before/after/request_id 完整（经统一出口 logEvent 落行）；
 *   ②敏感值脱敏（password/token 等 → [REDACTED]）；长字段截断 ≤2000；
 *   ③重复 request id 不报错（审计只追加）；④事务回滚审计同行回滚（不落孤儿行）；
 *   ⑤统一出口被各 ad-hoc 写点复用：password_change / currency_rate_change / mx 资金动作经 lib/audit。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'l52-audit-'));
process.env.MX_DB_PATH = path.join(TMP, 'audit.db');
process.env.JWT_SECRET = 'l52-audit-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');

let h = null;
let TOKEN = null;
const lastRow = () => h.db.prepare('SELECT * FROM admin_audit_log ORDER BY id DESC LIMIT 1').get();

test.before(async () => {
  h = await startApp({ dbPath: path.join(TMP, 'main.db') });
  TOKEN = signAdmin(1, process.env.JWT_SECRET);
});

test('L52 (a) 统一出口五要素完整 + request_id 透传', async () => {
  const { logEvent } = require('../lib/audit');
  logEvent(h.db, {
    req: { headers: { 'x-request-id': 'req-l52-1', 'user-agent': 'l52-test' }, ip: '127.0.0.1', admin: { id: 1, username: 'root' } },
    action: 'wallet_grant', resource: 'member', resourceId: 9001,
    before: { balance: 100 }, after: { balance: 200 }, details: { via: 'l52' },
  });
  const row = lastRow();
  assert.strictEqual(row.action, 'wallet_grant');
  assert.strictEqual(row.admin_username, 'root');
  assert.strictEqual(row.resource, 'member');
  assert.strictEqual(row.resource_id, '9001');
  const d = JSON.parse(row.details);
  assert.strictEqual(d.before.balance, 100);
  assert.strictEqual(d.after.balance, 200);
  assert.strictEqual(d.request_id, 'req-l52-1');
});

test('L52 (b) 脱敏：password/token/clabe → [REDACTED]（嵌套同样生效）', async () => {
  const { logEvent } = require('../lib/audit');
  logEvent(h.db, {
    req: { headers: {}, ip: '127.0.0.1', admin: { id: 1, username: 'root' } },
    action: 'config_update', resource: 'sys_config', resourceId: 'capi',
    after: { password: 'plain-pass', meta: { access_token: 'EAAG..' }, clabe: '002180...' , note: 'ok' },
  });
  const d = JSON.parse(lastRow().details);
  assert.strictEqual(d.after.password, '[REDACTED]');
  assert.strictEqual(d.after.meta.access_token, '[REDACTED]');
  assert.strictEqual(d.after.clabe, '[REDACTED]');
  assert.strictEqual(d.after.note, 'ok');
  assert.ok(!JSON.stringify(d).includes('plain-pass'), '明文不落审计');
});

test('L52 (c) 长字段截断 ≤2000；重复 request id 不报错（只追加）', () => {
  const { logEvent } = require('../lib/audit');
  const big = { blob: 'x'.repeat(5000), request_id: 'dup-req' };
  logEvent(h.db, { req: { headers: { 'x-request-id': 'dup-req' }, ip: '127.0.0.1', admin: { id: 1, username: 'root' } }, action: 'bulk_import', resource: 'goods', details: big });
  logEvent(h.db, { req: { headers: { 'x-request-id': 'dup-req' }, ip: '127.0.0.1', admin: { id: 1, username: 'root' } }, action: 'bulk_import', resource: 'goods', details: big });
  const rows = h.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'bulk_import'").all();
  assert.strictEqual(rows.length, 2, '重复 request id 保留两行');
  assert.ok(rows.every((r) => r.details.length <= 2000), 'details 截断');
});

test('L52 (d) 事务回滚：审计与业务同行回滚，不落孤儿行', () => {
  const { logEvent } = require('../lib/audit');
  const before = h.db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  try {
    h.db.transaction(() => {
      logEvent(h.db, { req: null, admin: { id: 1, username: 'root' }, action: 'tx_probe', resource: 'member', resourceId: 1 });
      throw new Error('rollback-probe');
    })();
  } catch (e) { /* 预期回滚 */ }
  const after = h.db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  assert.strictEqual(after, before, '回滚后无审计行');
});

test('L52 (e) 改密动作经统一出口：审计含 request_id 且口令脱敏', async () => {
  // 先造一个可登录管理员（startApp 夹具 admin 1 的口令未知 → 用 root 造号）
  h.db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (52, 'op52', ?, 1, 1)").run(require('bcryptjs').hashSync('old-pass-123456', 10));
  const login = await request('POST', h.url + '/admin/login', { body: { username: 'op52', password: 'old-pass-123456' } });
  assert.strictEqual(login.body.code, 200, JSON.stringify(login.body));
  const tok = login.body.data.token;
  const r = await request('POST', h.url + '/admin/password/change', { token: tok, body: { old_password: 'old-pass-123456', new_password: 'new-pass-654321' }, headers: { 'X-Request-Id': 'chg-52' } });
  assert.strictEqual(r.body.code, 200, JSON.stringify(r.body));
  const row = h.db.prepare("SELECT * FROM admin_audit_log WHERE action = 'password_change' ORDER BY id DESC LIMIT 1").get();
  assert.ok(row, '有 password_change 审计');
  const d = JSON.parse(row.details);
  assert.strictEqual(d.request_id, 'chg-52', 'request_id 透传');
  assert.ok(!JSON.stringify(d).includes('new-pass-654321') && !JSON.stringify(d).includes('old-pass-123456'), '口令不落审计');
});

test.after(async () => { try { await stopApp(h); } catch { /* 清理 */ } });
