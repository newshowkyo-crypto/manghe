/**
 * LOOP-L L73：fake-provider 预发全链（G-103）——preprod-e2e 脚本形态固化。
 *   ①--fake-all 必选（无参拒绝）；②证据行全部 [FAKE] 标注（收口决策：绝不写成真实联调）；
 *   ③六链覆盖声明（收款/出金/物流/KYC/CAPI/FX）；④证据包落 docs/reports/LOOP-L/preprod-evidence.txt；
 *   ⑤真实联调未宣称（external gate 转介 L79）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');

test('L73 (a) 脚本形态：--fake-all 必选；六链声明；证据包落盘', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'preprod-e2e.js'), 'utf8');
  assert.ok(src.includes('--fake-all'), 'fake-all 开关');
  assert.ok(src.includes('preprod-evidence.txt'), '证据包落盘');
  for (const chain of ['sandbox-payments', 'sandbox-shipping', 'e2e-smoke', 'CAPI', 'FX', 'KYC']) {
    assert.ok(src.includes(chain), '链覆盖：' + chain);
  }
});

test('L73 (b) 收口：证据 [FAKE] 标注 + 真实联调不宣称（external gate 转介 L79）', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'preprod-e2e.js'), 'utf8');
  assert.ok(src.includes('[FAKE] '), 'FAKE 前缀');
  assert.ok(/真实联调.*不在本卡|L79/.test(src), '真实联调不宣称');
  const evidence = path.resolve(API, '../../../docs/reports/LOOP-L/preprod-evidence.txt');
  if (fs.existsSync(evidence)) {
    const txt = fs.readFileSync(evidence, 'utf8');
    assert.ok(txt.includes('[FAKE]'), '已产出的证据包带 FAKE 标注');
    assert.ok(txt.includes('真实联调'), '证据包声明真实联调边界');
  }
});
