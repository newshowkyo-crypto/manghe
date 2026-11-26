/**
 * N04 回归网：原商城资金类与履约类接口关停（G-11；红线 1）
 * ——44 条退役路径 → 410 且不改数据；两个攻击场景（会员自审售后、会员自填发货）被 410 拦死；
 *    保留面（confirm_deliver / confirm_receipt / 仓库查询 / my_orders / goods / fair / 回购 / 领码 / 发货）行为不变。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { RETIRED_ROUTES, startApp, stopApp, signMember, signAdmin, snapshotDb, request } = require('./helpers/retired-routes');

const DB_PATH = path.resolve(__dirname, 'fixtures', 'retired-n04.db');
process.env.JWT_SECRET = 'retired-routes-test-secret';

let handle = null;
let memberToken = null;
let member2Token = null;

test('N04 支架：还原挂载并在临时端口起应用', async () => {
  handle = await startApp({ dbPath: DB_PATH });
  const db = handle.db;
  db.prepare(`INSERT INTO member (id, mobile, password, balance_mx, prize_cash, status, currency_code) VALUES (9002, '18800000002', 'x', 0, 0, 1, 'MXN')`).run();
  db.prepare(`INSERT INTO goods (id, name, price, stock, status) VALUES (10000, 'Premio F', 200, 5, 1)`).run();
  db.prepare(`INSERT INTO goods (id, name, price, stock, status, msrp_mx) VALUES (10001, 'Premio G', 200, 5, 1, 20000)`).run();
  memberToken = signMember(9001, process.env.JWT_SECRET);
  member2Token = signMember(9002, process.env.JWT_SECRET);
  assert.ok(handle.url.startsWith('http://127.0.0.1:'));
});

test('N04 退役路径：44 条全部 410 且整库快照不变', async (t) => {
  assert.strictEqual(RETIRED_ROUTES.N04.length, 44, 'N04 清单恰为 44 条');
  const db = handle.db;
  const lines = [];
  for (const { method, path: p } of RETIRED_ROUTES.N04) {
    const before = snapshotDb(db);
    const r = await request(method, handle.url + p, { token: memberToken, body: method === 'POST' ? { id: 1, prize_id: 1, aftersale_id: 1, payload: {}, signature: 'x' } : undefined });
    const after = snapshotDb(db);
    assert.strictEqual(r.body && r.body.code, 410, `${method} ${p} 业务码应为 410，实际 ${r.body && r.body.code} ${r.body && r.body.msg}`);
    assert.ok(String(r.body.msg || '').startsWith('ERR_FEATURE_RETIRED'), `${method} ${p} msg 应以 ERR_FEATURE_RETIRED 开头`);
    assert.strictEqual(before, after, `${method} ${p} 不得改动数据库`);
    lines.push(`${method} ${p} -> ${r.body.code}`);
  }
  t.diagnostic('退役路径（44 行）:\n' + lines.join('\n'));
});

test('N04 攻击场景：会员对他人售后单自审 / 对自己的订单自填发货 → 410 且数据不变', async () => {
  const db = handle.db;
  // 夹具：另一会员的商城订单与售后单
  db.prepare(`INSERT INTO goods_order (id, order_no, member_id, goods_id, qty, price, total, status) VALUES (1, 'GO1', 9002, 10000, 1, 9900, 9900, 1)`).run();
  db.prepare(`INSERT INTO goods_order_aftersale (id, order_id, order_no, member_id, type, reason, status) VALUES (1, 1, 'GO1', 9002, 'refund', 'danificado', 0)`).run();
  const before = { go: db.prepare('SELECT * FROM goods_order').all(), ga: db.prepare('SELECT * FROM goods_order_aftersale').all(), ml: db.prepare('SELECT COUNT(*) c FROM money_log').get().c, m: db.prepare('SELECT balance, freeze_balance FROM member WHERE id = 9002').get() };
  // 会员 9001 对他人（9002）的售后单审批
  const r1 = await request('POST', handle.url + '/api/order/aftersale/review', { token: memberToken, body: { aftersale_id: 1, approve: true, note: 'auto' } });
  assert.strictEqual(r1.body && r1.body.code, 410, '会员自审售后应 410，实际 ' + JSON.stringify(r1.body).slice(0, 100));
  // 会员 9001 对自己的订单自填发货
  const r2 = await request('POST', handle.url + '/api/order/ship/GO1', { token: memberToken, body: { tracking_no: 'SELF-TRACK-1' } });
  assert.strictEqual(r2.body && r2.body.code, 410, '会员自填发货应 410');
  const after = { go: db.prepare('SELECT * FROM goods_order').all(), ga: db.prepare('SELECT * FROM goods_order_aftersale').all(), ml: db.prepare('SELECT COUNT(*) c FROM money_log').get().c, m: db.prepare('SELECT balance, freeze_balance FROM member WHERE id = 9002').get() };
  assert.deepStrictEqual(after, before, 'goods_order* / money_log / member 不得变化');
});

test('N04 保留面：仓库查询、确认收货（2→4）、my_orders、goods、fair、回购、领码、发货请求照常', async () => {
  const db = handle.db;
  // 奖品夹具（status=2 发货中）→ confirm_deliver 2→4；confirm_receipt（prize_record 前缀）同一处理器
  db.prepare(`INSERT INTO prize_record (id, order_no, member_id, box_id, goods_id, goods_name, prize_value, status, value_basis) VALUES (50, 'OP50', 9001, 8001, 10000, 'Premio Q', 20000, 2, 20000)`).run();
  const r1 = await request('GET', handle.url + '/api/order/get_prize_record?page=1&limit=20', { token: memberToken });
  assert.strictEqual(r1.body && r1.body.code, 200, 'get_prize_record 应 200');
  const r2 = await request('GET', handle.url + '/api/order/get_prize_detail?prize_id=50', { token: memberToken });
  assert.strictEqual(r2.body && r2.body.code, 200, 'get_prize_detail 应 200');
  const r3 = await request('GET', handle.url + '/api/prize_record/get_prize_records?page=1', { token: memberToken });
  assert.strictEqual(r3.body && r3.body.code, 200, 'get_prize_records 应 200');
  const r4 = await request('GET', handle.url + '/api/order/my_orders?page=1', { token: memberToken });
  assert.strictEqual(r4.body && r4.body.code, 200, 'my_orders 应 200');
  const r5 = await request('GET', handle.url + '/api/goods/list?limit=5');
  assert.strictEqual(r5.body && r5.body.code, 200, 'goods/list 应 200（游客）');
  const r6 = await request('GET', handle.url + '/api/goods/categories');
  assert.strictEqual(r6.body && r6.body.code, 200, 'goods/categories 应 200（游客）');
  const r7 = await request('GET', handle.url + '/api/goods/detail/10000');
  assert.strictEqual(r7.body && r7.body.code, 200, 'goods/detail 应 200（游客）');
  const r8 = await request('GET', handle.url + '/api/fair/list');
  assert.strictEqual(r8.body && r8.body.code, 200, 'fair/list 应 200（游客）');
  // confirm_deliver：奖品 50 状态 2 → 4
  const r9 = await request('POST', handle.url + '/api/order/confirm_deliver', { token: memberToken, body: { prize_id: 50 } });
  assert.strictEqual(r9.body && r9.body.code, 200, 'confirm_deliver 应 200：' + JSON.stringify(r9.body).slice(0, 100));
  assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = 50').get().status, 4, '奖品 2→4');
  // confirm_receipt（prize_record 前缀，同一处理器）——再造一件 status=2 的奖品
  db.prepare(`INSERT INTO prize_record (id, order_no, member_id, box_id, goods_id, goods_name, prize_value, status, value_basis) VALUES (51, 'OP51', 9001, 8001, 10000, 'Premio R', 20000, 2, 20000)`).run();
  const r10 = await request('POST', handle.url + '/api/prize_record/confirm_receipt', { token: memberToken, body: { prize_id: 51 } });
  assert.strictEqual(r10.body && r10.body.code, 200, 'confirm_receipt 应 200');
  assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = 51').get().status, 4, '奖品 51 2→4');
  // 发货请求与领码入口存在（发货走 MX 建单需要地址夹具，这里只断言入口不是 410/404）
  db.prepare(`INSERT INTO prize_record (id, order_no, member_id, box_id, goods_id, goods_name, prize_value, status, value_basis) VALUES (52, 'OP52', 9001, 8001, 10001, 'Premio S', 20000, 0, 20000)`).run();
  const r11 = await request('POST', handle.url + '/api/prize/shipping_request', { token: memberToken, body: { user_goods_id: 52, address_id: 1 } });
  assert.ok(r11.body && ![404, 410].includes(r11.body.code), 'shipping_request 入口应存活（校验类拒绝可接受）：' + JSON.stringify(r11.body).slice(0, 80));
  const r12 = await request('POST', handle.url + '/api/prize/redeem_digital', { token: memberToken, body: { user_goods_id: 52 } });
  assert.ok(r12.body && ![404, 410].includes(r12.body.code), 'redeem_digital 入口应存活');
  const r13 = await request('POST', handle.url + '/api/recycle', { token: memberToken, body: { items: [{ user_goods_id: 52 }] } });
  assert.ok(r13.body && ![404, 410].includes(r13.body.code), 'recycle 入口应存活');
});

test('N04 清理：停掉临时应用', async () => {
  await stopApp(handle);
  handle = null;
  try { fs.unlinkSync(DB_PATH); } catch { /* 保留亦可 */ }
});
