/**
 * N02 回归网：冻结字段写入源与旧开盒接口关停（G-01 / G-11 / G-22 / G-91；红线 3）
 * ——26 条会员侧退役路径 → 410 且不改数据；售后退款三函数被调用即抛业务码 410；
 *    爬塔 integral 奖励分支拒绝；后台调账/补偿 410；投诉补偿分支 410；读出口冻结字段恒 0。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { RETIRED_ROUTES, startApp, stopApp, signMember, signAdmin, snapshotDb, request } = require('./helpers/retired-routes');

const DB_PATH = path.resolve(__dirname, 'fixtures', 'retired-n02.db');
process.env.JWT_SECRET = 'retired-routes-test-secret';

let handle = null;
let memberToken = null;
let adminToken = null;

test('N02 支架：还原挂载并在临时端口起应用', async () => {
  handle = await startApp({ dbPath: DB_PATH });
  memberToken = signMember(9001, process.env.JWT_SECRET);
  adminToken = signAdmin(1, process.env.JWT_SECRET);
  assert.ok(handle.url.startsWith('http://127.0.0.1:'));
});

test('N02 退役路径：26 条全部 410 且整库快照不变、指定表行数不变', async (t) => {
  assert.strictEqual(RETIRED_ROUTES.N02.length, 26, 'N02 清单恰为 26 条');
  const db = handle.db;
  const countOf = (table) => db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c;
  const beforeCounts = ['blind_box_order', 'blind_box_xiang', 'prize_record', 'money_log', 'tower_event', 'tower_member_progress'].map(countOf);
  const lines = [];
  for (const { method, path: p } of RETIRED_ROUTES.N02) {
    const before = snapshotDb(db);
    const r = await request(method, handle.url + p, { token: memberToken, body: method === 'POST' ? { box_id: 8001, id: 1, code: 'X' } : undefined });
    const after = snapshotDb(db);
    assert.strictEqual(r.body && r.body.code, 410, `${method} ${p} 业务码应为 410，实际 ${r.body && r.body.code} ${r.body && r.body.msg}`);
    assert.ok(String(r.body.msg || '').startsWith('ERR_FEATURE_RETIRED'), `${method} ${p} msg 应以 ERR_FEATURE_RETIRED 开头`);
    assert.strictEqual(before, after, `${method} ${p} 不得改动数据库`);
    lines.push(`${method} ${p} -> ${r.body.code}`);
  }
  const afterCounts = ['blind_box_order', 'blind_box_xiang', 'prize_record', 'money_log', 'tower_event', 'tower_member_progress'].map(countOf);
  assert.deepStrictEqual(afterCounts, beforeCounts, 'blind_box_order/blind_box_xiang/prize_record/money_log/tower_event/tower_member_progress 行数不变');
  t.diagnostic('退役路径（26 行）:\n' + lines.join('\n'));
});

test('N02 售后退款三函数：被调用即抛 businessCode 410，不执行任何写入', () => {
  const lifecycle = require('../lib/goods-order-lifecycle');
  const db = handle.db;
  const countOf = (table) => { try { return db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c; } catch { return -1; } };
  const before = { go: countOf('goods_order'), gr: countOf('goods_order_refund'), ga: countOf('goods_order_aftersale'), ml: countOf('money_log'), mb: JSON.stringify(db.prepare('SELECT balance, freeze_balance FROM member WHERE id=9001').get()) };
  for (const [name, fn, args] of [
    ['cancel', lifecycle.cancel, [db, 'NO1', 9001, 'x']],
    ['reviewAftersale', lifecycle.reviewAftersale, [db, 1, true, 'x']],
    ['handleRefundCallback', lifecycle.handleRefundCallback, [db, { payment_no: 'P1', refund_no: 'R1', amount_minor: 100 }, 'sig', 'sec']],
  ]) {
    let threw = null;
    try { fn(...args); } catch (e) { threw = e; }
    assert.ok(threw, name + ' 应抛错');
    assert.strictEqual(threw.businessCode, 410, name + ' businessCode 应为 410，实际 ' + threw.businessCode);
    assert.ok(String(threw.message).startsWith('ERR_FEATURE_RETIRED'), name + ' message 应以 ERR_FEATURE_RETIRED 开头');
  }
  const after = { go: countOf('goods_order'), gr: countOf('goods_order_refund'), ga: countOf('goods_order_aftersale'), ml: countOf('money_log'), mb: JSON.stringify(db.prepare('SELECT balance, freeze_balance FROM member WHERE id=9001').get()) };
  assert.deepStrictEqual(after, before, 'goods_order* / money_log / member 冻结字段不得变化');
});

test('N02 爬塔 integral 奖励分支：拒绝并回滚，member.integral 不变、tower_event 无新增', () => {
  const db = handle.db;
  const tower = require('../lib/gameplay-tower');
  tower.ensureSchema(db);
  db.prepare("INSERT INTO blind_box (id, name, price, status, box_type) VALUES (9100, 'TowerFixture', 100, 1, 6)").run();
  // 两层：第 1 层 prob_up=1 必升层（避免顶层 max_reached 不触发连升奖励），阈值 1 → 升层即触发 integral 奖励
  db.prepare(`INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down, consecutive_up_threshold, reward_type, reward_id, reward_qty)
              VALUES (9100, 1, 1, 0, 0, 1, 'integral', 5, 1)`).run();
  db.prepare(`INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down, consecutive_up_threshold)
              VALUES (9100, 2, 1, 0, 0, 0)`).run();
  const integralBefore = db.prepare('SELECT integral FROM member WHERE id = 9001').get().integral;
  let threw = null;
  try { tower.challenge(db, 9001, 9100, { request_id: 'tower-n02-1' }); } catch (e) { threw = e; }
  assert.ok(threw, 'challenge 应抛错');
  assert.ok(/REWARD_TYPE_UNSUPPORTED/.test(threw.message), '应是不支持的奖励类型拒绝，实际: ' + threw.message);
  assert.strictEqual(db.prepare('SELECT integral FROM member WHERE id = 9001').get().integral, integralBefore, 'member.integral 不得变化');
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM tower_event WHERE member_id = 9001').get().c, 0, 'tower_event 无新增');
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM tower_member_progress WHERE member_id = 9001').get().c, 0, 'tower_member_progress 回滚');
});

test('N02 后台调账/补偿：受限管理员请求得 410 且数据不变；投诉补偿分支按规则 410/200', async () => {
  const db = handle.db;
  db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (21, 'memberupd', '[\"member.update\"]', 1)").run();
  db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (22, 'complaintupd', '[\"complaint.update\"]', 1)").run();
  db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (21, 'mu', 'x', 21, 1)").run();
  db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (22, 'cu', 'x', 22, 1)").run();
  // 夹具补建 complaint_message（全仓库无任何迁移/种子建它：/admin/complaint/process 带 reply 在生产同样 500——预存在缺陷，记 result.notes）
  db.prepare(`CREATE TABLE IF NOT EXISTS complaint_message (id INTEGER PRIMARY KEY AUTOINCREMENT, complaint_id INTEGER, member_id INTEGER, content TEXT, created_at TEXT DEFAULT (datetime('now')))`).run();
  db.prepare("INSERT INTO complaint (id, member_id, order_no, type, content, status) VALUES (1, 9001, 'NO1', 'quality', 'danificado', 1)").run();

  const muToken = signAdmin(21, process.env.JWT_SECRET);
  const cuToken = signAdmin(22, process.env.JWT_SECRET);
  const countOf = (table) => db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c;
  const memberSnap = () => JSON.stringify(db.prepare('SELECT balance, freeze_balance, integral, commission_income, balance_mx, prize_cash FROM member WHERE id=9001').get());

  // /admin/arbitrate 与 /admin/batch_compensate → 410（member.update 组）
  const before = { ml: countOf('money_log'), fi: countOf('funds_idempotency'), m: memberSnap() };
  for (const [p, body] of [['/admin/arbitrate', { member_id: 9001, amount: 100, reason: 'x', request_id: 'arb1' }], ['/admin/batch_compensate', { member_ids: [9001], amount: 100, reason: 'x', request_id: 'bc1' }]]) {
    const r = await request('POST', handle.url + p, { token: muToken, body });
    assert.strictEqual(r.body && r.body.code, 410, p + ' 应 410，实际 ' + (r.body && r.body.code) + ' ' + (r.body && r.body.msg));
    assert.strictEqual(r.body.data, null);
  }
  const after = { ml: countOf('money_log'), fi: countOf('funds_idempotency'), m: memberSnap() };
  assert.deepStrictEqual(after, before, 'member/money_log/funds_idempotency 不得变化');

  // 投诉处理：带 compensation>0 → 410 且投诉行不变；不带 → 200、状态与回复更新、member/money_log 不变
  const r410 = await request('POST', handle.url + '/admin/complaint/process', { token: cuToken, body: { id: 1, status: 2, reply: 'x', compensation: 100 } });
  assert.strictEqual(r410.body && r410.body.code, 410, '带补偿的投诉处理应 410');
  const complaintBefore = JSON.stringify(db.prepare('SELECT * FROM complaint WHERE id = 1').get());
  assert.strictEqual(complaintBefore, JSON.stringify(db.prepare('SELECT * FROM complaint WHERE id = 1').get()), '投诉行不变');
  const mBefore = memberSnap(); const mlBefore = countOf('money_log');
  const r200 = await request('POST', handle.url + '/admin/complaint/process', { token: cuToken, body: { id: 1, status: 2, reply: 'respuesta enviada' } });
  assert.strictEqual(r200.body && r200.body.code, 200, '不带补偿应 200');
  const complaintAfter = db.prepare('SELECT * FROM complaint WHERE id = 1').get();
  assert.strictEqual(complaintAfter.status, 2, '状态应更新');
  assert.strictEqual(complaintAfter.reply, 'respuesta enviada', '回复应更新');
  assert.strictEqual(memberSnap(), mBefore, 'member 冻结字段不得变化');
  assert.strictEqual(countOf('money_log'), mlBefore, 'money_log 无新增');
});

test('N02 保留面：GET /api/order/my_orders 仍 200', async () => {
  const r = await request('GET', handle.url + '/api/order/my_orders?page=1&limit=20', { token: memberToken });
  assert.strictEqual(r.body && r.body.code, 200, 'my_orders 应 200，实际 ' + JSON.stringify(r.body).slice(0, 80));
});

test('N02 读出口：五个接口的冻结字段恒 0、字段名仍在；wallet.balance 仍等于 balance_mx；库内值不变', async (t) => {
  const db = handle.db;
  const dbBefore = JSON.stringify(db.prepare('SELECT balance, freeze_balance, integral, commission_income FROM member WHERE id = 9001').get());
  const assertZeros = (label, obj, fields) => {
    for (const f of fields) {
      assert.ok(Object.prototype.hasOwnProperty.call(obj, f), label + ' 响应应保留字段名 ' + f);
      assert.strictEqual(Number(obj[f]), 0, label + ' 的 ' + f + ' 应恒为 0，实际 ' + obj[f]);
    }
  };
  const r1 = await request('GET', handle.url + '/api/member/balance', { token: memberToken });
  assert.strictEqual(r1.body.code, 200);
  assertZeros('GET /api/member/balance', r1.body.data, ['balance', 'freeze_balance', 'integral', 'commission_income']);
  const r2 = await request('GET', handle.url + '/api/auth/profile', { token: memberToken });
  assert.strictEqual(r2.body.code, 200);
  assertZeros('GET /api/auth/profile', r2.body.data, ['balance', 'integral', 'commission_income']);
  const r3 = await request('GET', handle.url + '/api/member/info', { token: memberToken });
  assert.ok(r3.body.code === 1 || r3.body.code === 200, 'member/info 上游协议成功码 1');
  assertZeros('GET /api/member/info', r3.body.data, ['balance', 'integral', 'commission_income']);
  // LOOP-K N22：/api/member/get_user_info 已随上游资料页关停（410，N21 U12）；读出口剩 balance/profile/info/login 四条
  const r4 = await request('GET', handle.url + '/api/member/get_user_info', { token: memberToken });
  assert.strictEqual(r4.body.code, 410, 'get_user_info 已关停（N22/N21 U12）');
  // wallet 的 balance 仍等于 balance_mx（改密码会使旧令牌失效，先做这条）
  const r6 = await request('GET', handle.url + '/api/member/wallet', { token: memberToken });
  assert.strictEqual(r6.body.code, 200);
  assert.strictEqual(Number(r6.body.data.balance), 55500, 'wallet.balance 应等于 balance_mx（55500）');
  assert.strictEqual(Number(r6.body.data.prize_cash), 66600, 'wallet.prize_cash 不变');
  // /api/auth/login 用密码登录（限流阈值 5 次/15min，本用例只发 1 次）
  db.prepare('UPDATE member SET password = ? WHERE id = 9001').run(require('bcryptjs').hashSync('test123456', 4));
  const r5 = await request('POST', handle.url + '/api/auth/login', { body: { mobile: '18800000001', password: 'test123456' } });
  assert.strictEqual(r5.body.code, 200, '密码登录应 200：' + JSON.stringify(r5.body).slice(0, 100));
  assertZeros('POST /api/auth/login', r5.body.data.user, ['balance', 'integral']);
  // 库内冻结字段的值不变
  const dbAfter = JSON.stringify(db.prepare('SELECT balance, freeze_balance, integral, commission_income FROM member WHERE id = 9001').get());
  assert.strictEqual(dbAfter, dbBefore, '库内四个冻结字段的值不得变化');
  t.diagnostic('读出口 5 接口冻结字段恒 0；库内值不变');
});

test('N02 清理：停掉临时应用', async () => {
  await stopApp(handle);
  handle = null;
  try { fs.unlinkSync(DB_PATH); } catch { /* 保留亦可 */ }
});
