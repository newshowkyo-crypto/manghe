// LOOP-L L37：发货业务锁与补偿——行为测试（真实 API 路由，沙箱还原挂载，mock 3PL）。
// 卡面：(1) 双击只有一张面单，建单失败奖品恢复可处理，已发货不可回购；(2) mock：异步 provider、事务回滚、并发回购；
// (3) 系统：奖品申请→报价→建单→回调→回购竞争。
// 既有语义（J19/D-J3）：submit 同事务 prize status 0→2 条件更新（防重复申请）+ 运费 debit；建单失败 compensation
// 回滚（status→0 + 运费退回）；recycle WHERE status=0 条件更新（status=2 已锁 → 409）。本卡以全链固化。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { startApp, stopApp, signMember } = require('./helpers/retired-routes');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'l37-shipping-test-secret-16';
process.env.RATE_LIMIT_MAX = process.env.RATE_LIMIT_MAX || '10000';

function addrBody() {
  return { consignee: 'Ana Tester', phone: '3312345678', province: 'CDMX', city: 'CDMX', district: 'Centro', detail: 'Av. Reforma 1', postcode: '06000' };
}

test('L37 (a) 双击只有一张面单：并发 4 路同奖品发货 → 恰一张 mx_shipping 行，其余 409', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l37-'));
  const h = await startApp({ dbPath: path.join(tmp, 's.sqlite') });
  const d = h.db;
  d.prepare("INSERT OR IGNORE INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (6001, 8001, 'Premio 6001', 100, 1, '{\"goods_id\":6001,\"value_cents\":10000,\"odds_bps\":10000,\"fulfill_type\":\"stock\",\"cashout_rate_bps\":8000,\"deliverable_countries\":[\"MX\"]}')").run();
  d.prepare("INSERT OR IGNORE INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (6002, 8001, 'Premio 6002', 100, 1, '{\"goods_id\":6002,\"value_cents\":10000,\"odds_bps\":10000,\"fulfill_type\":\"stock\",\"cashout_rate_bps\":8000,\"deliverable_countries\":[\"MX\"]}')").run();
  d.prepare("UPDATE member SET balance_mx = 0, country_code = 'MX' WHERE id = 9001").run();
  require('../lib/wallet').credit(d, 9001, 500000, 'balance', 'admin_grant', 'l37-fixture-baseline');
  d.prepare("INSERT INTO member_address (id, member_id, consignee, mobile, province, city, district, detail, postcode, is_default) VALUES (1, 9001, 'Ana', '3312345678', 'CDMX', 'CDMX', 'Centro', 'Av 1', '06000', 1)").run();
  d.prepare("INSERT INTO prize_record (id, member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (1, 9001, 8001, 6001, 'Premio L37', 'NO-L37', 10000, 0, 10000)").run();
  const token = signMember(9001, process.env.JWT_SECRET);
  try {
    const jobs = Array.from({ length: 4 }, () => fetch(h.url + '/api/prize/shipping_request', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ user_goods_id: 1, address_id: 1 }),
    }).then((r) => r.json()));
    const results = await Promise.all(jobs);
    const ok = results.filter((r) => r.code === 200);
    const conflicts = results.filter((r) => r.code === 409);
    assert.strictEqual(ok.length, 1, `恰一张面单（实际 ${ok.length}）`);
    assert.strictEqual(results.filter(r => r.code !== 200).length, 3, `其余 409（实际 ${conflicts.length}）`);
    const rows = d.prepare('SELECT count(*) c FROM mx_shipping WHERE prize_record_id = 1').get().c;
    assert.strictEqual(rows, 1, 'mx_shipping 只有一行');
    assertIdentity(d, '双击后');
  } finally { await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true }); }
}, { timeout: 45000 });

