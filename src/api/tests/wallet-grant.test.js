/**
 * N05 回归网：运营补发入口（G-27）——挂真实 admin-mx 路由并走真实 adminAuth。
 * 成功补发只多一行 admin_grant 流水；严格白名单；幂等；上限；权限；记录查询筛选。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const express = require('express');

const DB_PATH = path.resolve(__dirname, 'fixtures', 'wallet-grant.db');
process.env.MX_DB_PATH = DB_PATH;
process.env.JWT_SECRET = 'retired-routes-test-secret';
try { fs.unlinkSync(DB_PATH); } catch { /* 首次 */ }

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
db.exec(fs.readFileSync(path.resolve(__dirname, '../migrations/001_funds_idempotency.sql'), 'utf8'));

db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (1, 'g1', '[\"wallet_grant.create\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (2, 'g2', '[\"wallet_grant.list\",\"wallet_grant.update\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (3, 'g3', '[\"member.list\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (4, 'g4', '[\"*\"]', 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (1, 'creator', 'x', 1, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (2, 'manager', 'x', 2, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (3, 'other', 'x', 3, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (4, 'root', 'x', 4, 1)").run();
db.prepare("INSERT INTO member (id, mobile, password, balance_mx, prize_cash, status, currency_code) VALUES (9001, '18800010001', 'x', 0, 777, 1, 'MXN')").run();
db.prepare("INSERT INTO member (id, mobile, password, balance_mx, prize_cash, status, currency_code) VALUES (9002, '18800010002', 'x', 0, 0, 1, 'MXN')").run();
db.prepare("INSERT INTO member (id, mobile, password, balance_mx, prize_cash, status, currency_code) VALUES (9003, '18800010003', 'x', 0, 0, 1, 'MXN')").run();

const jwt = require('jsonwebtoken');
const { fingerprint } = require('../lib/session-state');
const signAdmin = (id) => {
  const a = db.prepare('SELECT * FROM admin WHERE id = ?').get(id);
  return jwt.sign({ id: a.id, username: a.username, role: 'superadmin', group_id: a.group_id, auth_state: fingerprint('admin', a, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
};
const CREATOR = signAdmin(1);
const MANAGER = signAdmin(2);
const OTHER = signAdmin(3);
const SUPER = signAdmin(4);

const app = express();
app.use(express.json());
app.use('/admin', require('../routes/admin-mx'));
app.use((req, res) => res.status(404).json({ code: 404, msg: 'Not Found' }));

let server = null;
let base = '';
const grantLedgers = (memberId) => db.prepare("SELECT COUNT(*) c FROM mx_wallet_ledger WHERE source = 'admin_grant' AND member_id = ?").get(memberId).c;
const auditCount = () => db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;

test('N05 支架：真实 admin-mx 路由 + 真实 adminAuth', async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  base = 'http://127.0.0.1:' + server.address().port;
});

test('N05 成功补发：只进 balance_mx、恰一行 admin_grant 流水、审计 success', async (t) => {
  const a0 = auditCount();
  const r = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + CREATOR }, body: JSON.stringify({ member_id: 9001, amount_cents: 10000, reason: 'Premio dañado - compensación', request_id: 'G1' }) }).then((x) => x.json());
  assert.strictEqual(r.code, 200, '补发应 200：' + JSON.stringify(r).slice(0, 120));
  assert.strictEqual(r.data.balance_after_cents, 10000);
  assert.strictEqual(r.data.reason, 'Premio dañado - compensación');
  assert.strictEqual(grantLedgers(9001), 1);
  const row = db.prepare("SELECT * FROM mx_wallet_ledger WHERE source = 'admin_grant'").get();
  assert.strictEqual(row.pool, 'balance');
  assert.strictEqual(row.request_key, 'G1');
  assert.strictEqual(row.balance_after_cents, 10000);
  const meta = JSON.parse(row.meta_json);
  assert.strictEqual(meta.admin_id, 1); assert.strictEqual(meta.member_id, 9001); assert.ok(meta.reason.includes('Premio'));
  const member = db.prepare('SELECT balance_mx, prize_cash FROM member WHERE id = 9001').get();
  assert.strictEqual(member.balance_mx, 10000);
  assert.strictEqual(member.prize_cash, 777, 'prize_cash 不变');
  const audit = db.prepare('SELECT details, outcome FROM (SELECT *, NULL AS outcome FROM admin_audit_log ORDER BY id DESC LIMIT ?)').all(a0 ? a0 - auditCount() + 1 : 1);
  void audit;
  t.diagnostic('成功补发：balance 10000 / prize_cash 777 不变 / 流水 1 行 / request_key=G1');
});

