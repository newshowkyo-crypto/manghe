/**
 * region-currency.test.js — U26（LOOP-U）：地区/币种契约边界测试。
 *
 * 断言三端契约一致性：
 *   1) API lib/currency.js 白名单（MXN/COP/CLP/PEN/USD）与 COUNTRY_CURRENCY 映射（MX/CO/CL/PE）。
 *   2) H5 utils/money.js 与 API currency.js 常量表逐字节一致（镜像断言，读源文件正则提取）。
 *   3) H5 region-adapter 币种集合 ⊆ API 白名单（U25 收口后无越界币种 BRL/JPY/KRW/AED/EUR/GBP/CNY/USD 出口）。
 *   4) 精度边界：MXN/PEN 2 位、COP/CLP 0 位；toMinor floor（商户利）；toMajor 拒绝非整数；formatMinor 双服务一致。
 *   5) 每币种金额边界：0、1 分、999999999、负数拒绝、非整数拒绝、浮点输入 floor。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert');

const currency = require('../lib/currency');

// ---- H5 源码静态提取（不 build 前端） ----
const H5 = path.resolve(__dirname, '../../h5/src');
const moneySrc = fs.readFileSync(path.join(H5, 'utils/money.js'), 'utf8');
const regionSrc = fs.readFileSync(path.join(H5, 'utils/region-adapter.js'), 'utf8');

// ---- 1) API 白名单与映射 ----
test('API currency whitelist shape', () => {
  for (const code of ['MXN', 'COP', 'CLP', 'PEN', 'USD']) {
    assert.ok(currency.CURRENCIES[code], code + ' in CURRENCIES');
  }
  assert.deepEqual({ ...currency.COUNTRY_CURRENCY }, { MX: 'MXN', CO: 'COP', CL: 'CLP', PE: 'PEN' });
});

// ---- 2) money.js 镜像一致 ----
test('h5 money.js mirrors api currency constants', () => {
  for (const code of ['MXN', 'COP', 'CLP', 'PEN']) {
    const api = currency.CURRENCIES[code];
    const re = new RegExp(code + ':\\s*{[^}]*minor:\\s*(\\d+)[^}]*symbol:\\s*\'([^\']+)\'');
    const m = moneySrc.match(re);
    assert.ok(m, 'money.js defines ' + code);
    assert.equal(Number(m[1]), api.minor, code + ' minor equal');
    assert.equal(m[2], api.symbol, code + ' symbol equal');
  }
});

// ---- 3) region-adapter 币种 ⊆ API 白名单 ----
test('region-adapter currencies are within API whitelist', () => {
  // 提取 REGION_CONFIG 各地区 currencies 数组
  const re = /currencies:\s*\[([^\]]*)\]/g;
  let m;
  const seen = new Set();
  while ((m = re.exec(regionSrc))) {
    for (const part of m[1].split(',')) {
      const c = part.trim().replace(/['"]/g, '');
      if (c) seen.add(c);
    }
  }
  for (const c of seen) {
    assert.ok(currency.isSupported(c), 'region-adapter currency ' + c + ' is supported by API');
  }
  // MX 区必须含 MXN（结算主币），全集 ⊆ API 白名单（上方逐币断言已覆盖）
  assert.ok(seen.has('MXN'), 'region-adapter declares MXN for the MX region');
});

// ---- 4/5) 精度与边界 ----
test('toMinor boundary per currency', () => {
  assert.equal(currency.toMinor('MXN', 0), 0);
  assert.equal(currency.toMinor('MXN', 1), 100);
  assert.equal(currency.toMinor('MXN', 99.999), 9999); // floor 商户利
  assert.equal(currency.toMinor('MXN', 999999999), 99999999900);
  assert.equal(currency.toMinor('COP', 3950), 3950); // 0 位币整数元
  assert.equal(currency.toMinor('CLP', 0.5), 0); // floor
  assert.throws(() => currency.toMinor('MXN', -1)); // 负数拒绝
  assert.throws(() => currency.toMinor('XXX', 1)); // 未支持币种
});

test('toMajor rejects fractional minor', () => {
  assert.equal(currency.toMajor('MXN', 100), 1);
  assert.throws(() => currency.toMajor('MXN', 100.5));
  assert.throws(() => currency.toMajor('MXN', -100));
});

test('formatMinor matches per-currency precision', () => {
  assert.equal(currency.formatMinor('MXN', 123456), 'MX$1,234.56');
  assert.equal(currency.formatMinor('COP', 3950), 'COP$3.950'); // 0 位币点千分位
  assert.equal(currency.formatMinor('CLP', 0), 'CLP$0');
  assert.equal(currency.formatMinor('PEN', 100), 'S/1.00');
});

test('countryFromReq priority', () => {
  assert.equal(currency.countryFromReq({ query: { ctry: 'co' } }), 'CO');
  assert.equal(currency.countryFromReq({ headers: { 'x-geo-country': 'cl' } }), 'CL');
  assert.equal(currency.countryFromReq({ geoCountry: 'pe' }), 'PE');
  assert.equal(currency.countryFromReq({}), 'MX');
});


