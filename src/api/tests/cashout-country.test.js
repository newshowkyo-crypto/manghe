// E12：出金国别策略（四国校验器正反例/按国 fee-min/量纲/未知国 422/MX 回归）
const { test } = require('node:test');
const assert = require('node:assert');
const cc = require('../lib/cashout-country');

test('E12：CO 手机校验（3 开头 10 位）', () => {
  assert.strictEqual(cc.validateCoPhone('3001234567'), true);
  assert.strictEqual(cc.validateCoPhone('+57 301 234 5678'), true, '去格式化');
  assert.strictEqual(cc.validateCoPhone('4001234567'), false, '非 3 开头');
  assert.strictEqual(cc.validateCoPhone('300123456'), false, '9 位');
});

test('E12：CL RUT 模 11', () => {
  assert.strictEqual(cc.validateClRut('76.543.210-3'), true); // 76543210 → sum 118 → dv=3
  assert.strictEqual(cc.validateClRut('765432103'), true, '去格式化');
  assert.strictEqual(cc.validateClRut('76543210-8'), false, '校验位错');
  assert.strictEqual(cc.validateClRut('12345678-5'), true);
});

test('E12：PE CCI 20 位', () => {
  assert.strictEqual(cc.validatePeCci('00238100012345678901'), true);
  assert.strictEqual(cc.validatePeCci('00238100012345'), false, '位数不足');
});

test('E12：政策表 fee/min 按国（本币 minor unit 量纲）', () => {
  const mx = cc.policyFor('MX');
  assert.strictEqual(mx.fee, 1500); assert.strictEqual(mx.min, 20000);
  const co = cc.policyFor('CO');
  assert.strictEqual(co.fee, 300000); assert.strictEqual(co.min, 2000000, 'COP 整数量纲');
  assert.throws(() => cc.policyFor('BR'), (e) => e.businessCode === 422, 'BR 不支持出金');
  assert.throws(() => cc.policyFor('AR'), (e) => e.businessCode === 422);
});

test('E12：MX 账号校验委托 validateClabe（null=交由主校验器）', () => {
  assert.strictEqual(cc.validateAccount('MX', 'anything'), null, 'MX 返回 null 走 CLABE 本体');
  assert.ok(cc.validateAccount('CO', 'bad') && /ERR_BAD_NEQUI/.test(cc.validateAccount('CO', 'bad')));
  assert.ok(cc.validateAccount('XX', 'x') && /ERR_REGION_NOT_SUPPORTED/.test(cc.validateAccount('XX', 'x')));
});
