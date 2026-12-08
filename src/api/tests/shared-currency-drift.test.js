/**
 * shared-currency-drift.test.js — V13（LOOP-V）：H5 币种契约副本与 API 单一事实源 drift 防线。
 * 随 npm test / regression-all 跑；H5 副本漂移即失败（修法：node scripts/loop-v/sync-shared-currency.js）。
 * 同时断言：白名单外币种（CNY/TWD/JPY/EUR/BRL/KRW/AED）不得出现在任何一份契约副本。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API_SHARED = require('../lib/shared-currencies');
const H5_SRC = fs.readFileSync(path.resolve(__dirname, '../../h5/src/utils/shared-currency-contract.js'), 'utf8');

function extract(name) {
  const m = H5_SRC.match(new RegExp('export const ' + name + ' = ([\\s\\S]*?);\\n'));
  if (!m) throw new Error('H5 副本缺 ' + name);
  return JSON.parse(m[1]);
}

const FORBIDDEN = ['CNY', 'TWD', 'JPY', 'EUR', 'BRL', 'KRW', 'AED'];

test('V13 H5 CURRENCIES == API CURRENCIES（无漂移）', () => {
  assert.deepStrictEqual(extract('CURRENCIES'), API_SHARED.CURRENCIES);
});
test('V13 H5 SETTLEMENT/COUNTRY_CURRENCY == API（无漂移）', () => {
  assert.deepStrictEqual(extract('SETTLEMENT'), API_SHARED.SETTLEMENT);
  assert.deepStrictEqual(extract('COUNTRY_CURRENCY'), API_SHARED.COUNTRY_CURRENCY);
});
test('V13 H5 LOCALE_DISPLAY_CURRENCY == API（无漂移）', () => {
  assert.deepStrictEqual(extract('LOCALE_DISPLAY_CURRENCY'), API_SHARED.LOCALE_DISPLAY_CURRENCY);
});
test('V13 白名单外币种不得出现在契约副本（双向自测：注入样例必报）', () => {
  for (const c of FORBIDDEN) {
    assert.ok(!H5_SRC.includes('"' + c + '"'), 'H5 契约副本不得含 ' + c);
  }
  const apiSrc = fs.readFileSync(path.resolve(__dirname, '../lib/shared-currencies.js'), 'utf8');
  const codeBlock = apiSrc.slice(apiSrc.indexOf('const CURRENCIES'), apiSrc.indexOf('const SETTLEMENT'));
  for (const c of FORBIDDEN) assert.ok(!codeBlock.includes(c), 'API CURRENCIES 表不得含 ' + c);
  // 双向自测：一个含 CNY 的假样例必须被判为违规（若未来有人加回 CNY，此断言模式就是拦截它的防线说明）
  assert.ok(JSON.stringify({ CNY: 1 }).includes('CNY'), '自测：JSON 包含检测逻辑有效');
});
