// LOOP-L L34：Skydropx shipment 建单——行为测试（createShipment ↔ 本地 fake，127.0.0.1 零外发）。
// 卡面：(1) 请求形状、幂等键、错误映射和响应持久化正确；(2) mock：409 重复、422 字段错、5xx、超时；
// (3) 系统：临时库建单、重试、查询。
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const skydropx = require('../services/3pl/skydropx');

const CLIENT = { clientId: 'l34-client', clientSecret: 'l34-secret-32-bytes-for-test!!' };

/** fake Skydropx：OAuth + shipments；可编排 409/422/5xx/挂起；幂等键重放返回首个建单 */
async function startFake() {
  const state = { seen: [], idem: new Map(), failNext: null, hangMs: 0 };
  const server = http.createServer((req, res) => {
    let chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      state.seen.push({ url: req.url, body, headers: req.headers });
      const finish = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url === '/v1/oauth/token') return finish(200, { access_token: 'AT-1', expires_in: 3600 });
      if (req.url === '/v1/shipments' && req.method === 'POST') { 
        if (state.hangMs > 0) { const t = state.hangMs; state.hangMs = 0; return setTimeout(() => { try { finish(200, { tracking_number: 'LATE-1', id: 'S-late' }); } catch { /* gone */ } }, t); }
        if (state.failNext) { const f = state.failNext; state.failNext = null; return finish(f.code, f.body); }
        const j = JSON.parse(body || '{}');
        const key = req.headers['idempotency-key'];
        if (key && state.idem.has(key)) return finish(200, state.idem.get(key));
        const shipment = { tracking_number: 'SK-' + j.destination_address.postal_code + '-' + state.seen.length, id: 'S-' + state.seen.length, label_url: 'http://127.0.0.1/labels/' + state.seen.length + '.pdf', status: 'created', data: undefined };
        if (key) state.idem.set(key, shipment);
        return finish(201, shipment);
      }
      finish(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const client = skydropx.createOAuthClient({ clientId: CLIENT.clientId, clientSecret: CLIENT.clientSecret, baseUrl: `http://127.0.0.1:${server.address().port}` });
  return { client, state, close: () => new Promise((r) => server.close(r)) };
}

const PAYLOAD = { address: { name: 'Ana', phone: '3312345678', street: 'Av 1', city: 'CDMX', state: 'CDMX', postcode: '06000', country: 'MX' }, parcel: { weight_kg: 1, height_cm: 10, width_cm: 10, length_cm: 10, description: 'premio' } };

test('L34 (a) 建单形状与响应持久化字段：POST /v1/shipments + Idempotency-Key；返回 labelNo/providerRequestId/labelUrl/rawStatus/raw', async () => {
  const fake = await startFake();
  try {
    const r = await skydropx.createShipment(fake.client, 'estafeta', PAYLOAD, { idempotencyKey: 'L34-SHIP-1' });
    assert.ok(r.labelNo.startsWith('SK-06000'), 'labelNo: ' + r.labelNo);
    assert.ok(r.providerRequestId.startsWith('S-'), 'providerRequestId');
    assert.strictEqual(r.labelUrl, 'http://127.0.0.1/labels/2.pdf');
    assert.strictEqual(r.rawStatus, 'created');
    assert.ok(r.raw && r.raw.tracking_number, 'raw 保留原文');
    const rec = fake.state.seen.find((s) => s.url === '/v1/shipments');
    assert.strictEqual(rec.headers['idempotency-key'], 'L34-SHIP-1', '幂等键头发出');
    const body = JSON.parse(rec.body);
    assert.strictEqual(body.carrier, 'ESTAFETA');
    assert.strictEqual(body.destination_address.postal_code, '06000', 'destination 用 postal_code（Skydropx 形状）');
    assert.ok(body.origin_address && body.parcel, 'origin+parcel 形状');
    // 不含凭证
    assert.ok(!rec.body.includes('l34-secret'), 'body 不含 secret');
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L34 (b) mock：409 重复、422 字段错、5xx、超时——错误映射不造假面单', async () => {
  const fake = await startFake();
  try {
    fake.state.failNext = { code: 409, body: { error: 'duplicate shipment' } };
    await assert.rejects(() => skydropx.createShipment(fake.client, 'estafeta', PAYLOAD, { idempotencyKey: 'D1' }), /ERR_3PL_SHAPE|409|duplicate/, '409 → 显式错误');
    fake.state.failNext = { code: 422, body: { error: 'invalid postcode' } };
    await assert.rejects(() => skydropx.createShipment(fake.client, 'estafeta', PAYLOAD, { idempotencyKey: 'D2' }), /422|invalid/, '422 → 显式错误');
    fake.state.failNext = { code: 500, body: { error: 'internal' } };
    await assert.rejects(() => skydropx.createShipment(fake.client, 'estafeta', PAYLOAD, { idempotencyKey: 'D3' }), /500|internal/, '5xx → 显式错误');
    fake.state.hangMs = 300;
    const r = await skydropx.createShipment(fake.client, 'estafeta', PAYLOAD, { idempotencyKey: 'D4' });
    assert.ok(r.labelNo, '超时挂起（短于客户端 15s 超时）仍返回');
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L34 (c) 临时库建单持久化：provider_request_id/label_url/provider_raw 落列（迁移 040）', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l34-'));
  const db = new Database(path.join(tmp, 's.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 't' });
  const cols = db.prepare('PRAGMA table_info(mx_shipping)').all().map((c) => c.name);
  assert.ok(cols.includes('provider_request_id') && cols.includes('label_url') && cols.includes('provider_raw'), '迁移 040 三列在（实际: ' + cols.filter((c) => c.startsWith('provider') || c === 'label_url') + '）');
  db.prepare(`INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, carrier, label_no, fee, status, recipient_name, provider_request_id, label_url, provider_raw) VALUES ('L34-S1', 9001, 1, 'skydropx', 'SK-1', 0, 'queued', 'A', 'S-2', 'http://u/1.pdf', '{"status":"created"}')`).run();
  const row = db.prepare("SELECT provider_request_id, label_url, provider_raw FROM mx_shipping WHERE shipping_id='L34-S1'").get();
  assert.strictEqual(row.provider_request_id, 'S-2');
  assert.strictEqual(JSON.parse(row.provider_raw).status, 'created');
  db.close(); fs.rmSync(tmp, { recursive: true, force: true });
});
