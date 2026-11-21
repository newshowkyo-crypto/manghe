/**
 * money.js 单元测试
 * P2-05: 金额浮点精度修复验证
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { toCents, fromCents, multiply, add, subtract, format, parse, isValid } = require('../lib/money');

test('toCents: 元转分', () => {
  assert.strictEqual(toCents(0.1), 10);
  assert.strictEqual(toCents(0.01), 1);
  assert.strictEqual(toCents(1.99), 199);
  assert.strictEqual(toCents(100), 10000);
  assert.strictEqual(toCents(0), 0);
});

test('fromCents: 分转元', () => {
  assert.strictEqual(fromCents(10), 0.1);
  assert.strictEqual(fromCents(1), 0.01);
  assert.strictEqual(fromCents(199), 1.99);
  assert.strictEqual(fromCents(10000), 100);
  assert.strictEqual(fromCents(0), 0);
});

test('toCents: 处理无效输入', () => {
  assert.strictEqual(toCents(null), 0);
  assert.strictEqual(toCents(undefined), 0);
  assert.strictEqual(toCents('abc'), 0);
  assert.strictEqual(toCents(NaN), 0);
  assert.strictEqual(toCents(Infinity), 0);
  assert.strictEqual(toCents(-Infinity), 0);
});

test('multiply: 安全乘法', () => {
  assert.strictEqual(multiply(0.1, 3), 0.3);
  assert.strictEqual(multiply(1.99, 10), 19.9);
  assert.strictEqual(multiply(0.01, 100), 1);
  assert.strictEqual(multiply(99.99, 1), 99.99);
});

test('multiply: 浮点精度修复', () => {
  // 经典浮点问题：0.1 + 0.2 !== 0.3
  const result = multiply(0.1, 3);
  assert.strictEqual(result, 0.3); // 不是 0.30000000000000004
});

test('add: 安全加法', () => {
  assert.strictEqual(add('CNY', 0.1, 0.2), 0.3);
  assert.strictEqual(add('CNY', 1.99, 0.01), 2);
  assert.strictEqual(add('CNY', 0.1, 0.2, 0.3), 0.6);
  assert.strictEqual(add('CNY', 10, 20, 30), 60);
});

test('add: 处理无效输入', () => {
  assert.strictEqual(add('CNY', 0.1, null, 0.2), 0.3);
  assert.strictEqual(add('CNY', undefined, 1), 1);
  assert.strictEqual(add('CNY', NaN, 5), 5);
});

test('subtract: 安全减法', () => {
  assert.strictEqual(subtract(1, 0.1), 0.9);
  assert.strictEqual(subtract(0.3, 0.1), 0.2);
  assert.strictEqual(subtract(100, 99.99), 0.01);
  assert.strictEqual(subtract(0, 0), 0);
});

test('format: 格式化金额', () => {
  assert.strictEqual(format(0.1), '0.10');
  assert.strictEqual(format(1.99), '1.99');
  assert.strictEqual(format(100), '100.00');
  assert.strictEqual(format(0), '0.00');
  assert.strictEqual(format(1234.567), '1234.57');
});

test('format: 处理无效输入', () => {
  assert.strictEqual(format(null), '0.00');
  assert.strictEqual(format(undefined), '0.00');
  assert.strictEqual(format(NaN), '0.00');
  assert.strictEqual(format(Infinity), '0.00');
});

test('parse: 解析金额字符串', () => {
  assert.strictEqual(parse('0.1'), 0.1);
  assert.strictEqual(parse('1.99'), 1.99);
  assert.strictEqual(parse('100'), 100);
  assert.strictEqual(parse('abc'), 0);
  assert.strictEqual(parse(''), 0);
  assert.strictEqual(parse(null), 0);
});

test('parse: 解析数字', () => {
  assert.strictEqual(parse(0.1), 0.1);
  assert.strictEqual(parse(100), 100);
  assert.strictEqual(parse(NaN), 0);
  assert.strictEqual(parse(Infinity), 0);
});

test('isValid: 校验金额有效性', () => {
  assert.strictEqual(isValid(0), true);
  assert.strictEqual(isValid(0.1), true);
  assert.strictEqual(isValid(100), true);
  assert.strictEqual(isValid(-1), false);
  assert.strictEqual(isValid(NaN), false);
  assert.strictEqual(isValid(Infinity), false);
  assert.strictEqual(isValid(null), false);
  assert.strictEqual(isValid(undefined), false);
  assert.strictEqual(isValid('100'), false);
});
