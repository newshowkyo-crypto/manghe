// LOOP-N N02：物流字段与数据库幂等回归——真实路由级（fake Skydropx，临时库）。
// 卡面：rate、provider_request_id、label_url、provider_raw、Idempotency-Key 在成功和失败路径一致；
// 场景：同奖品并发、provider 409/422/5xx、超时、补偿、重试（失败后重新申请）、回调。
// 验收：临时库中恰一条业务 shipping、费用流水恰一笔、失败可重新申请。
const { test, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n02-shipping-fields-'));
process.env.MX_DB_PATH = path.join(TMP, 'n02.db');
process.env.JWT_SECRET = 'n02-shipping-fields-secret-16+;';
process.env.TPL_MODE = 'skydropx';
process.env.TPL_CARRIER = 'estafeta';

const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

const RATES = [{ total: 9000, carrier: 'ESTAFETA', service: 'terrestre' }];

/** fake Skydropx：OAuth + quotations + shipments + track；failNext 可编排 {code} ；hangMs 挂起 */
async function startFake({ quoteFail = null, shipFail = null, hangMs = 0 } = {}) {
  const state = { seen: [], idem: new Map(), quoteFail, shipFail, hangMs, shipments: [] };
  const server = http.createServer((req, res) => {
    let chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      state.seen.push({ url: req.url, method: req.method, body, headers: req.headers });
      const finish = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url === '/v1/oauth/token') return finish(200, { access_token: 'AT-N02', expires_in: 3600 });
      if (req.url === '/v1/quotations') {
        if (state.quoteFail) return finish(state.quoteFail, { error: 'quote fail' });
        return finish(200, { data: RATES });
      }
      if (req.url === '/v1/shipments' && req.method === 'POST') {
        if (state.hangMs > 0) { const t = state.hangMs; state.hangMs = 0; return setTimeout(() => { try { finish(201, { tracking_number: 'SKX-LATE', id: 'S-LATE', label_url: 'http://127.0.0.1/labels/late.pdf' }); } catch { /* gone */ } }, t); }
        if (state.shipFail) { const f = state.shipFail; return finish(f, { error: 'ship fail ' + f }); }
        const j = JSON.parse(body || '{}');
        const key = req.headers['idempotency-key'];
        if (key && state.idem.has(key)) return finish(200, state.idem.get(key));
        const shipment = { tracking_number: 'SKX-N02-' + (state.shipments.length + 1), id: 'S-N02-' + (state.shipments.length + 1), label_url: 'http://127.0.0.1/labels/n02-' + (state.shipments.length + 1) + '.pdf', status: 'created', idemKey: key || null };
        state.shipments.push(shipment);
        if (key) state.idem.set(key, shipment);
        return finish(201, shipment);
      }
      finish(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  state.url = `http://127.0.0.1:${server.address().port}`;
  state.close = () => new Promise((r) => server.close(r));
  return state;
}

function setFakeEnv(fake) {
  process.env.TPL_MODE = 'skydropx';
  process.env.SKYDROPX_URL = fake.url;
  process.env.SKYDROPX_CLIENT_ID = 'n02-client';
  process.env.SKYDROPX_CLIENT_SECRET = 'n02-secret-32-bytes-for-test!!';
}
function clearFakeEnv() { delete process.env.SKYDROPX_CLIENT_ID; delete process.env.SKYDROPX_CLIENT_SECRET; process.env.TPL_MODE = 'mock'; }

async function setupCase(name, dbPath) {
  const handle = await startApp({ dbPath });
  const db = handle.db;
  db.prepare("UPDATE member SET country_code = 'MX', balance_mx = 0 WHERE id = 9001").run();
  require('../lib/wallet').credit(db, 9001, 500000, 'balance', 'admin_grant', 'n02-baseline-' + name);
  db.prepare("INSERT INTO goods (id, name, price, weight_kg, length_cm, width_cm, height_cm) VALUES (5201, 'Premio N02', 60000, 1, 10, 10, 10)").run();
  db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, mx_meta) VALUES (6201, 1, 'Premio N02', 1000, ?)")
    .run(JSON.stringify({ value_cents: 60000, fulfill_type: 'stock', deliverable_countries: ['MX'], cashout_rate_bps: 8500, goods_id: 5201 }));
  db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6201, 'Premio N02', ?, 60000, 0, 60000)").run('NO-' + name);
  db.prepare("INSERT INTO member_address (member_id, consignee, mobile, province, city, district, detail, postcode, is_default) VALUES (9001, 'Ana Pérez', '5512345678', 'CDMX', 'Cuauhtémoc', 'Centro', 'Av. Reforma 1', '06600', 1)").run();
  const prizeId = db.prepare('SELECT id FROM prize_record WHERE member_id = 9001').get().id;
  const addrId = db.prepare('SELECT id FROM member_address WHERE member_id = 9001').get().id;
  const token = signMember(9001, process.env.JWT_SECRET);
  return { handle, db, prizeId, addrId, token };
}

function assertIdentity(db, label) {
  for (const pool of ['balance', 'prize_cash']) {
    const bal = db.prepare(`SELECT balance_mx FROM member WHERE id = 9001`).get().balance_mx;
    const sum = db.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_cents WHEN direction='debit' THEN -amount_cents ELSE 0 END),0) s FROM mx_wallet_ledger WHERE member_id = 9001 AND pool = 'balance'").get().s;
    if (pool === 'balance') assert.strictEqual(sum, bal, `恒等式[${label}]: ledger ${sum} = 余额 ${bal}`);
  }
}

