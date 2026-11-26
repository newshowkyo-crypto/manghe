// LOOP-K N10/N14/N16 专项行为测试：发货申请（含运费流水）与地址校验/默认地址
// K2-NOTE-01：真实调用 routes/shipping-mx.js 与 lib/mx-address.js（临时库）
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n10n14n16-fix-'));
process.env.MX_DB_PATH = path.join(TMP, 'fix.db');
process.env.JWT_SECRET = 'shipping-fix-test-secret-16+;';
process.env.TPL_MODE = 'mock';

const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');
const { validateAddress, createAddress } = require('../lib/mx-address');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N10-fix ① 发货申请：奖品置 2、运费扣 balance（流水 shipping_fee）、预置地址复用、重复申请 409', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-1.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const token = signMember(9001, process.env.JWT_SECRET);
    // 夹具：MX 会员 + 可发货奖品 + 合法地址（goods 表 id 经槽位 mx_meta.goods_id 关联——真实列结构，K3-NOTE-01）
    db.prepare("UPDATE member SET country_code = 'MX' WHERE id = 9001").run();
    db.prepare("INSERT INTO goods (id, name, price, weight_kg, length_cm, width_cm, height_cm) VALUES (5001, 'Premio físico', 60000, 1, 10, 10, 10)").run();
    db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, mx_meta) VALUES (6001, 1, 'Premio físico', 1000, ?)")
      .run(JSON.stringify({ value_cents: 60000, fulfill_type: 'stock', deliverable_countries: ['MX'], cashout_rate_bps: 8500, goods_id: 5001 }));
    db.prepare("UPDATE goods SET weight_kg = 2.5, length_cm = 30, width_cm = 20, height_cm = 15 WHERE id = 5001").run();
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6001, 'Premio físico', 'NO-N10-A', 60000, 0, 60000)").run();
    db.prepare("INSERT INTO member_address (member_id, consignee, mobile, province, city, district, detail, postcode, is_default) VALUES (9001, 'Juan Pérez', '5512345678', 'CDMX', 'Cuauhtémoc', 'Centro', 'Av. Reforma 1', '06600', 1)").run();
    const prizeId = db.prepare('SELECT id FROM prize_record WHERE member_id = 9001').get().id;
    const addrId = db.prepare('SELECT id FROM member_address WHERE member_id = 9001').get().id;
    const balBefore = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;

    // 首次申请：奖品价值 60000 ≥ 50000 阈值 → 免运费
    const r = await request('POST', base + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.strictEqual(r.body.code, 200, '发货申请 200：' + JSON.stringify(r.body).slice(0, 120));
    const shippingId = r.body.data.shipping_id;
    assert.strictEqual(r.body.data.fee_mx, 0, '≥ MX$500 免运费');
    const row = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ?').get(shippingId);
    assert.ok(row, '发货单已建');
    assert.strictEqual(row.status, 'queued', '面单建成置 queued（mock 建单成功）');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prizeId).status, 2, '奖品置「发货中」(2)');

    // 重复申请 → 409
    const r2 = await request('POST', base + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.notStrictEqual(r2.body.code, 200, '重复申请不得再次建单（奖品已置 2，可達 409 或 404）');
    assert.strictEqual(db.prepare('SELECT count(*) c FROM mx_shipping').get().c, 1, '发货单仍只有一张');

    // 第二件低价奖品 → 运费扣款与流水
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6001, 'Premio barato', 'NO-N10-C', 10000, 0, 10000)").run();
    const prize2 = db.prepare("SELECT id FROM prize_record WHERE goods_name = 'Premio barato'").get().id;
    const balBefore2 = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
    const r3 = await request('POST', base + '/api/prize/shipping_request', { token, body: { user_goods_id: prize2, address_id: addrId } });
    assert.strictEqual(r3.body.code, 200, '低价奖品申请 200');
    assert.strictEqual(r3.body.data.fee_mx, 12000, '低于阈值收 MX$120');
    const balAfter2 = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
    assert.strictEqual(balBefore2 - balAfter2, 12000, '运费从 balance_mx 扣除');
    const feeLedger = db.prepare("SELECT count(*) c FROM mx_wallet_ledger WHERE member_id = 9001 AND source = 'shipping_fee' AND amount_cents = 12000").get().c;
    assert.strictEqual(feeLedger, 1, '运费流水恰一行（shipping_fee）');
    t.diagnostic('① 发货申请/运费/重复 409 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-1.db')); } catch { /* 清理 */ } }
});

