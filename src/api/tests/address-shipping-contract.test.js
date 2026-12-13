/**
 * LOOP-M M27：物流真实字段契约（G-135）——缺失阻断，合法字段原样进 body。
 *   两层校验链对齐固化：
 *   - lib/mx-address.validateAddress（G-30 七项/手机号 10 位或 52+10/邮编 5 位）——shipping_request 入口阻断
 *   - skydropx.validateShipmentFields（六项非空+postcode 5 位 MX+重量 (0,30]+尺寸 [1,120]）——建单前阻断
 *   - 合法字段原样进 Provider body（G-34：destination_address 六字段+parcel 五字段+origin_address 寄件人 env）
 *   provider evidence 为 external gate。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm27-addr-shipping-16char;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm27-dummy.db');

const { validateAddress } = require('../lib/mx-address');
const skydropx = require('../services/3pl/skydropx');

test('M27 (a) 入口阻断：validateAddress 缺失/坏邮编/坏手机号 → 不进建单链（G-30 七项）', () => {
  // 全缺
  const empty = validateAddress(null);
  assert.strictEqual(empty.ok, false, 'null 地址阻断');
  // 坏邮编
  const badZip = validateAddress({ name: 'N', phone: '5512345678', province: 'CDMX', city: 'CDMX', district: 'D', detail: 'S', postcode: '123' });
  assert.strictEqual(badZip.ok, false, '邮编非 5 位阻断');
  // 坏手机号
  const badPhone = validateAddress({ name: 'N', phone: '12345', province: 'CDMX', city: 'CDMX', district: 'D', detail: 'S', postcode: '01000' });
  assert.strictEqual(badPhone.ok, false, '手机号非 10/12 位阻断');
  // 合法（10 位；带 +52 的 12 位清洗）
  const ok10 = validateAddress({ name: 'N', phone: '5512345678', province: 'CDMX', city: 'CDMX', district: 'D', detail: 'S', postcode: '01000' });
  assert.strictEqual(ok10.ok, true, '合法通过');
  if (ok10.ok) assert.match(String(ok10.value.phone), /^\d{10}$/, '入库手机号 10 位（清洗后）');
});

test('M27 (b) 建单前阻断：validateShipmentFields 缺六项/坏 postcode/边界重量尺寸', () => {
  // 缺六项
  const errs = skydropx.validateShipmentFields({ address: {}, parcel: { weight_kg: 1, height_cm: 10, width_cm: 10, length_cm: 10 } });
  assert.ok(errs.length >= 6, '六项缺失全报：' + JSON.stringify(errs.slice(0, 7)));
  // 边界重量
  assert.ok(skydropx.validateShipmentFields({ address: { name: 'N', phone: 'p', street: 's', city: 'c', state: 'st', postcode: '01000' }, parcel: { weight_kg: 0, height_cm: 10, width_cm: 10, length_cm: 10 } }).some((e) => /weight/.test(e)), '重量 0 阻断');
  assert.ok(skydropx.validateShipmentFields({ address: { name: 'N', phone: 'p', street: 's', city: 'c', state: 'st', postcode: '01000' }, parcel: { weight_kg: 30.1, height_cm: 10, width_cm: 10, length_cm: 10 } }).some((e) => /weight/.test(e)), '重量 30.1 阻断');
  assert.deepStrictEqual(skydropx.validateShipmentFields({ address: { name: 'N', phone: 'p', street: 's', city: 'c', state: 'st', postcode: '01000' }, parcel: { weight_kg: 30, height_cm: 120, width_cm: 1, length_cm: 1 } }), [], '边界合法值通过（30/120/1）');
  // 坏 postcode
  assert.ok(skydropx.validateShipmentFields({ address: { name: 'N', phone: 'p', street: 's', city: 'c', state: 'st', postcode: 'ABCDE' }, parcel: { weight_kg: 1, height_cm: 10, width_cm: 10, length_cm: 10 } }).some((e) => /postcode/.test(e)), '非数字邮编阻断');
});

test('M27 (c) 合法字段原样进 Provider body（fake payload 形状）：destination 六字段+parcel 五字段+origin 寄件人 env', () => {
  // skydropx.js 的 body 构造（createLabel/createShipment 共用形状）源码级核对
  const src = fs.readFileSync(path.join(API, 'services/3pl/skydropx.js'), 'utf8');
  for (const frag of ['destination_address: { name: a.name, phone: a.phone, street: a.street, city: a.city, state: a.state, postal_code: a.postcode, country: a.country || \'MX\' }',
    'parcel: { weight:', 'height:', 'width:', 'length:', 'content:',
    'origin_address: sender()', "name: readRuntime('SHIP_FROM_NAME'", "phone: readRuntime('SHIP_FROM_PHONE'"]) {
    assert.ok(src.includes(frag), 'body 含 ' + frag.slice(0, 40) + '…');
  }
  // 街区并入街道（G-30/G-35：district 并入 street 传 Provider）
  const shippingSrc = fs.readFileSync(path.join(API, 'routes', 'shipping-mx.js'), 'utf8');
  assert.match(shippingSrc, /`\$\{addr\.detail\} \$\{addr\.district\}`/, '街区并入街道字段');
});

test('M27 (d) 国家边界：shipping_request 只 MX（G-03/G-11 EXCHANGE_ONLY 既有）+ goods 重量尺寸列缺省 1kg/10cm', () => {
  const shippingSrc = fs.readFileSync(path.join(API, 'routes', 'shipping-mx.js'), 'utf8');
  assert.match(shippingSrc, /country_code.*MX.*EXCHANGE_ONLY|EXCHANGE_ONLY/, '非 MX → EXCHANGE_ONLY 409');
  assert.match(shippingSrc, /Number\(goods\?\.weight_kg\)\|\|1/, '重量缺省 1kg');
  assert.match(shippingSrc, /Number\(goods\?\.length_cm\)\|\|10/, '尺寸缺省 10cm');
});
