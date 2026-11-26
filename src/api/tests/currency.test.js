// E04：currency 底座（minor unit 换算/格式化/国别映射）+ fx 多币种
const { test } = require('node:test');
const assert = require('node:assert');
const cur = require('../lib/currency');

test('toMinor：2 位币 ×100，0 位币整数，floor 商户利', () => {
  assert.strictEqual(cur.toMinor('MXN', 299), 29900);
  assert.strictEqual(cur.toMinor('PEN', 10.5), 1050);
  assert.strictEqual(cur.toMinor('COP', 15000), 15000);
  assert.strictEqual(cur.toMinor('CLP', 2990.9), 2990, '0 位币 floor');
  assert.strictEqual(cur.toMinor('MXN', 10.999), 1099, '2 位币非整小数 floor');
  assert.throws(() => cur.toMinor('MXN', -1), /ERR_AMOUNT/);
  assert.throws(() => cur.toMinor('XYZ', 1), /ERR_CURRENCY/);
});

test('toMajor 往返一致（整数 minor）', () => {
  assert.strictEqual(cur.toMajor('MXN', 29900), 299);
  assert.strictEqual(cur.toMajor('COP', 15000), 15000);
  assert.throws(() => cur.toMajor('COP', 15000.5), /ERR_AMOUNT/, '非整数 minor 应抛错');
});

test('formatMinor：0 位币无小数点千分位点分隔；2 位币两位小数+逗号千分位（N31：与前端 money.js 逐字节一致）', () => {
  assert.strictEqual(cur.formatMinor('COP', 15000), 'COP$15.000');
  assert.strictEqual(cur.formatMinor('COP', 0), 'COP$0');
  assert.strictEqual(cur.formatMinor('CLP', 1234567), 'CLP$1.234.567');
  assert.strictEqual(cur.formatMinor('MXN', 29900), 'MX$299.00');
  assert.strictEqual(cur.formatMinor('MXN', 12345678), 'MX$123,456.78'); // N31：大数样例钉住逗号千分位
  assert.strictEqual(cur.formatMinor('PEN', 1050), 'S/10.50');
  assert.strictEqual(cur.formatMinor('PEN', 12345678), 'S/123,456.78'); // N31：大数样例
  assert.strictEqual(cur.formatMinor('USD', 123456), 'US$1,234.56'); // N31：USD 期望点→逗号千分位
  assert.throws(() => cur.formatMinor('MXN', 10.5), /ERR_AMOUNT/, '非整数 minor 拒绝');
});

test('国别映射与白名单', () => {
  assert.strictEqual(cur.currencyForCountry('MX'), 'MXN');
  assert.strictEqual(cur.currencyForCountry('co'), 'COP');
  assert.strictEqual(cur.currencyForCountry('CL'), 'CLP');
  assert.strictEqual(cur.currencyForCountry('PE'), 'PEN');
  assert.strictEqual(cur.currencyForCountry('US'), null, '未开放国无币种');
  assert.ok(cur.isSupported('MXN') && !cur.isSupported('ARS'), 'AR 排除（红线 5）');
});