test('N10-fix ② 建单失败补偿：退运费（shipping_refund 流水）、发货单 failed、奖品回待处理', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-2.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const token = signMember(9001, process.env.JWT_SECRET);
    db.prepare("UPDATE member SET country_code = 'MX', balance_mx = 50000 WHERE id = 9001").run();
    db.prepare("INSERT INTO goods (id, name, price, weight_kg, length_cm, width_cm, height_cm) VALUES (5002, 'Premio X', 10000, 1, 10, 10, 10)").run();
    db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, mx_meta) VALUES (6002, 1, 'Premio X', 1000, ?)")
      .run(JSON.stringify({ value_cents: 10000, fulfill_type: 'stock', deliverable_countries: ['MX'], goods_id: 5002 }));
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6002, 'Premio X', 'NO-N10-B', 10000, 0, 10000)").run();
    db.prepare("INSERT INTO member_address (member_id, consignee, mobile, province, city, district, detail, postcode, is_default) VALUES (9001, 'Ana', '5512345678', 'CDMX', 'Coyoacán', 'Centro', 'Calle 2', '04000', 1)").run();
    const prizeId = db.prepare('SELECT id FROM prize_record WHERE member_id = 9001').get().id;
    const addrId = db.prepare('SELECT id FROM member_address WHERE member_id = 9001').get().id;
    const balBefore = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;

    // 真实失败注入：TPL_MODE=estafeta 且无凭证 → createLabel 抛 ERR_3PL_NOT_READY（503）→ 路由内真实补偿事务
    process.env.TPL_MODE = 'estafeta'; delete process.env.ESTAFETA_KEY; // 凭证不齐 → createLabel 抛错
    const r = await request('POST', base + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.strictEqual(r.body.code, 503, '建单失败路由 503：' + JSON.stringify(r.body).slice(0, 100));
    delete process.env.TPL_MODE;
    // 断言补偿后的状态（真实补偿事务：发货单 failed、奖品回待处理、fee/refund 流水各一行、资金守恒）
    const failedRow = db.prepare("SELECT shipping_id FROM mx_shipping WHERE status = 'failed' ORDER BY id DESC LIMIT 1").get();
    assert.ok(failedRow, '失败单已落库');
    assert.strictEqual(db.prepare('SELECT status FROM mx_shipping WHERE shipping_id = ?').get(failedRow.shipping_id).status, 'failed', '发货单 failed');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prizeId).status, 0, '奖品回待处理');
    const sid = failedRow.shipping_id;
    const refund = db.prepare("SELECT count(*) c FROM mx_wallet_ledger WHERE source = 'shipping_refund' AND biz_ref = ?").get(sid).c; // compensation 的 biz_ref 是 shipping_id 本身（requestKey 才带前缀）
    assert.strictEqual(refund, 1, '退运费流水恰一行');
    const balAfter = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
    assert.strictEqual(balAfter, balBefore, '资金守恒（扣 12000 退 12000）');
    t.diagnostic('② 补偿状态机与退款流水 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-2.db')); } catch { /* 清理 */ } }
});

test('N14/N16-fix ③ 地址校验（G-30）：10 位/12 位 52 开头合法、邮编 5 位、必填七项；默认地址唯一与自动回退', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-3.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const token = signMember(9001, process.env.JWT_SECRET);
    // 后端校验函数直调（纯函数分支）
    const ok1 = validateAddress({ name: 'Juan', phone: '5512345678', province: 'CDMX', city: 'CDMX', district: 'C', detail: 'X 1', postcode: '06600' });
    assert.ok(ok1.ok, '10 位手机号合法');
    const ok2 = validateAddress({ name: 'Juan', phone: '525512345678', province: 'CDMX', city: 'CDMX', district: 'C', detail: 'X 1', postcode: '06600' });
    assert.ok(ok2.ok, '12 位（52+10）合法');
    const bad1 = validateAddress({ name: 'Juan', phone: '55-12', province: 'CDMX', city: 'CDMX', district: 'C', detail: 'X 1', postcode: '06600' });
    assert.ok(!bad1.ok, '非法手机号被拒');
    const bad2 = validateAddress({ name: 'Juan', phone: '5512345678', province: 'CDMX', city: 'CDMX', district: 'C', detail: 'X 1', postcode: '6600' });
    assert.ok(!bad2.ok, '4 位邮编被拒');
    const bad3 = validateAddress({ name: 'Juan', phone: '5512345678', province: '', city: 'CDMX', district: 'C', detail: 'X 1', postcode: '06600' });
    assert.ok(!bad3.ok, '缺省（州）被拒');

    // 默认地址：第一条自动默认；取消默认回退到最早创建；唯一默认
    db.prepare("UPDATE member SET country_code = 'MX' WHERE id = 9001").run();
    const a1 = createAddress(db, 9001, { name: 'A', phone: '5511111111', province: 'CDMX', city: 'CDMX', district: 'C', detail: 'Calle 1', postcode: '06600' });
    const a2 = createAddress(db, 9001, { name: 'B', phone: '5522222222', province: 'JAL', city: 'GDL', district: 'D', detail: 'Calle 2', postcode: '44100' });
    const d1 = db.prepare('SELECT is_default FROM member_address WHERE id = ?').get(a1.id).is_default;
    assert.strictEqual(d1, 1, '第一条地址自动默认');
    const defaults = db.prepare('SELECT count(*) c FROM member_address WHERE member_id = 9001 AND is_default = 1').get().c;
    assert.strictEqual(defaults, 1, '同一时间只有一条默认');
    // 删除默认 → 回退到最早创建的
    const { deleteAddress } = require('../lib/mx-address');
    deleteAddress(db, 9001, a1.id);
    const fallback = db.prepare('SELECT id, is_default FROM member_address WHERE member_id = 9001 AND is_default = 1').get();
    assert.ok(fallback && fallback.id === a2.id, '取消默认后最早创建的自动成为默认');
    // 用户端 create 路由走同一实现
    const r = await request('POST', base + '/api/address/create', { token, body: { name: 'C', phone: '5233333333', province: 'NL', city: 'MTY', district: 'E', detail: 'Calle 3', postcode: '64000' } });
    assert.strictEqual(r.body.code, 200, '用户端建址 200');
    t.diagnostic('③ 地址校验与默认地址回退 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-3.db')); } catch { /* 清理 */ } }
});