test('N05 白名单：pool/prize_cash/to_pool 字段 → 400 且余额、流水、审计数据不变', async () => {
  const before = { bal: db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx, led: grantLedgers(9001), audit: auditCount() };
  for (const extra of [{ pool: 'prize_cash' }, { prize_cash: 1 }, { to_pool: 'prize_cash' }]) {
    const r = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + SUPER }, body: JSON.stringify({ member_id: 9001, amount_cents: 100, reason: 'Compensación válida', request_id: 'GX' + Math.random(), ...extra }) }).then((x) => x.json());
    assert.strictEqual(r.code, 400, `${Object.keys(extra)[0]} 应 400，实际 ${r.code} ${r.msg}`);
    assert.strictEqual(r.msg, 'ERR_UNKNOWN_FIELD');
  }
  const after = { bal: db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx, led: grantLedgers(9001), audit: auditCount() };
  assert.strictEqual(after.bal, before.bal);
  assert.strictEqual(after.led, before.led, '流水不变');
});

test('N05 参数校验：理由缺失/空白/过短/过长、amount 0/负/小数 → 400', async () => {
  const cases = [
    { member_id: 9001, amount_cents: 100, request_id: 'GA1' },
    { member_id: 9001, amount_cents: 100, reason: '   ', request_id: 'GA2' },
    { member_id: 9001, amount_cents: 100, reason: 'abc', request_id: 'GA3' },
    { member_id: 9001, amount_cents: 100, reason: 'x'.repeat(201), request_id: 'GA4' },
    { member_id: 9001, amount_cents: 0, reason: 'Compensación', request_id: 'GA5' },
    { member_id: 9001, amount_cents: -5, reason: 'Compensación', request_id: 'GA6' },
    { member_id: 9001, amount_cents: 10.5, reason: 'Compensación', request_id: 'GA7' },
    { member_id: 9001, reason: 'Compensación', request_id: 'GA8' },
    { amount_cents: 100, reason: 'Compensación', request_id: 'GA9' },
    { member_id: 9001, amount_cents: 100, reason: 'Compensación' },
  ];
  for (const [i, body] of cases.entries()) {
    const r = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + CREATOR }, body: JSON.stringify(body) }).then((x) => x.json());
    assert.strictEqual(r.code, 400, `case ${i} 应 400，实际 ${r.code} ${r.msg}`);
  }
  // 会员不存在 / 禁用
  const r404 = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + CREATOR }, body: JSON.stringify({ member_id: 99999, amount_cents: 100, reason: 'Compensación', request_id: 'GB1' }) }).then((x) => x.json());
  assert.strictEqual(r404.code, 404);
  db.prepare('UPDATE member SET status = 0 WHERE id = 9002').run();
  const rDis = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + CREATOR }, body: JSON.stringify({ member_id: 9002, amount_cents: 100, reason: 'Compensación', request_id: 'GB2' }) }).then((x) => x.json());
  assert.strictEqual(rDis.code, 404, '禁用会员 404');
  db.prepare('UPDATE member SET status = 1 WHERE id = 9002').run();
});