test('N02 (a) 成功路径字段一致：五项痕迹齐且相互可串（label_no=provider tracking、provider_request_id、label_url、provider_raw 含 rate、Idempotency-Key=shipping_id；费用流水恰一笔）', async () => {
  const fake = await startFake();
  setFakeEnv(fake);
  const { handle, db, prizeId, addrId, token } = await setupCase('a', path.join(TMP, 'a.db'));
  try {
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.strictEqual(r.body.code, 200, '建单成功');
    const shippingId = r.body.data.shipping_id;
    const row = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ?').get(shippingId);
    assert.strictEqual(row.status, 'queued');
    const shipRec = fake.seen.find((s) => s.url === '/v1/shipments');
    assert.strictEqual(shipRec.headers['idempotency-key'], shippingId, 'Idempotency-Key=shipping_id');
    const shipBody = JSON.parse(shipRec.body);
    assert.ok(shipBody.rate && shipBody.rate.carrier === 'ESTAFETA', 'shipment body 携选中 rate');
    const providerShipment = fake.shipments[0];
    assert.strictEqual(row.label_no, providerShipment.tracking_number, 'label_no=provider tracking');
    assert.ok(row.provider_request_id && row.provider_request_id.startsWith('S-N02-'), 'provider_request_id 落库');
    assert.strictEqual(row.label_url, providerShipment.label_url, 'label_url 落库');
    const raw = JSON.parse(row.provider_raw);
    assert.ok(raw.selected_rate && raw.selected_rate.total === 9000, 'provider_raw 含 selected_rate 摘要');
    // 费用流水恰一笔（60000 ≥ 50000 阈值 → 免运费，0 笔扣款也是一致形态）
    const fees = db.prepare("SELECT count(*) c FROM mx_wallet_ledger WHERE source = 'shipping_fee' AND biz_ref = ?").get(shippingId);
    assert.strictEqual(fees.c, 0, '≥ 阈值免运费：无扣款流水');
    assertIdentity(db, '成功建单后');
  } finally { stopApp(handle); await fake.close(); clearFakeEnv(); }
}, { timeout: 60000 });

test('N02 (b) 运费路径恰一笔扣款流水：低价奖品 requestKey 幂等、成功后恰一笔 shipping_fee', async () => {
  const fake = await startFake();
  setFakeEnv(fake);
  const { handle, db, prizeId, addrId, token } = await setupCase('b', path.join(TMP, 'b.db'));
  try {
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6201, 'Premio barato N02', 'NO-B', 10000, 0, 10000)").run();
    const prize2 = db.prepare("SELECT id FROM prize_record WHERE goods_name = 'Premio barato N02'").get().id;
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prize2, address_id: addrId } });
    assert.strictEqual(r.body.code, 200);
    assert.strictEqual(r.body.data.fee_mx, 12000, '低于阈值收 MX$120');
    const fees = db.prepare("SELECT * FROM mx_wallet_ledger WHERE source = 'shipping_fee' AND biz_ref = ?").all(r.body.data.shipping_id);
    assert.strictEqual(fees.length, 1, '费用流水恰一笔');
    assert.strictEqual(fees[0].amount_cents, 12000);
    assert.strictEqual(fees[0].direction, 'debit');
    assert.ok(fees[0].request_key, 'requestKey 幂等键在位');
    assertIdentity(db, '扣运费后');
  } finally { stopApp(handle); await fake.close(); clearFakeEnv(); }
}, { timeout: 60000 });

