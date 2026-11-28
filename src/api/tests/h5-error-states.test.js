/**
 * LOOP-L L65：前端错误、重试和空状态（G-97）——N28 底座收口。
 *   ①状态码分档：401/403/410/422/500/超时各自呈现西语可行动提示（不露技术码/不露英文 axios 文案）；
 *   ②ERR_XXX: 说明 形态只留说明；纯技术码与 CJK 一律换界面语言兜底（N28 既有复验）；
 *   ③离线提示：navigator.onLine=false → 离线文案（offline 键存在且被引用）；
 *   ④错误码留日志不外显（收口决策）：技术码经 console.error 留痕，toast 只出人话。
 * 实现面：api.js 按状态码查 i18n 分档键（error_410/error_403/error_500/error_offline），缺键回落 network_error。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5 = path.resolve(__dirname, '../../h5');

/** 当模块求值 api.js（无外部依赖——axios/vant/i18n 以桩注入） */
function loadUserFacing() {
  const src = fs.readFileSync(path.join(H5, 'src/utils/api.js'), 'utf8');
  const body = src
    .replace(/import axios from 'axios'/, 'const axios = { create: () => ({ interceptors: { request: { use(){} }, response: { use(){} } } }) }')
    .replace(/import { showToast } from 'vant'/, 'const showToast = () => {}')
    .replace(/import { i18n, getLocale } from '\.\/i18n'/, `
      const t = (k) => ({ 'common.login_required': 'LOGIN_REQ', 'common.network_error': 'NET_ERR',
        'error_403': 'FORBIDDEN_ES', 'error_410': 'RETIRED_ES', 'error_422': 'INVALID_ES', 'error_500': 'SERVER_ES', 'error_offline': 'OFFLINE_ES' }[k] || k)
      const i18n = { global: { t } }
      const getLocale = () => 'es-MX'`)
    .replace(/import\.meta\.env\.VITE_API_BASE_URL \|\|/, "'' || ")
    .replace(/export function userFacingMsg/, 'function userFacingMsg')
    .replace(/^export default api$/m, 'return { userFacingMsg }');
  return new Function(body)();
}

test('L65 (a) ERR_XXX: 说明 → 只留说明；纯技术码/英文 axios 文案/CJK → 兜底', () => {
  const { userFacingMsg } = loadUserFacing();
  assert.strictEqual(userFacingMsg('ERR_BAD_PHONE: El teléfono debe tener 10 dígitos'), 'El teléfono debe tener 10 dígitos');
  assert.strictEqual(userFacingMsg('ERR_FEATURE_RETIRED:'), 'NET_ERR');
  assert.strictEqual(userFacingMsg('订单不存在'), 'NET_ERR');
  assert.strictEqual(userFacingMsg('Network Error'), 'NET_ERR');
  assert.strictEqual(userFacingMsg('timeout of 10000ms exceeded'), 'NET_ERR');
  assert.strictEqual(userFacingMsg('Request failed with status code 500'), 'NET_ERR');
  assert.strictEqual(userFacingMsg(''), 'NET_ERR');
});

test('L65 (b) 状态码分档键齐备（es-MX 语言包 + api.js 引用）', () => {
  const pack = JSON.parse(fs.readFileSync(path.join(H5, 'src/locales/es-MX.json'), 'utf8'));
  for (const k of ['error_403', 'error_410', 'error_422', 'error_500', 'error_offline']) {
    assert.ok(pack[k], '缺键 ' + k);
    assert.ok(!/ERR_|[A-Z]{4,}_/.test(pack[k]), '键值不得含技术码：' + k);
  }
  const apiSrc = fs.readFileSync(path.join(H5, 'src/utils/api.js'), 'utf8');
  assert.ok(/error_410|statusError/.test(apiSrc), 'api.js 有状态分档映射');
});

test('L65 (c) 状态分档映射行为：410→error_410 键；403→error_403；500→error_500；422→error_422', () => {
  const { userFacingMsg } = loadUserFacing();
  assert.strictEqual(userFacingMsg('', 'error_410'), 'RETIRED_ES');
  assert.strictEqual(userFacingMsg(null, 'error_403'), 'FORBIDDEN_ES');
  assert.strictEqual(userFacingMsg(undefined, 'error_500'), 'SERVER_ES');
  assert.strictEqual(userFacingMsg('ERR_X: y'.slice(0, 0), 'error_422'), 'INVALID_ES');
});

test('L65 (d) 收口：技术码留日志不外显——拦截器 console.error 留痕 + toast 只出人话', () => {
  const apiSrc = fs.readFileSync(path.join(H5, 'src/utils/api.js'), 'utf8');
  assert.ok(/console\.(error|warn)/.test(apiSrc), '拦截器有日志留痕');
  // toast 只经 userFacingMsg（不直弹 error.response.data.msg 原文）
  assert.ok(/showToast\(userFacingMsg\(/.test(apiSrc), 'toast 经 userFacingMsg');
  assert.ok(!/showToast\(\s*error\.response/.test(apiSrc), '无直弹原文');
});

test('L65 (e) 离线提示：api.js 引用 navigator.onLine / error_offline（断网可行动提示）', () => {
  const apiSrc = fs.readFileSync(path.join(H5, 'src/utils/api.js'), 'utf8');
  assert.ok(/navigator\.onLine|error_offline/.test(apiSrc), '离线分支在');
  const pack = JSON.parse(fs.readFileSync(path.join(H5, 'src/locales/es-MX.json'), 'utf8'));
  assert.ok(/Sin conexión|sin conexión|offline/i.test(pack.error_offline), '离线文案可行动：' + pack.error_offline);
});