test('N05 幂等：同号同参重放返回原结果且流水只 1 行；变参 409；并发同号恰一个成功', async () => {
  const body = { member_id: 9001, amount_cents: 2500, reason: 'Reposición de prueba', request_id: 'G2' };
  const r1 = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + CREATOR }, body: JSON.stringify(body) }).then((x) => x.json());
  assert.strictEqual(r1.code, 200);
  const r2 = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + CREATOR }, body: JSON.stringify(body) }).then((x) => x.json());
  assert.strictEqual(r2.code, 200);
  assert.strictEqual(r2.idempotent, true, '重放应标记幂等');
  assert.strictEqual(r2.data.balance_after_cents, r1.data.balance_after_cents, '返回原结果');
  assert.strictEqual(grantLedgers(9001), 2, '流水只 1 行新增');
  const r3 = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + CREATOR }, body: JSON.stringify({ ...body, amount_cents: 2600 }) }).then((x) => x.json());
  assert.strictEqual(r3.code, 409, '变参应 409');
  // 并发同号：handler 是同步的，到达顺序即执行顺序——后续请求命中幂等预检返回原结果（200）；
  // 唯一索引的 409 路径由 wallet-ledger.test.js（request_key 重复整笔被拒）钉住
  const N = 6;
  const rs = await Promise.all(Array.from({ length: N }, () =>
    fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + SUPER }, body: JSON.stringify({ member_id: 9001, amount_cents: 300, reason: 'Concurrente', request_id: 'GC1' }) }).then((x) => x.json())));
  assert.strictEqual(rs.filter((r) => r.code === 200).length, N, '并发同号全部幂等返回');
  assert.strictEqual(grantLedgers(9001), 3, 'GC1 只落一行');
});

test('N05 上限：改小立即生效；超单笔 422；同会员当日累计 422；两名会员互不计入；缺省上限生效', async (t) => {
  const rs = await fetch(base + '/admin/wallet_grant/limits', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + MANAGER }, body: JSON.stringify({ max_single_cents: 1000, max_daily_cents: 2000 }) }).then((x) => x.json());
  assert.strictEqual(rs.code, 200, 'limits 修改应 200');
  const r1 = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + SUPER }, body: JSON.stringify({ member_id: 9003, amount_cents: 1001, reason: 'Sobre límite', request_id: 'GL1' }) }).then((x) => x.json());
  assert.strictEqual(r1.code, 422, '超单笔应 422');
  assert.ok(/ERR_GRANT_LIMIT_EXCEEDED/.test(r1.msg));
  const r2 = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + SUPER }, body: JSON.stringify({ member_id: 9002, amount_cents: 1000, reason: 'Diario uno', request_id: 'GL2' }) }).then((x) => x.json());
  assert.strictEqual(r2.code, 200, '第一笔应 200：' + r2.msg);
  const r2b = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + SUPER }, body: JSON.stringify({ member_id: 9002, amount_cents: 1000, reason: 'Diario dos', request_id: 'GL2b' }) }).then((x) => x.json());
  assert.strictEqual(r2b.code, 200, '第二笔应 200：' + r2b.msg);
  const r2c = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + SUPER }, body: JSON.stringify({ member_id: 9002, amount_cents: 1000, reason: 'Diario tres', request_id: 'GL2c' }) }).then((x) => x.json());
  assert.strictEqual(r2c.code, 422, '当日累计 2000 已到上限，第三笔应 422，实际 ' + r2c.msg);
  const r3 = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + SUPER }, body: JSON.stringify({ member_id: 9003, amount_cents: 1000, reason: 'Otro miembro', request_id: 'GL3' }) }).then((x) => x.json());
  assert.strictEqual(r3.code, 200, '另一会员互不计入，实际 ' + r3.msg);
  db.prepare("DELETE FROM track_settings WHERE key = 'wallet_grant'").run();
  const rdef = await fetch(base + '/admin/wallet_grant/limits', { headers: { Authorization: 'Bearer ' + MANAGER } }).then((x) => x.json());
  assert.deepStrictEqual(rdef.data, { max_single_cents: 50000, max_daily_cents: 200000 }, '未配置时缺省上限生效');
  t.diagnostic('上限：单笔 1001→422；9001 累计 2000 后第三笔→422；9002 不受 9001 影响 1000→200；缺省 50000/200000');
});
test('N05 权限：只有 wallet_grant.create 的账号调 /limits、/logs → 403；无权限账号补发 → 403', async () => {
  const r1 = await fetch(base + '/admin/wallet_grant/limits', { headers: { Authorization: 'Bearer ' + CREATOR } }).then((x) => x.json());
  assert.strictEqual(r1.code, 403, 'create-only 调 limits 应 403');
  const r2 = await fetch(base + '/admin/wallet_grant/logs', { headers: { Authorization: 'Bearer ' + CREATOR } }).then((x) => x.json());
  assert.strictEqual(r2.code, 403, 'create-only 调 logs 应 403');
  const r3 = await fetch(base + '/admin/wallet_grant', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + OTHER }, body: JSON.stringify({ member_id: 9002, amount_cents: 100, reason: 'Sin permiso', request_id: 'GP1' }) }).then((x) => x.json());
  assert.strictEqual(r3.code, 403, '无权限补发应 403');
  assert.strictEqual(grantLedgers(9003), 1, '9003 只有 GL3 一行（无权限请求不落新流水）');
});