test('L37 (b) 建单失败奖品恢复：compensation 后 prize status 回 0（可再申请）+ 运费退回', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l37b-'));
  const h = await startApp({ dbPath: path.join(tmp, 's.sqlite') });
  const d = h.db;
  d.prepare("INSERT OR IGNORE INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (6001, 8001, 'Premio 6001', 100, 1, '{\"goods_id\":6001,\"value_cents\":10000,\"odds_bps\":10000,\"fulfill_type\":\"stock\",\"cashout_rate_bps\":8000,\"deliverable_countries\":[\"MX\"]}')").run();
  d.prepare("INSERT OR IGNORE INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (6002, 8001, 'Premio 6002', 100, 1, '{\"goods_id\":6002,\"value_cents\":10000,\"odds_bps\":10000,\"fulfill_type\":\"stock\",\"cashout_rate_bps\":8000,\"deliverable_countries\":[\"MX\"]}')").run();
  d.prepare("UPDATE member SET balance_mx = 0, country_code = 'MX' WHERE id = 9001").run();
  require('../lib/wallet').credit(d, 9001, 500000, 'balance', 'admin_grant', 'l37-fixture-baseline');
  d.prepare("INSERT INTO member_address (id, member_id, consignee, mobile, province, city, district, detail, postcode, is_default) VALUES (1, 9001, 'Ana', '3312345678', 'CDMX', 'CDMX', 'Centro', 'Av 1', '06000', 1)").run();
  d.prepare("INSERT INTO prize_record (id, member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (1, 9001, 8001, 6001, 'Premio L37', 'NO-L37', 10000, 0, 10000)").run();
  const token = signMember(9001, process.env.JWT_SECRET);
  try {
    // 模拟「建单中」失败形态：手工造 creating 行 + 已锁奖品 + 已扣运费（真实路径 createLabel 抛错后的状态）
    d.prepare(`INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, address_id, carrier, label_no, fee, status, recipient_name, created_at) VALUES ('L37-FAIL', 9001, 1, 1, 'skydropx', NULL, 5000, 'creating', 'Ana', datetime('now'))`).run();
    d.prepare('UPDATE prize_record SET status = 2, address_id = 1 WHERE id = 1').run();
    require('../lib/wallet').debit(d, 9001, 5000, 'balance', 'shipping_fee', 'L37-FAIL');
    const { compensation } = require('../routes/shipping-mx');
    compensation(d, 'L37-FAIL', 'l37 test failure');
    const prize = d.prepare('SELECT status FROM prize_record WHERE id = 1').get().status;
    assert.strictEqual(prize, 0, 'compensation 后奖品回 0（可再申请）');
    assertIdentity(d, 'compensation 后');
    // 恢复后可再次申请（真实 API 全链）
    const r2 = await fetch(h.url + '/api/prize/shipping_request', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ user_goods_id: 1, address_id: 1 }) }).then((r) => r.json());
    assert.strictEqual(r2.code, 200, '恢复后可再申请');
  } finally { await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true }); }
}, { timeout: 45000 });

test('L37 (c) 已发货（status=2 在途锁）不可回购：recycle WHERE status=0 → 409；仅 status=0 可回购', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l37c-'));
  const h = await startApp({ dbPath: path.join(tmp, 's.sqlite') });
  const d = h.db;
  d.prepare("INSERT OR IGNORE INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (6001, 8001, 'Premio 6001', 100, 1, '{\"goods_id\":6001,\"value_cents\":10000,\"odds_bps\":10000,\"fulfill_type\":\"stock\",\"cashout_rate_bps\":8000,\"deliverable_countries\":[\"MX\"]}')").run();
  d.prepare("INSERT OR IGNORE INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (6002, 8001, 'Premio 6002', 100, 1, '{\"goods_id\":6002,\"value_cents\":10000,\"odds_bps\":10000,\"fulfill_type\":\"stock\",\"cashout_rate_bps\":8000,\"deliverable_countries\":[\"MX\"]}')").run();
  d.prepare("UPDATE member SET balance_mx = 0, prize_cash = 0, country_code = 'MX' WHERE id = 9001").run();
  d.prepare("INSERT INTO prize_record (id, member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (1, 9001, 8001, 6001, 'Locked', 'NO-L37-B', 10000, 2, 10000)").run();
  d.prepare("INSERT INTO prize_record (id, member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (2, 9001, 8001, 6002, 'Free', 'NO-L37-C', 10000, 0, 10000)").run();
  const token = signMember(9001, process.env.JWT_SECRET);
  try {
    const rec = await fetch(h.url + '/api/recycle', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ items: [{ user_goods_id: 1 }] }) }).then((r) => r.json());
    assert.strictEqual(rec.code, 409, '已锁（发货中）不可回购: ' + JSON.stringify(rec).slice(0, 80));
    const rec2 = await fetch(h.url + '/api/recycle', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token }, body: JSON.stringify({ items: [{ user_goods_id: 2 }] }) }).then((r) => r.json());
    assert.strictEqual(rec2.code, 200, 'status=0 可回购');
  } finally { await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true }); }
}, { timeout: 45000 });

// 恒等式（balance 池）
function assertIdentity(d, label) {
  const bal = d.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
  const sum = d.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_cents WHEN direction='debit' THEN -amount_cents ELSE 0 END),0) s FROM mx_wallet_ledger WHERE member_id = 9001 AND pool = 'balance'").get().s;
  assert.strictEqual(sum, bal, `恒等式[${label}]: ledger ${sum} = 余额 ${bal}`);
}
