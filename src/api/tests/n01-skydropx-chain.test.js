// LOOP-N N01：Skydropx 真实 shipping_request 主链——路由级行为测试（fake provider，127.0.0.1 零外发）。
// 卡面验收：真实路由级测试证明网络顺序为 quotation → shipment，且 shipment body 或 provider 字段包含选中 rate。
// 六场景：fake OAuth + quotation 多 rate、无 rate、建单成功、quotation 失败、rate 缺失、重复请求。
const { test, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n01-skydropx-chain-'));
process.env.MX_DB_PATH = path.join(TMP, 'n01.db');
process.env.JWT_SECRET = 'n01-skydropx-chain-secret-16+;';
process.env.TPL_CARRIER = 'estafeta';

const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

/** fake Skydropx：OAuth + quotations + shipments；记录请求顺序与 body；可编排失败。
 *  幂等键重放返回首个建单；shipment 记录 quotation_address_postcode 供「选中 rate 传入建单」断言。 */
async function startFake({ quoteStatus = 200, rates = [], shipStatus = 201 } = {}) {
  const state = { seen: [], idem: new Map(), quoteStatus, rates, shipStatus };
  const server = http.createServer((req, res) => {
    let chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      state.seen.push({ url: req.url, method: req.method, body, headers: req.headers });
      const finish = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url === '/v1/oauth/token') return finish(200, { access_token: 'AT-N01', token_type: 'Bearer', expires_in: 3600 });
      if (req.url === '/v1/quotations') {
        if (quoteStatus !== 200) return finish(quoteStatus, { error: 'quote exploded' });
        return finish(200, { data: rates });
      }
      if (req.url === '/v1/shipments' && req.method === 'POST') {
        if (shipStatus !== 201) return finish(shipStatus, { error: 'shipment rejected' });
        const j = JSON.parse(body || '{}');
        const key = req.headers['idempotency-key'];
        if (key && state.idem.has(key)) return finish(200, state.idem.get(key));
        const shipment = { tracking_number: 'SKX-' + j.destination_address.postal_code + '-' + state.seen.length, id: 'S-' + state.seen.length, label_url: 'http://127.0.0.1/labels/n01-' + state.seen.length + '.pdf', status: 'created' };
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

const RATES = [
  { total: 12000, carrier: 'DHL', service: 'express' },
  { total: 9000, carrier: 'ESTAFETA', service: 'terrestre' },
  { total: 15000, carrier: 'ESTAFETA', service: 'ecommerce' },
];

/** 临时库夹具：MX 会员 + 可发货奖品 + 合法地址（goods 表 id 经槽位 mx_meta.goods_id 关联） */
async function setupCase(name, dbPath) {
  const handle = await startApp({ dbPath });
  const db = handle.db;
  db.prepare("UPDATE member SET country_code = 'MX' WHERE id = 9001").run();
  db.prepare("INSERT INTO goods (id, name, price, weight_kg, length_cm, width_cm, height_cm) VALUES (5101, 'Premio N01', 60000, 1, 10, 10, 10)").run();
  db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, mx_meta) VALUES (6101, 1, 'Premio N01', 1000, ?)")
    .run(JSON.stringify({ value_cents: 60000, fulfill_type: 'stock', deliverable_countries: ['MX'], cashout_rate_bps: 8500, goods_id: 5101 }));
  db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6101, 'Premio N01', ?, 60000, 0, 60000)").run('NO-' + name);
  db.prepare("INSERT INTO member_address (member_id, consignee, mobile, province, city, district, detail, postcode, is_default) VALUES (9001, 'Ana Pérez', '5512345678', 'CDMX', 'Cuauhtémoc', 'Centro', 'Av. Reforma 1', '06600', 1)").run();
  const prizeId = db.prepare('SELECT id FROM prize_record WHERE member_id = 9001').get().id;
  const addrId = db.prepare('SELECT id FROM member_address WHERE member_id = 9001').get().id;
  const token = signMember(9001, process.env.JWT_SECRET);
  return { handle, db, prizeId, addrId, token };
}

test('N01 (a) 主链顺序：真实路由 skydropx 态实际调用 quotation → rate → shipment；shipment body 含选中 rate（quotation_address_postcode 溯源）', async () => {
  const fake = await startFake({ rates: RATES });
  process.env.TPL_MODE = 'skydropx';
  process.env.SKYDROPX_URL = fake.url;
  process.env.SKYDROPX_CLIENT_ID = 'n01-client';
  process.env.SKYDROPX_CLIENT_SECRET = 'n01-secret-32-bytes-for-test!!';
  const { handle, db, prizeId, addrId, token } = await setupCase('a', path.join(TMP, 'a.db'));
  try {
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.strictEqual(r.body.code, 200, '建单成功：' + JSON.stringify(r.body).slice(0, 160));
    // 网络顺序：quotations 先于 shipments（同 fake 记录序）
    const qi = fake.seen.findIndex((s) => s.url === '/v1/quotations');
    const si = fake.seen.findIndex((s) => s.url === '/v1/shipments');
    assert.ok(qi >= 0, 'quotation 实际发出');
    assert.ok(si >= 0, 'shipment 实际发出');
    assert.ok(qi < si, '顺序 quotation → shipment（qi=' + qi + ', si=' + si + '）');
    // 选中 rate 传入建单：rate {ESTAFETA/terrestre/9000} 溯源进 shipment body
    const shipBody = JSON.parse(fake.seen[si].body);
    assert.strictEqual(shipBody.carrier, 'ESTAFETA');
    assert.ok('quotation_address_postcode' in shipBody || (shipBody.rate && shipBody.rate.carrier), 'shipment body/provider 字段含选中 rate 溯源');
    assert.strictEqual(shipBody.rate && shipBody.rate.destination && shipBody.rate.destination.postal_code, '06600', 'rate 的目的地邮编与建单一致');
    assert.strictEqual(shipBody.rate.total, 9000, '选中 rate 金额（ESTAFETA/terrestre）');
    // 本地持久化：label + rate 痕迹
    const row = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ?').get(r.body.data.shipping_id);
    assert.strictEqual(row.status, 'queued', '面单建成 queued');
    assert.ok(row.label_no.startsWith('SKX-'), 'label_no 来自 provider');
    assert.ok(row.provider_raw.includes('9000') || row.provider_raw.includes('terrestre'), 'provider_raw 保留选中 rate 痕迹');
    // 奖品置 2
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prizeId).status, 2, '奖品置「发货中」');
  } finally { stopApp(handle); await fake.close(); delete process.env.SKYDROPX_CLIENT_ID; delete process.env.SKYDROPX_CLIENT_SECRET; process.env.TPL_MODE = 'mock'; }
}, { timeout: 60000 });