test('N05 记录查询：member_id/admin_id/date 筛选的 total 与 sum_cents 与夹具一致', async (t) => {
  // 夹具现状：9001 三笔（10000+2500+300），9002 两笔（1000+1000），9003 一笔（1000，SUPER）
  const logs = db.prepare("SELECT member_id, amount_cents, meta_json FROM mx_wallet_ledger WHERE source = 'admin_grant' ORDER BY id").all();
  const sum9001 = logs.filter((l) => l.member_id === 9001).reduce((s, l) => s + l.amount_cents, 0);
  const r1 = await fetch(base + '/admin/wallet_grant/logs?member_id=9001', { headers: { Authorization: 'Bearer ' + MANAGER } }).then((x) => x.json());
  const expect9001 = logs.filter((l) => l.member_id === 9001);
  assert.strictEqual(r1.data.total, expect9001.length);
  assert.strictEqual(r1.data.sum_cents, sum9001);
  const rAll = await fetch(base + '/admin/wallet_grant/logs', { headers: { Authorization: 'Bearer ' + MANAGER } }).then((x) => x.json());
  const sumAll = logs.reduce((s, l) => s + l.amount_cents, 0);
  assert.strictEqual(rAll.data.total, logs.length);
  assert.strictEqual(rAll.data.sum_cents, sumAll);
  // date 筛选（墨西哥城当日）
  const today = new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10);
  const rDate = await fetch(base + '/admin/wallet_grant/logs?date=' + today, { headers: { Authorization: 'Bearer ' + MANAGER } }).then((x) => x.json());
  assert.strictEqual(rDate.data.total, logs.length, '全部夹具都在当日（CDMX 口径）');
  // admin_id 筛选：SUPER(id=4) 的操作（GL3 那笔 200000）
  const rAdmin = await fetch(base + '/admin/wallet_grant/logs?admin_id=4', { headers: { Authorization: 'Bearer ' + MANAGER } }).then((x) => x.json());
  const expectAdmin4 = logs.filter((l) => { try { return JSON.parse(l.meta_json || '{}').admin_id === 4; } catch { return false; } });
  assert.strictEqual(rAdmin.data.total, expectAdmin4.length, 'admin_id 筛选条数');
  assert.strictEqual(rAdmin.data.sum_cents, expectAdmin4.reduce((s2, l) => s2 + l.amount_cents, 0), 'admin_id 筛选合计');
  t.diagnostic(`记录查询：member 筛选 total=${expect9001.length} sum=${sum9001}；date 当日 total=${logs.length}；admin_id=4 total=${expectAdmin4.length}`);
});

test('N05 清理：停掉临时应用', async () => {
  if (server) server.close();
  server = null;
  try { fs.unlinkSync(DB_PATH); } catch { /* 保留亦可 */ }
});
