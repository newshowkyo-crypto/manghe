// LOOP-L L21：dLocal fake-provider 契约——行为测试。
// 卡面：(1) 契约 fixture 与客户端请求严格匹配（客户端 client.js 发出的形状 = fake 服务器核验的形状）；
// (2) mock：401/409/429/5xx、签名错误、重复通知；(3) 系统：支付创建到回调入账全链（全链入账在 e2e，
// 这里覆盖「真实客户端 ↔ fake 服务器」的往返契约与错误编排）。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const client = require('../services/psp-gateway/dlocal/client');
const { startFakeDlocal } = require('./fake-providers/dlocal/server');

const CFG = { login: 'fake-login', transKey: 'fake-trans', secret: 'fake-secret-0123456789abcdef' };

test('L21 (a) 契约严格匹配：createPayment 真实往返——客户端签名被 fake 服务器核验通过，返回 201 形状', async () => {
  const fake = await startFakeDlocal({ login: CFG.login, secret: CFG.secret });
  try {
    const pay = await client.createPayment(CFG, {
      payId: 'L21-PAY-1', country: 'CO', currencyCode: 'COP', amountMajor: 64000, method: 'PSE',
      callbackUrl: 'http://127.0.0.1:9/api/callback/dlocal', payer: { name: 'Tester' },
    }, fake.url);
    assert.strictEqual(pay.status, 'PENDING');
    assert.ok(pay.redirect_url.startsWith('http://127.0.0.1/fake-pay/'), 'redirect 形状');
    // 客户端请求形状核验（fake 收到的真实报文）
    const rec = fake.received.find((r) => r.method === 'POST' && r.url === '/payments');
    assert.ok(rec, 'POST /payments 收到');
    assert.strictEqual(rec.headers['x-login'], CFG.login);
    assert.match(rec.headers['x-date'], /^\d{4}-\d{2}-\d{2}T/);
    assert.match(rec.headers['authorization'], /^V2-HMAC-SHA256, Signature: [0-9a-f]{64}$/);
    assert.strictEqual(rec.headers['x-version'], '2.1');
    assert.strictEqual(rec.headers['x-idempotency-key'], 'L21-PAY-1', '幂等键=payId');
    const body = JSON.parse(rec.body);
    assert.strictEqual(body.order_id, 'L21-PAY-1');
    assert.strictEqual(body.currency, 'COP');
    assert.strictEqual(body.country, 'CO');
    assert.strictEqual(body.payment_method_flow, 'REDIRECT');
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L21 (b) mock：签名错误 → 401；重复 order_id → 409；编排 429/5xx；未知路径 404', async () => {
  const fake = await startFakeDlocal({ login: CFG.login, secret: CFG.secret });
  try {
    // 签名错误（用错误密钥签）→ 401 ERR_DLOCAL_CREATE
    await assert.rejects(() => client.createPayment({ ...CFG, secret: 'wrong-secret-000' }, { payId: 'P-401', country: 'CO', currencyCode: 'COP', amountMajor: 1, method: 'PSE' }, fake.url),
      /ERR_DLOCAL_CREATE.*401/, '签名错 → 401');
    // 编排 429
    fake.state.failNext = { code: 429, times: 1 };
    await assert.rejects(() => client.createPayment(CFG, { payId: 'P-429', country: 'CO', currencyCode: 'COP', amountMajor: 1, method: 'PSE' }, fake.url),
      /ERR_DLOCAL_CREATE.*429/);
    // 编排 5xx
    fake.state.failNext = { code: 500, times: 1 };
    await assert.rejects(() => client.createPayment(CFG, { payId: 'P-500', country: 'CO', currencyCode: 'COP', amountMajor: 1, method: 'PSE' }, fake.url),
      /ERR_DLOCAL_CREATE.*500/);
    // 重复 order_id → 409（无幂等键时；官方语义：同 X-Idempotency-Key 优先返回首个响应——见 (d)）
    await client.createPayment(CFG, { payId: 'P-DUP', country: 'CO', currencyCode: 'COP', amountMajor: 1, method: 'PSE' }, fake.url);
    fake.state.idempotency.delete('P-DUP'); // 清幂等记录，单测 409 分支
    await assert.rejects(() => client.createPayment(CFG, { payId: 'P-DUP', country: 'CO', currencyCode: 'COP', amountMajor: 1, method: 'PSE' }, fake.url),
      /ERR_DLOCAL_CREATE.*409/);
    // 未知路径 404
    await assert.rejects(() => client.getPayment(CFG, 'no-such', fake.url), /ERR_DLOCAL_GET.*404/);
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L21 (c) mock：重复通知（同 Signature 同 body 两次推送）——接收端重复收到两次（重试语义），去重由端点幂等承担', async () => {
  const fake = await startFakeDlocal({ login: CFG.login, secret: CFG.secret });
  // 本地接收端：记录收到的通知
  const http = require('http');
  const inbox = [];
  const receiver = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => b += c);
    req.on('end', () => { inbox.push({ headers: req.headers, body: b }); res.writeHead(200); res.end('ok'); });
  });
  await new Promise((r) => receiver.listen(0, '127.0.0.1', r));
  try {
    const cbUrl = `http://127.0.0.1:${receiver.address().port}/cb`;
    const evt = { event_type: 'PAYMENT.CONFIRMED', order_id: 'O-N', payment_id: 'P-N', status: 'CONFIRMED', amount: 64000, currency: 'COP' };
    const r1 = await fake.notify(cbUrl, evt);
    const r2 = await fake.notify(cbUrl, evt); // 官方重试语义：重复推送直至 200
    assert.strictEqual(r1.status, 200);
    assert.strictEqual(r2.status, 200);
    assert.strictEqual(inbox.length, 2, '重试=再推一次');
    // 两次通知的 Signature 合法且与 body 绑定
    for (const it of inbox) {
      const expect = crypto.createHmac('sha256', CFG.secret).update(CFG.login + it.headers['x-date'] + it.body).digest('hex');
      assert.strictEqual(it.headers['signature'], expect, '通知签名=HMAC(login+date+body)');
    }
    // 篡改 body 后签名不匹配（接收端可拒）
    const tampered = JSON.stringify({ ...evt, amount: 1 });
    const expectTampered = crypto.createHmac('sha256', CFG.secret).update(CFG.login + inbox[0].headers['x-date'] + tampered).digest('hex');
    assert.notStrictEqual(inbox[0].headers['signature'], expectTampered, '原签名对篡改 body 无效');
  } finally {
    receiver.close(); await fake.close();
  }
}, { timeout: 30000 });

test('L21 (d) mock：幂等键重放——X-Idempotency-Key 相同的重复创建返回首个 payment（官方 7 天窗语义）', async () => {
  const fake = await startFakeDlocal({ login: CFG.login, secret: CFG.secret });
  try {
    const p1 = await client.createPayment(CFG, { payId: 'P-IDEM', country: 'CO', currencyCode: 'COP', amountMajor: 1, method: 'PSE' }, fake.url);
    const p2 = await client.createPayment(CFG, { payId: 'P-IDEM', country: 'CO', currencyCode: 'COP', amountMajor: 1, method: 'PSE' }, fake.url);
    assert.strictEqual(p1.id, p2.id, '幂等键相同 → 同一 payment（未 409）');
  } finally { await fake.close(); }
}, { timeout: 30000 });