test('N01 (b) 无 rate：报价返回不含目标 carrier → 明确业务错误、不调 shipment、补偿回滚（奖品回 0、运费退、shipping failed）', async () => {
  const fake = await startFake({ rates: [{ total: 12000, carrier: 'DHL', service: 'express' }] }); // 无 ESTAFETA
  process.env.TPL_MODE = 'skydropx';
  process.env.SKYDROPX_URL = fake.url;
  process.env.SKYDROPX_CLIENT_ID = 'n01-client';
  process.env.SKYDROPX_CLIENT_SECRET = 'n01-secret-32-bytes-for-test!!';
  const { handle, db, prizeId, addrId, token } = await setupCase('b', path.join(TMP, 'b.db'));
  try {
    // 低价奖品 → 有运费扣款，可验证补偿退回
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6101, 'Premio barato b', 'NO-B2', 10000, 0, 10000)").run();
    const prize2 = db.prepare("SELECT id FROM prize_record WHERE goods_name = 'Premio barato b'").get().id;
    const balBefore = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prize2, address_id: addrId } });
    assert.notStrictEqual(r.body.code, 200, '无 rate 不得建单');
    assert.ok(String(r.body.msg).includes('ERR_'), '明确业务错误码：' + r.body.msg);
    assert.strictEqual(fake.seen.filter((s) => s.url === '/v1/shipments').length, 0, '未选 rate 绝不建单（无 shipment 调用）');
    // 补偿：奖品回「待处理」、运费原路退回、发货单 failed
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prize2).status, 0, '奖品回待处理');
    const balAfter = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
    assert.strictEqual(balAfter, balBefore, '运费已退回（余额复原）');
    const ship = db.prepare("SELECT * FROM mx_shipping WHERE prize_record_id = ?").get(prize2);
    assert.strictEqual(ship.status, 'failed', 'shipping 置 failed 可补偿');
    const refund = db.prepare("SELECT * FROM mx_wallet_ledger WHERE source = 'shipping_refund' AND biz_ref = ?").get(ship.shipping_id);
    assert.ok(refund, '退运费流水存在');
  } finally { stopApp(handle); await fake.close(); delete process.env.SKYDROPX_CLIENT_ID; delete process.env.SKYDROPX_CLIENT_SECRET; process.env.TPL_MODE = 'mock'; }
}, { timeout: 60000 });

