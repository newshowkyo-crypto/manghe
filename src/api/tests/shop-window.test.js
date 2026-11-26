/**
 * N04 回归网：商店橱窗与会员开盒记录（G-10 / G-12 / G-14）
 * ——反查接口 /api/goods/boxes/:id 只认「至少出现在一个在售盒子里」的奖品；
 *    开盒记录 /api/fair/opens 只返回本人的、不含 server_seed。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');

const DB_PATH = path.resolve(__dirname, 'fixtures', 'shop-window.db');
process.env.JWT_SECRET = 'retired-routes-test-secret';

let handle = null;
let tokenA = null;

const okMx = (bps, cents, goodsId) => JSON.stringify({ odds_bps: bps, value_cents: cents, goods_id: goodsId, fulfill_type: 'digital' });

test('N04 支架 + 夹具：2 只在售盒 24 个在盒奖品、1 只下架盒、演示商品与散件、3 条开盒记录', async (t) => {
  handle = await startApp({ dbPath: DB_PATH });
  const db = handle.db;
  db.prepare(`INSERT INTO member (id, mobile, password, balance_mx, prize_cash, status, currency_code) VALUES (9002, '18800000002', 'x', 0, 0, 1, 'MXN')`).run();
  tokenA = signMember(9001, process.env.JWT_SECRET);
  // goods：id 1-3 演示商品；100-123 在盒奖品；200-201 散件（不在任何盒里）；300 只在下架盒里
  const insGoods = db.prepare('INSERT INTO goods (id, name, price, stock, status, msrp_mx) VALUES (?, ?, 200, 5, 1, 20000)');
  for (const id of [1, 2, 3]) insGoods.run(id, 'Demo ' + id);
  for (let id = 100; id <= 123; id++) insGoods.run(id, 'Premio ' + id);
  insGoods.run(200, 'Suelto 200'); insGoods.run(201, 'Suelto 201'); insGoods.run(300, 'CajaCerrada 300');
  // 在售盒：8001（12 槽）与 8002（12 槽），各槽 odds 10000/12 → Σ=10000（取整：12×833=9996+4 → 手工排）
  const insBox = db.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (?, ?, 299, 1, '{\"mx\":{\"price_cents\":29900}}')");
  insBox.run(8001, 'Caja A'); insBox.run(8002, 'Caja B');
  const offBox = db.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8003, 'Caja Cerrada', 299, 0, '{\"mx\":{\"price_cents\":29900}}')");
  offBox.run();
  const insSlot = db.prepare('INSERT INTO blind_box_goods (box_id, goods_name, rate, status, mx_meta) VALUES (?, ?, ?, 1, ?)');
  let odds = [];
  for (let i = 0; i < 12; i++) odds.push(i < 4 ? 834 : 833); // 4×834+8×833=10000
  let gid = 100;
  for (const boxId of [8001, 8002]) {
    for (const bps of odds) { insSlot.run(boxId, 'Premio ' + gid, bps, okMx(bps, 20000, gid)); gid++; }
  }
  db.prepare(`INSERT INTO blind_box_goods (box_id, goods_name, rate, status, mx_meta) VALUES (8003, 'CajaCerrada 300', 10000, 1, '${okMx(10000, 20000, 300)}')`).run();
  // 开盒记录：A 会员 2 条（box 8001 与 8002），B 会员 1 条
  const seed = db.prepare("INSERT INTO fair_seed (server_seed, seed_hash, status) VALUES ('ss', 'SHA-SEED-1', 'active')").run();
  const seedId = seed.lastInsertRowid;
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at) VALUES ('OP-A1', 9001, 8001, ?, 'cs', 1, 100, 100, '2026-11-25 10:00:00')").run(seedId);
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at) VALUES ('OP-A2', 9001, 8002, ?, 'cs', 2, 101, 111, '2026-11-26 11:00:00')").run(seedId);
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at) VALUES ('OP-B1', 9002, 8001, ?, 'cs', 1, 100, 100, '2026-11-26 12:00:00')").run(seedId);
  // prize_record（与 open_id 对齐）：A2 已回购（status 1，value_basis 20000）
  db.prepare(`INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, prize_value, status, value_basis) VALUES ('OP-A1', 9001, 8001, 100, 'Premio 100', 200, 0, 20000)`).run();
  db.prepare(`INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, prize_value, status, value_basis) VALUES ('OP-A2', 9001, 8002, 111, 'Premio 111', 200, 1, 21000)`).run();
  db.prepare(`INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, prize_value, status, value_basis) VALUES ('OP-B1', 9002, 8001, 100, 'Premio 100', 200, 0, 20000)`).run();
  t.diagnostic('夹具：24 个在盒奖品（100-123）、演示商品 1-3、散件 200/201、下架盒奖品 300、开盒记录 A×2 B×1');
});

test('N04 反查接口：24 个在盒奖品逐个 200 且 boxes 非空、odds 一致；散件/演示商品/下架盒奖品 404', async (t) => {
  const lines = [];
  for (let gid = 100; gid <= 123; gid++) {
    const r = await request('GET', handle.url + `/api/goods/boxes/${gid}`);
    assert.strictEqual(r.body && r.body.code, 200, `goods ${gid} 应 200`);
    const boxes = r.body.data.boxes;
    const expectIn = (gid <= 111) ? [8001] : [8002]; // 100-111 在 8001，112-123 在 8002
    assert.deepStrictEqual(boxes.map((b) => b.box_id), expectIn, `goods ${gid} 所在盒`);
    assert.ok(boxes.every((b) => b.odds_bps >= 833 && b.value_cents === 20000), `goods ${gid} odds/value 与夹具一致`);
    assert.ok(!('quote' in r.body.data) && !('price_cents' in r.body.data.goods) && !('stock' in r.body.data.goods), '响应不含下单/报价字段');
    assert.strictEqual(r.body.data.goods.id, gid);
    lines.push(`goods ${gid} -> 200 boxes=${boxes.length}`);
  }
  for (const gid of [1, 2, 3, 200, 201, 300]) {
    const r = await request('GET', handle.url + `/api/goods/boxes/${gid}`);
    assert.strictEqual(r.body && r.body.code, 404, `goods ${gid}（${gid <= 3 ? '演示商品' : gid === 300 ? '下架盒奖品' : '散件'}）应 404`);
  }
  const notExist = await request('GET', handle.url + '/api/goods/boxes/999999');
  assert.strictEqual(notExist.body && notExist.body.code, 404, '不存在的奖品 404');
  t.diagnostic('反查（24 行在盒 + 6 行 404）:\n' + lines.join('\n'));
});

test('N04 开盒记录：只返回本人 2 条、按 id 倒序、字段取自 prize_record 与 fair_seed、无 server_seed；limit 上限与游客 401', async () => {
  const r = await request('GET', handle.url + '/api/fair/opens?page=1&limit=20', { token: tokenA });
  assert.strictEqual(r.body && r.body.code, 200);
  const d = r.body.data;
  assert.strictEqual(d.total, 2, '只返回本人的 2 条，实际 ' + d.total);
  assert.deepStrictEqual(d.list.map((x) => x.open_id), ['OP-A2', 'OP-A1'], '按 id 倒序');
  const a2 = d.list[0];
  assert.strictEqual(a2.value_cents, 21000, 'value_cents 取 prize_record.value_basis');
  assert.strictEqual(a2.prize_status, 1, 'prize_status 取 prize_record.status');
  assert.strictEqual(a2.seed_hash, 'SHA-SEED-1', 'seed_hash 取 fair_seed');
  assert.strictEqual(a2.box_name, 'Caja B');
  assert.ok(!JSON.stringify(d).includes('server_seed') && !JSON.stringify(d).includes('ss'), '响应不得含 server_seed');
  // limit=51 被压到 50
  const r51 = await request('GET', handle.url + '/api/fair/opens?limit=51', { token: tokenA });
  assert.strictEqual(r51.body.data.limit, 50, 'limit=51 应压到 50');
  // 游客 401
  const guest = await request('GET', handle.url + '/api/fair/opens');
  assert.strictEqual(guest.status, 401, '游客应 401');
});

test('N04 清理：停掉临时应用', async () => {
  await stopApp(handle);
  handle = null;
  try { fs.unlinkSync(DB_PATH); } catch { /* 保留亦可 */ }
});
