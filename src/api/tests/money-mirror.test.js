// E16：money.js 前端镜像与 api currency.js 常量一致性（源码级断言）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('E16：money.js 常量表与 api currency.js 一致（V13：api 侧改由 shared-currencies 派生，镜像断言改对 shared 源 + 运行时重导出）', () => {
  const h5Src = fs.readFileSync(path.resolve(__dirname, '../../h5/src/utils/money.js'), 'utf-8');
  const apiMod = require('../lib/currency');
  const sharedSrc = fs.readFileSync(path.resolve(__dirname, '../lib/shared-currencies.js'), 'utf-8');
  for (const [code, minor, symbol] of [['MXN', 2, 'MX$'], ['COP', 0, 'COP$'], ['CLP', 0, 'CLP$'], ['PEN', 2, 'S/'], ['USD', 2, 'US$']]) {
    assert.ok(h5Src.includes(`${code}: { code: '${code}', minor: ${minor}, symbol: '${symbol}'`), `money.js ${code} 行一致`);
    // V13：API lib/currency.js 不再自持表，改断言共享源文件 + 运行时重导出
    assert.ok(sharedSrc.includes(`${code}: { code: '${code}', minor: ${minor}, symbol: '${symbol}'`), `shared-currencies ${code} 行一致`);
    assert.strictEqual(apiMod.CURRENCIES[code].minor, minor, `运行时 ${code} minor 一致`);
    assert.strictEqual(apiMod.CURRENCIES[code].symbol, symbol, `运行时 ${code} symbol 一致`);
  }
});

test('E16：三语判据（N20 收窄）：es-419 与 en-US 以 es-MX 为基准不缺键（mx_brand.* 与 userInfo 点号键属 es-MX 保留的墨西哥专属文案/历史同构遗留，见 result 的 assertion_changes）', () => {
  const LOC = path.resolve(__dirname, '../../h5/src/locales');
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? flat(v, p + k + '.') : [p + k]));
  const base = new Set(flat(JSON.parse(fs.readFileSync(path.join(LOC, 'es-MX.json'), 'utf-8'))));
  const ALLOWED = new Set([...Array.from({ length: 10 }, (_, i) => 'userInfo.userInfo.' + ['not_set','uid','invite_code','register_time','action_triggered','save_success','phone_invalid','code_sent','code_required','bind_success'][i]), 'mx_brand.caja_misteriosa', 'mx_brand.premios_reales', 'mx_brand.saldo_no_retirable', 'mx_brand.canjeable_por_saldo', 'mx_brand.probabilidades_transparentes', 'mx_brand.abrir_caja', 'mx_brand.recargar', 'mx_brand.retirar_spei']);
  for (const cc of ['es-419', 'en-US']) { // N20（G-04）：三语收窄——判据不变，豁免清单之外不许缺
    const keys = new Set(flat(JSON.parse(fs.readFileSync(path.join(LOC, cc + '.json'), 'utf-8'))));
    const missing = [...base].filter((k) => !keys.has(k) && !ALLOWED.has(k));
    assert.strictEqual(missing.length, 0, `${cc} 缺 ${missing.length}: ${missing.slice(0, 3).join(',')}`);
  }
});