test('N01 (c) quotation 失败（500）：明确错误、无 shipment、补偿回滚', async () => {
  const fake = await startFake({ quoteStatus: 500, rates: RATES });
  process.env.TPL_MODE = 'skydropx';
  process.env.SKYDROPX_URL = fake.url;
  process.env.SKYDROPX_CLIENT_ID = 'n01-client';
  process.env.SKYDROPX_CLIENT_SECRET = 'n01-secret-32-bytes-for-test!!';
  const { handle, db, prizeId, addrId, token } = await setupCase('c', path.join(TMP, 'c.db'));
  try {
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.notStrictEqual(r.body.code, 200, 'quotation 失败不得建单');
    assert.ok(String(r.body.msg).includes('ERR_3PL_QUOTE') || String(r.body.msg).includes('ERR_3PL'), '报价错误上抛：' + r.body.msg);
    assert.strictEqual(fake.seen.filter((s) => s.url === '/v1/shipments').length, 0, '无 shipment 调用');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prizeId).status, 0, '奖品回待处理');
    assert.strictEqual(db.prepare("SELECT status FROM mx_shipping WHERE prize_record_id = ?").get(prizeId).status, 'failed', 'shipping failed');
  } finally { stopApp(handle); await fake.close(); delete process.env.SKYDROPX_CLIENT_ID; delete process.env.SKYDROPX_CLIENT_SECRET; process.env.TPL_MODE = 'mock'; }
}, { timeout: 60000 });

test('N01 (d) rate 缺失字段（报价畸形响应无 carrier）：selectRate=null 阻断建单', async () => {
  const fake = await startFake({ rates: [{ total: 9000, service: 'terrestre' }] }); // 缺 carrier
  process.env.TPL_MODE = 'skydropx';
  process.env.SKYDROPX_URL = fake.url;
  process.env.SKYDROPX_CLIENT_ID = 'n01-client';
  process.env.SKYDROPX_CLIENT_SECRET = 'n01-secret-32-bytes-for-test!!';
  const { handle, db, prizeId, addrId, token } = await setupCase('d', path.join(TMP, 'd.db'));
  try {
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.notStrictEqual(r.body.code, 200, '畸形 rate 阻断建单');
    assert.strictEqual(fake.seen.filter((s) => s.url === '/v1/shipments').length, 0, '无 shipment 调用');
  } finally { stopApp(handle); await fake.close(); delete process.env.SKYDROPX_CLIENT_ID; delete process.env.SKYDROPX_CLIENT_SECRET; process.env.TPL_MODE = 'mock'; }
}, { timeout: 60000 });

test('N01 (e) 重复请求：同奖品第二次申请 409，Provider 幂等键防重复面单', async () => {
  const fake = await startFake({ rates: RATES });
  process.env.TPL_MODE = 'skydropx';
  process.env.SKYDROPX_URL = fake.url;
  process.env.SKYDROPX_CLIENT_ID = 'n01-client';
  process.env.SKYDROPX_CLIENT_SECRET = 'n01-secret-32-bytes-for-test!!';
  const { handle, db, prizeId, addrId, token } = await setupCase('e', path.join(TMP, 'e.db'));
  try {
    const r = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.strictEqual(r.body.code, 200, '首次成功');
    const r2 = await request('POST', handle.url + '/api/prize/shipping_request', { token, body: { user_goods_id: prizeId, address_id: addrId } });
    assert.notStrictEqual(r2.body.code, 200, '重复申请被拒');
    assert.strictEqual(db.prepare('SELECT count(*) c FROM mx_shipping').get().c, 1, '发货单恰一张');
    assert.strictEqual(fake.seen.filter((s) => s.url === '/v1/shipments').length, 1, 'Provider 恰一次建单');
  } finally { stopApp(handle); await fake.close(); delete process.env.SKYDROPX_CLIENT_ID; delete process.env.SKYDROPX_CLIENT_SECRET; process.env.TPL_MODE = 'mock'; }
}, { timeout: 60000 });
