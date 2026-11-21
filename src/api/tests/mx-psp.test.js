// mx-psp 模拟服务测试（任务卡 J12）
const { test } = require('node:test');
const assert = require('node:assert');
const psp = require('../services/mx-psp');
const sign = require('../services/mx-psp/sign');
const spei = require('../services/mx-psp/spei');

test('四通道 voucher 结构', () => {
  const s = psp.createDeposit('P1', 'spei', 50000);
  assert.strictEqual(s.channel, 'spei');
  assert.strictEqual(s.spei.clabe.length, 18);
  assert.ok(s.spei.clabe.startsWith('002'));
  assert.strictEqual(s.spei.bank_label, 'STP MEX');
  assert.ok(s.spei.expires_at > Date.now());

  const o = psp.createDeposit('P2', 'oxxo', 30000);
  assert.ok(o.oxxo.voucher_url.includes('pay_id=P2'));
  assert.ok(o.oxxo.barcode.length > 10);
  assert.strictEqual(o.oxxo.amount_mx, 30000);

  const c = psp.createDeposit('P3', 'card', 10000);
  assert.strictEqual(c.card.state, 'awaiting_3ds');

  const u = psp.createDeposit('P4', 'usdt', 18500);
  assert.strictEqual(u.usdt.network, 'TRC20');
  assert.ok(u.usdt.address.startsWith('T') && u.usdt.address.length === 34);
  assert.strictEqual(u.usdt.amount_usdt, 10); // 18500 分 = MX$185 ÷ 18.5 = 10 USDT
});

test('限额校验：spei 超限 422 / oxxo 超限 422 / 未知通道 422', () => {
  for (const [fn, msg] of [
    [() => psp.createDeposit('X1', 'spei', 900000), 'spei 900000 分超限'],
    [() => psp.createDeposit('X2', 'oxxo', 1100000), 'oxxo 1100000 分超限'],
    [() => psp.createDeposit('X3', 'paypal', 10000), '未知通道'],
    [() => psp.createDeposit('X4', 'spei', 500), '低于下限'],
  ]) {
    try { fn(); assert.fail(msg + ' 应抛错'); } catch (e) { assert.strictEqual(e.businessCode, 422); }
  }
});

test('HMAC 签名：通过 / 篡改拒绝', () => {
  const body = JSON.stringify({ pay_id: 'P1', status: 'paid', amount: 100 });
  const sig = sign.signPayload('secret1', body);
  assert.strictEqual(sign.verify('secret1', body, sig), true);
  assert.strictEqual(sign.verify('secret1', body + 'x', sig), false); // 内容篡改
  assert.strictEqual(sign.verify('secret2', body, sig), false);       // 密钥不同
  assert.strictEqual(sign.verify('secret1', body, ''), false);        // 缺签名
  assert.strictEqual(sign.verify('secret1', body, sig.slice(0, -2)), false); // 长度不同
});

test('parseCallback 结构（各通道一致）', () => {
  const raw = JSON.stringify({ provider_txn_id: 'TXN1', pay_id: 'P1', status: 'paid', amount: 50000, simulated: 1 });
  for (const mod of [spei, require('../services/mx-psp/oxxo'), require('../services/mx-psp/card'), require('../services/mx-psp/usdt')]) {
    const r = mod.parseCallback(raw);
    assert.deepStrictEqual([r.provider_txn_id, r.pay_id, r.status, r.amount, r.simulated],
      ['TXN1', 'P1', 'paid', 50000, true]);
  }
});
