/**
 * validate.js 单元测试
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { positiveInteger, id, requestId, MAX_BUY_COUNT } = require('../lib/validate');

test('positiveInteger: 接受有效正整数', () => {
  for (const v of [1, 2, 10, 50]) {
    const r = positiveInteger(v);
    assert.strictEqual(r.valid, true, `应接受 ${v}`);
    assert.strictEqual(r.value, v);
  }
});

test('positiveInteger: 拒绝负数', () => {
  const r = positiveInteger(-1);
  assert.strictEqual(r.valid, false);
  assert.strictEqual(r.error, 'INVALID_RANGE');
});

test('positiveInteger: 拒绝 0', () => {
  const r = positiveInteger(0);
  assert.strictEqual(r.valid, false);
  assert.strictEqual(r.error, 'INVALID_RANGE');
});

test('positiveInteger: 拒绝小数', () => {
  const r = positiveInteger(0.1);
  assert.strictEqual(r.valid, false);
  assert.strictEqual(r.error, 'INVALID_INTEGER');
});

test('positiveInteger: 拒绝 NaN', () => {
  const r = positiveInteger(NaN);
  assert.strictEqual(r.valid, false);
  assert.strictEqual(r.error, 'INVALID_NUMBER');
});

test('positiveInteger: 拒绝 Infinity', () => {
  const r = positiveInteger(Infinity);
  assert.strictEqual(r.valid, false);
  assert.strictEqual(r.error, 'INVALID_NUMBER');
});

test('positiveInteger: 拒绝字符串', () => {
  for (const v of ['1', 'abc', '']) {
    const r = positiveInteger(v);
    assert.strictEqual(r.valid, false, `应拒绝字符串 "${v}"`);
    assert.strictEqual(r.error, 'INVALID_TYPE');
  }
});

test('positiveInteger: 拒绝布尔', () => {
  for (const v of [true, false]) {
    const r = positiveInteger(v);
    assert.strictEqual(r.valid, false);
    assert.strictEqual(r.error, 'INVALID_TYPE');
  }
});

test('positiveInteger: 拒绝 null/undefined', () => {
  for (const v of [null, undefined]) {
    const r = positiveInteger(v);
    assert.strictEqual(r.valid, false);
    assert.strictEqual(r.error, 'INVALID_TYPE');
  }
});

test('positiveInteger: 拒绝对象/数组', () => {
  for (const v of [{}, [], [1]]) {
    const r = positiveInteger(v);
    assert.strictEqual(r.valid, false);
    assert.strictEqual(r.error, 'INVALID_TYPE');
  }
});

test('positiveInteger: 拒绝超过最大值', () => {
  const r = positiveInteger(MAX_BUY_COUNT + 1);
  assert.strictEqual(r.valid, false);
  assert.strictEqual(r.error, 'EXCEED_MAX');
});

test('id: 接受有效 ID', () => {
  for (const v of [1, 100, 99999]) {
    const r = id(v);
    assert.strictEqual(r.valid, true);
  }
});

test('id: 拒绝无效 ID', () => {
  for (const v of [0, -1, 1.5, '1', null, NaN]) {
    const r = id(v);
    assert.strictEqual(r.valid, false);
  }
});

test('requestId: 接受有效字符串', () => {
  const r = requestId('abc-123');
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.value, 'abc-123');
});

test('requestId: 拒绝空字符串', () => {
  const r = requestId('');
  assert.strictEqual(r.valid, false);
});

test('requestId: 拒绝过长字符串', () => {
  const r = requestId('a'.repeat(129));
  assert.strictEqual(r.valid, false);
});
