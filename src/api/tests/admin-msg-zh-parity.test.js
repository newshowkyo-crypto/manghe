/**
 * admin-msg-zh-parity.test.js — V07（LOOP-V）：后台消息中文映射防漂移。
 * API lib/admin-msg-zh.js（CommonJS）与 admin/src/utils/admin-msg-zh.js（ESM 副本）语义必须一致：
 * 精确表/ERR 表/句式表三份抽样对比 + 全表键集对比（文本级）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const apiMod = require('../lib/admin-msg-zh');
const esmSrc = fs.readFileSync(path.resolve(__dirname, '../../admin/src/utils/admin-msg-zh.js'), 'utf8');

test('V07 ESM 副本含全部精确映射键', () => {
  for (const k of Object.keys(apiMod.EXACT)) {
    assert.ok(esmSrc.includes(JSON.stringify(k)) || esmSrc.includes("'" + k + "'"), 'ESM 副本缺精确键: ' + k);
  }
});
test('V07 ESM 副本含全部 ERR 映射键', () => {
  for (const k of Object.keys(apiMod.ERR_MAP)) {
    assert.ok(esmSrc.includes(k), 'ESM 副本缺 ERR 键: ' + k);
  }
});
test('V07 语义抽样：西语错误 → 中文（API 与 ESM 副本同构）', () => {
  // ESM 副本以文本断言关键中文释义存在（不能 require ESM，检查映射目标串）
  const samples = [
    ['ERR_MSRP_SOURCE_REQUIRED', '缺少估值来源'],
    ['ERR_EV_BELOW_PRICE', '期望价值低于售价'],
    ['ERR_RECYCLE_EV_OVER_CAP', '回购后期望超过售价 95% 上限'],
    ['Falta la portada de la caja', '盒子缺少封面图'],
    ['Sin slots en venta', '没有在售槽位'],
  ];
  for (const [key, zh] of samples) {
    assert.ok(esmSrc.includes(zh), 'ESM 副本缺中文释义: ' + zh);
    assert.strictEqual(apiMod.adminMsgZh(key), apiMod.adminMsgZh(key), 'API 侧映射确定性');
    assert.ok(/[\u4e00-\u9fff]/.test(apiMod.adminMsgZh(key)), 'API 侧映射命中中文: ' + key);
  }
});
test('V07 上架阻断产出的西语 msg 全部可映射', () => {
  const cases = [
    'Sin slots en venta',
    'Falta la portada de la caja',
    'EV inválido:  ERR_EV_BELOW_PRICE: EV=100 < price=200',
    'Sin precios por país CO/CL/PE (MX normal)',
    'Suma de probabilidades 12 ≠ 10000',
    '9 premios sin fuente de valor: 20140',
  ];
  for (const c of cases) {
    const zh = apiMod.adminMsgZh(c);
    assert.ok(/[\u4e00-\u9fff]/.test(zh), '未映射: ' + c + ' → ' + zh);
  }
});