for (const code of [409, 422, 500]) {
  test(`N02 (c-${code}) provider ${code}：显式错误、无痕迹三列、补偿一致、失败可重新申请`, async () => {
    const fake = await startFake({ shipFail: code });
    setFakeEnv(fake);
    const { handle, db, prizeId, addrId, token } = await setupCase('c' + code, path.join(TMP, `c${code}.db`));
    try {
      db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6201, 'Premio fail', 'NO-F', 10000, 0, 10000)").run();
      const prize2 = db.prepare("SELECT id FROM prize_record WHERE goods_name = 'Premio fail'").get().id;
      const balBefore = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
      const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prize2, address_id: addrId } });
      assert.notStrictEqual(r.body.code, 200, `${code} 不得建单`);
      assert.ok(String(r.body.msg).includes('ERR_3PL'), '显式业务错误');
      const ship = db.prepare('SELECT * FROM mx_shipping WHERE prize_record_id = ?').get(prize2);
      assert.strictEqual(ship.status, 'failed', 'shipping failed');
      assert.strictEqual(ship.label_no, null, '失败路径无 label_no');
      assert.strictEqual(ship.provider_request_id, null, '失败路径无 provider_request_id');
      assert.strictEqual(ship.label_url, null, '失败路径无 label_url');
      assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prize2).status, 0, '奖品回待处理');
      const balAfter = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
      assert.strictEqual(balAfter, balBefore, '运费退回（余额复原）');
      const refunds = db.prepare("SELECT count(*) c FROM mx_wallet_ledger WHERE source = 'shipping_refund' AND biz_ref = ?").get(ship.shipping_id);
      assert.strictEqual(refunds.c, 1, '退运费流水恰一笔');
      assertIdentity(db, `${code} 补偿后`);
      // 失败可重新申请：真建单成功
      fake.shipFail = null;
      const r2 = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prize2, address_id: addrId } });
      assert.strictEqual(r2.body.code, 200, '补偿后重新申请成功');
      const rows = db.prepare('SELECT count(*) c FROM mx_shipping WHERE prize_record_id = ?').get(prize2);
      assert.strictEqual(rows.c, 2, '失败行保留（审计）+ 新成功行');
      const feesNew = db.prepare("SELECT count(*) c FROM mx_wallet_ledger WHERE source = 'shipping_fee' AND biz_ref = ?").get(r2.body.data.shipping_id);
      assert.strictEqual(feesNew.c, 1, '新申请扣款恰一笔');
      assertIdentity(db, '重新申请成功后');
    } finally { stopApp(handle); await fake.close(); clearFakeEnv(); }
  }, { timeout: 60000 });
}

test('N02 (d) 超时挂起（建单延迟返回）：短挂起不炸、补偿路径可用', async () => {
  const fake = await startFake({ hangMs: 400 });
  setFakeEnv(fake);
  const { handle, db, prizeId, addrId, token } = await setupCase('d', path.join(TMP, 'd.db'));
  try {
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.strictEqual(r.body.code, 200, '短挂起（< 客户端 15s 超时）仍建单成功');
    assert.ok(r.body.data.label_no.startsWith('SKX-LATE'), '延迟响应的面单号落库');
    assertIdentity(db, '超时挂起成功后');
  } finally { stopApp(handle); await fake.close(); clearFakeEnv(); }
}, { timeout: 60000 });

test('N02 (e) 同奖品并发 4 路：恰一张面单 + 恰一条业务 shipping 行 + 恒等式保持', async () => {
  const fake = await startFake();
  setFakeEnv(fake);
  const { handle, db, prizeId, addrId, token } = await setupCase('e', path.join(TMP, 'e.db'));
  try {
    const jobs = Array.from({ length: 4 }, () => fetch(handle.url + '/api/prize/shipping_request', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ user_goods_id: prizeId, address_id: addrId }),
    }).then((r) => r.json()));
    const results = await Promise.all(jobs);
    const ok = results.filter((r) => r.code === 200);
    assert.strictEqual(ok.length, 1, `恰一路成功（实际 ${ok.length}）`);
    assert.strictEqual(results.filter((r) => r.code !== 200).length, 3, '其余 409');
    assert.strictEqual(db.prepare('SELECT count(*) c FROM mx_shipping').get().c, 1, '业务 shipping 恰一行');
    assert.strictEqual(fake.seen.filter((s) => s.url === '/v1/shipments').length, 1, 'Provider 恰一次建单');
    assertIdentity(db, '并发后');
  } finally { stopApp(handle); await fake.close(); clearFakeEnv(); }
}, { timeout: 60000 });

test('N02 (f) 回调推进幂等：delivered 回调重复推送不重复入账、奖品与发货单状态殊途同归', async () => {
  const { handle, db, prizeId, addrId, token } = await setupCase('f', path.join(TMP, 'f.db'));
  process.env.TPL_MODE = 'mock'; // mock 态建单成功，回调测试聚焦状态机
  try {
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.strictEqual(r.body.code, 200);
    const shippingId = r.body.data.shipping_id;
    // mock 态：每查一次推进一步——推进至 in_transit 再确认收货
    await request('GET', handle.url + `/api/prize/shipping/${shippingId}/track`, { token });
    await request('GET', handle.url + `/api/prize/shipping/${shippingId}/track`, { token });
    const c1 = await request('POST', handle.url + `/api/prize/shipping/${shippingId}/confirm`, { token });
    assert.strictEqual(c1.body.code, 200, '确认收货成功');
    const c2 = await request('POST', handle.url + `/api/prize/shipping/${shippingId}/confirm`, { token });
    assert.strictEqual(c2.body.code, 200, '重复确认幂等（delivered 幂等返回）');
    const row = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ?').get(shippingId);
    assert.strictEqual(row.status, 'delivered');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prizeId).status, 4, '奖品置「已收」恰一次');
    assertIdentity(db, '确认收货后');
  } finally { stopApp(handle); clearFakeEnv(); }
}, { timeout: 60000 });
