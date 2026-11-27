// LOOP-L L33：Skydropx quotation 与 rate——行为测试（真实 real.quote 实现 ↔ 本地 fake，127.0.0.1 零外发）。
// 卡面：(1) 报价响应选择指定 carrier/service，缺 rate 阻断建单；(2) mock：多 rate、无报价、币种和重量错误；
// (3) 系统：fake provider 报价到 rate 选择。
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('http');

const skydropx = require('../services/3pl/skydropx');

const CLIENT = { clientId: 'l33-client', clientSecret: 'l33-secret-32-bytes-for-test!!' };

/** fake Skydropx：OAuth + quotations，可编排多 rate/无报价/畸形响应 */
async function startFake(rates) {
  const state = { seen: [] };
  const server = http.createServer((req, res) => {
    let chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      state.seen.push({ url: req.url, body });
      const finish = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url === '/v1/oauth/token') {
        return finish(200, { access_token: 'AT-1', token_type: 'Bearer', expires_in: 3600 });
      }
      if (req.url === '/v1/quotations') {
        return finish(200, { data: rates });
      }
      finish(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const client = skydropx.createOAuthClient({ clientId: CLIENT.clientId, clientSecret: CLIENT.clientSecret, baseUrl: `http://127.0.0.1:${server.address().port}` });
  return { client, state, close: () => new Promise((r) => server.close(r)) };
}

const ADDR = { name: 'Ana', phone: '3312345678', street: 'Av. Reforma 1', city: 'CDMX', state: 'CDMX', postcode: '06000', country: 'MX' };
const PARCEL = { weight_kg: 1, height_cm: 10, width_cm: 10, length_cm: 10, description: 'premio' };

test('L33 (a) 多 rate：按 carrier（+service）精确选择；大小写归一', async () => {
  const fake = await startFake([
    { total: 12000, carrier: 'DHL', service: 'express' },
    { total: 9000, carrier: 'ESTAFETA', service: 'terrestre' },
    { total: 15000, carrier: 'ESTAFETA', service: 'ecommerce' },
  ]);
  try {
    const q = await skydropx.createQuotation(fake.client, { address: ADDR, parcel: PARCEL });
    const r = skydropx.selectRate(q, { carrier: 'estafeta', service: 'terrestre' });
    assert.ok(r, '命中 estafeta/terrestre');
    assert.strictEqual(r.total, 9000);
    // service 不指定 → 取第一条 estafeta
    const r2 = skydropx.selectRate(q, { carrier: 'ESTAFETA' });
    assert.strictEqual(r2.service, 'terrestre', 'carrier 匹配第一条');
    // dhl 大小写归一
    const r3 = skydropx.selectRate(q, { carrier: 'dhl' });
    assert.strictEqual(r3.total, 12000);
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L33 (b) 缺 rate 阻断建单：carrier 不在报价中 → selectRate=null；无报价（空 data）→ null', async () => {
  const fake = await startFake([
    { total: 12000, carrier: 'DHL', service: 'express' },
  ]);
  try {
    const q = await skydropx.createQuotation(fake.client, { address: ADDR, parcel: PARCEL });
    assert.strictEqual(skydropx.selectRate(q, { carrier: 'FEDEX' }), null, 'FEDEX 不在报价 → null（调用方阻断建单）');
    const qEmpty = await skydropx.createQuotation(fake.client, { address: ADDR, parcel: PARCEL }).catch(() => null);
    void qEmpty;
    const fakeEmpty = await startFake([]);
    const q2 = await skydropx.createQuotation(fakeEmpty.client, { address: ADDR, parcel: PARCEL });
    assert.strictEqual(skydropx.selectRate(q2, { carrier: 'DHL' }), null, '空报价 → null');
    await fakeEmpty.close();
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L33 (c) 字段校验：重量/尺寸/邮编/缺字段 → ERR_3PL_FIELDS 422 且不发起网络', async () => {
  const fake = await startFake([]);
  try {
    const before = fake.state.seen.filter((s) => s.url === '/v1/quotations').length;
    // 重量越界
    await assert.rejects(() => skydropx.createQuotation(fake.client, { address: ADDR, parcel: { ...PARCEL, weight_kg: 50 } }), /ERR_3PL_FIELDS.*weight_kg/);
    // 邮编非 5 位
    await assert.rejects(() => skydropx.createQuotation(fake.client, { address: { ...ADDR, postcode: '123' }, parcel: PARCEL }), /ERR_3PL_FIELDS.*postcode/);
    // 缺 name
    await assert.rejects(() => skydropx.createQuotation(fake.client, { address: { ...ADDR, name: '' }, parcel: PARCEL }), /ERR_3PL_FIELDS.*name/);
    const after = fake.state.seen.filter((s) => s.url === '/v1/quotations').length;
    assert.strictEqual(after, before, '字段不合法不发起网络请求');
  } finally { await fake.close(); }
}, { timeout: 30000 });