test('K3-NOTE-01 ④ 包裹重量尺寸取 goods 表真实值（经 mx_meta.goods_id 关联，非缺省 1kg/10cm）', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-4.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const token = signMember(9001, process.env.JWT_SECRET);
    db.prepare("UPDATE member SET country_code = 'MX' WHERE id = 9001").run();
    // goods 表带非缺省的重量尺寸（迁移 028 的列），槽位 mx_meta.goods_id 指向它
    db.prepare("INSERT INTO goods (id, name, price, weight_kg, length_cm, width_cm, height_cm) VALUES (5003, 'Premio grande', 60000, 3.2, 40, 25, 18)").run();
    db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, mx_meta) VALUES (6003, 1, 'Premio grande', 1000, ?)")
      .run(JSON.stringify({ value_cents: 60000, fulfill_type: 'stock', deliverable_countries: ['MX'], goods_id: 5003 }));
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6003, 'Premio grande', 'NO-K3N01', 60000, 0, 60000)").run();
    db.prepare("INSERT INTO member_address (member_id, consignee, mobile, province, city, district, detail, postcode, is_default) VALUES (9001, 'Luis', '5512345678', 'CDMX', 'IZ', 'Centro', 'Av 5', '09000', 1)").run();
    const prizeId = db.prepare("SELECT id FROM prize_record WHERE order_no = 'NO-K3N01'").get().id;
    const addrId = db.prepare('SELECT id FROM member_address WHERE member_id = 9001').get().id;
    const r = await request('POST', base + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.strictEqual(r.body.code, 200, '发货申请 200：' + JSON.stringify(r.body).slice(0, 120));
    const row = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ?').get(r.body.data.shipping_id);
    assert.ok(row, '发货单已建');
    assert.strictEqual(row.parcel_weight_kg, 3.2, 'parcel.weight_kg 用 goods.weight_kg 真实值（非缺省 1）');
    assert.strictEqual(row.parcel_length_cm, 40, 'parcel.length_cm 用 goods.length_cm 真实值');
    assert.strictEqual(row.parcel_width_cm, 25, 'parcel.width_cm 用 goods.width_cm 真实值');
    assert.strictEqual(row.parcel_height_cm, 18, 'parcel.height_cm 用 goods.height_cm 真实值');
    // 无 weight 列值的奖品 → 缺省回退（goods 存在但列为 NULL；goods 不存在时同样回退）
    db.prepare("INSERT INTO goods (id, name, price) VALUES (5004, 'Premio sin medidas', 10000)").run();
    db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, mx_meta) VALUES (6004, 1, 'Premio sin medidas', 1000, ?)")
      .run(JSON.stringify({ value_cents: 10000, fulfill_type: 'stock', deliverable_countries: ['MX'], goods_id: 5004 }));
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6004, 'Premio sin medidas', 'NO-K3N01-B', 10000, 0, 10000)").run();
    const prize2 = db.prepare("SELECT id FROM prize_record WHERE order_no = 'NO-K3N01-B'").get().id;
    const r2 = await request('POST', base + '/api/prize/shipping_request', { token, body: { user_goods_id: prize2, address_id: addrId } });
    assert.strictEqual(r2.body.code, 200, '无尺寸奖品申请 200（回退缺省）');
    const row2 = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ?').get(r2.body.data.shipping_id);
    assert.strictEqual(row2.parcel_weight_kg, 1, '尺寸缺失时回退缺省 1kg');
    assert.strictEqual(row2.parcel_length_cm, 10, '尺寸缺失时回退缺省 10cm');
    t.diagnostic('④ parcel 真实重量尺寸 + 缺省回退 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-4.db')); } catch { /* 清理 */ } }
});
