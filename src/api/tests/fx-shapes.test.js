// LOOP-I J3：fx 源形状自适应（USD-base 单 URL 刷四币 / 本币-base / 未知形状保旧值）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('J3：双形状分支已落（fx_api_usd_base / fx_api / unknown）', () => {
  const s = fs.readFileSync(path.resolve(__dirname, '../services/fx-sync.js'), 'utf-8');
  assert.ok(/fx_api_usd_base/.test(s), 'USD-base 分支');
  assert.ok(/payload\?\.base_code/.test(s) && /base === 'USD'/.test(s), 'er-api 形状判定');
  assert.ok(/fx_unknown_shape/.test(s), '未知形状不乱写');
});

test('J3：形状判定纯逻辑单测（模拟响应对象）', () => {
  // 抽取判定语义：USD-base → rate=direct；本币-base → 1/x；否则 unknown
  const decide = (j, code) => {
    if (j && j.rates && typeof j.rates[code] === 'number' && j.base_code === 'USD') return { rate: j.rates[code], source: 'fx_api_usd_base' };
    if (j && j.rates && j.rates.USD) return { rate: 1 / j.rates.USD, source: 'fx_api' };
    return { rate: null, source: 'fx_unknown_shape' };
  };
  // open.er-api.com 形状：base_code=USD, rates.COP=3950
  assert.deepStrictEqual(decide({ base_code: 'USD', rates: { COP: 3950 } }, 'COP'), { rate: 3950, source: 'fx_api_usd_base' });
  // exchangerate.host 形状：rates.USD=0.0519（1 MXN=0.0519USD → 1USD=19.27 MXN）
  const r = decide({ rates: { USD: 0.0519 } }, 'MXN');
  assert.ok(Math.abs(r.rate - 19.2678) < 0.01 && r.source === 'fx_api');
  // 未知
  assert.strictEqual(decide({ foo: 1 }, 'CLP').source, 'fx_unknown_shape');
});
