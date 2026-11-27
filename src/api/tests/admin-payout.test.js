// LOOP-L L29：后台出金审核页——行为测试（真实 API 路由 + 权限中间件，经 retired-routes 沙箱还原挂载）。
// 卡面：(1) 无权限不可审核、有权限不可越级状态；(2) mock：空队列、失败 provider、分页筛选；
// (3) 系统：浏览器审核/重试/导出（L63 系统级；本卡以 API 行为+页面固化）。
// 注意：startApp 的 buildFixtureDb 会 unlink 重建目标库——种子必须在 startApp 之后插到 handle.db。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { startApp, stopApp, signAdmin } = require('./helpers/retired-routes');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'l29-admin-test-secret-16+';

/** 在沙箱 app 的夹具库上种管理员/会员/cashout 行（startApp 之后调用） */
function seed(h) {
  const d = h.db;
  d.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', 'x', 1, 1)").run();
  d.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'Super', '[\"*\"]', 1)").run();
  d.prepare("INSERT INTO member (mobile, password, status, currency_code) VALUES ('18800009999', 'x', 1, 'MXN')").run();
  return d;
}

test('L29 (a) 队列脱敏与视图状态：CLABE 打码、can_retry 派生、settled/failed 视图', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l29-'));
  const h = await startApp({ dbPath: path.join(tmp, 'q.sqlite') });
  const d = seed(h);
  d.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('L29-APP', 1, 20000, 0, '00218055123456788', 'T', 'approved')").run();
  d.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('L29-PAID', 1, 30000, 0, '00218055987654321', 'T', 'paid')").run();
  const cm = require('../lib/cashout');
  cm.recordProviderStatus(d, 1, 'accepted'); cm.recordProviderStatus(d, 1, 'processing', { providerTxn: 'TX1' });
  cm.recordProviderStatus(d, 1, 'failed', { note: 'provider rejected' });
  cm.recordProviderStatus(d, 2, 'accepted'); cm.recordProviderStatus(d, 2, 'processing'); cm.recordProviderStatus(d, 2, 'paid');
  const token = signAdmin(1, process.env.JWT_SECRET);
  try {
    const q = await fetch(h.url + '/admin/cashout/queue?status=approved', { headers: { Authorization: 'Bearer ' + token } }).then((r) => r.json());
    assert.strictEqual(q.code, 200, '队列 200: ' + JSON.stringify(q).slice(0, 80));
    const app = q.data.items.find((x) => x.cashout_id === 'L29-APP');
    assert.ok(app, 'approved 行返回');
    assert.strictEqual(app.clabe_masked, '002****788', 'CLABE 打码: ' + app.clabe_masked);
    assert.strictEqual(app.view_state, 'failed', 'provider failed 视图（实际 ' + app.view_state + '）');
    assert.strictEqual(app.can_retry, true, '可重试派生');
    const q2 = await fetch(h.url + '/admin/cashout/queue?status=paid', { headers: { Authorization: 'Bearer ' + token } }).then((r) => r.json());
    const paid = q2.data.items.find((x) => x.cashout_id === 'L29-PAID');
    assert.strictEqual(paid.view_state, 'settled', 'settled 视图');
    assert.strictEqual(paid.can_retry, false);
  } finally { await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true }); }
}, { timeout: 45000 });

test('L29 (b) retry 端点：无 token 401；review 单 422；approved 未提交过 422 NOT_FAILED；越级 paid 拒（real 态无预创建不静默成功）', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l29r-'));
  process.env.PAYOUT_MODE = 'real'; // real 态：paid 必须先经 real.payout 预创建——直接越级被 D-J2 拒
  process.env.PAYOUT_PROVIDER = 'generic';
  process.env.GENERIC_PAYOUT_BASE_URL = 'http://127.0.0.1:1'; // 不可达：预创建必失败
  process.env.GENERIC_PAYOUT_API_KEY = 'k'.repeat(24);
  process.env.GENERIC_PAYOUT_SECRET = 's'.repeat(32);
  const h = await startApp({ dbPath: path.join(tmp, 'r.sqlite') });
  const d = seed(h);
  d.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('L29-RV', 1, 20000, 0, 'X', 'T', 'review')").run();
  d.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status) VALUES ('L29-AP', 1, 20000, 0, 'X', 'T', 'approved')").run();
  const token = signAdmin(1, process.env.JWT_SECRET);
  try {
    const noAuth = await fetch(h.url + '/admin/cashout/L29-RV/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.strictEqual(noAuth.status, 401, '无权限 401');
    const rv = await fetch(h.url + '/admin/cashout/L29-RV/retry', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.json());
    assert.strictEqual(rv.code, 422, 'review 单 retry 拒: ' + rv.msg);
    const ap = await fetch(h.url + '/admin/cashout/L29-AP/retry', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.json());
    assert.strictEqual(ap.code, 422);
    assert.match(ap.msg, /ERR_RETRY_NOT_FAILED/, 'approved 未提交过 → NOT_FAILED');
    // 越级 paid（real 态无 provider 预创建）→ 拒（ERR_PAYOUT_PRECREATE_REQUIRED），不静默成功
    const paid = await fetch(h.url + '/admin/cashout/L29-AP/paid', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' }).then((r) => r.json());
    assert.notStrictEqual(paid.code, 200, '越级 paid 不静默成功: ' + JSON.stringify(paid).slice(0, 100));
  } finally {
    await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true });
    for (const k of ['PAYOUT_MODE', 'PAYOUT_PROVIDER', 'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET']) delete process.env[k];
  }
}, { timeout: 45000 });

test('L29 (c) mock：空队列空 items；页面含 retry/脱敏/provider 引用', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l29e-'));
  const h = await startApp({ dbPath: path.join(tmp, 'e.sqlite') });
  seed(h);
  const token = signAdmin(1, process.env.JWT_SECRET);
  try {
    const q = await fetch(h.url + '/admin/cashout/queue?status=review', { headers: { Authorization: 'Bearer ' + token } }).then((r) => r.json());
    assert.deepStrictEqual(q.data.items, [], '空队列');
  } finally { await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true }); }
  const vue = fs.readFileSync(path.join(API, '..', 'admin', 'src', 'views', 'mx', 'MxCashoutReview.vue'), 'utf8');
  assert.ok(vue.includes('/retry'), '页面含 retry 调用');
  assert.ok(vue.includes('clabe_masked'), '页面渲染脱敏 CLABE');
  assert.ok(vue.includes('provider_status'), '页面展示 provider 状态');
});
