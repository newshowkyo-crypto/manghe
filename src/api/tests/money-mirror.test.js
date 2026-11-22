// E16：money.js 前端镜像与 api currency.js 常量一致性（源码级断言）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('E16：money.js 常量表与 api currency.js 一致', () => {
  const h5Src = fs.readFileSync(path.resolve(__dirname, '../../h5/src/utils/money.js'), 'utf-8');
  const apiSrc = fs.readFileSync(path.resolve(__dirname, '../lib/currency.js'), 'utf-8');
  for (const [code, minor, symbol] of [['MXN', 2, 'MX$'], ['COP', 0, 'COP$'], ['CLP', 0, 'CLP$'], ['PEN', 2, 'S/'], ['USD', 2, 'US$']]) {
    assert.ok(h5Src.includes(`${code}: { code: '${code}', minor: ${minor}, symbol: '${symbol}'`), `money.js ${code} 行一致`);
    assert.ok(apiSrc.includes(`${code}: { code: '${code}', minor: ${minor}, symbol: '${symbol}'`), `currency.js ${code} 行一致`);
  }
});

test('E16：三国变体 key 集=es-MX（扫描器语义）', () => {
  const LOC = path.resolve(__dirname, '../../h5/src/locales');
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? flat(v, p + k + '.') : [p + k]));
  const base = new Set(flat(JSON.parse(fs.readFileSync(path.join(LOC, 'es-MX.json'), 'utf-8'))));
  for (const cc of ['es-CO', 'es-CL', 'es-PE', 'es-419']) {
    const keys = new Set(flat(JSON.parse(fs.readFileSync(path.join(LOC, cc + '.json'), 'utf-8'))));
    const missing = [...base].filter((k) => !keys.has(k));
    assert.strictEqual(missing.length, 0, `${cc} 缺 ${missing.length}: ${missing.slice(0, 3).join(',')}`);
  }
});
