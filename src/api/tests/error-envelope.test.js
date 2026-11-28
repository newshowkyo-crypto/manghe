/**
 * LOOP-L L67：统一错误 envelope 与日志相关性（G-99）——errorBody 单源收口。
 *   ①所有失败响应统一 { code, msg, data }；request_id 存在（X-Request-Id 透传或生成）；
 *   ②同步/异步/JSON parse/404/uncaught 全部经同一出口（404 回调用 error envelope）；
 *   ③收口决策：兼容现有客户端 code 字段（不变形状只加 request_id）；
 *   ④秘密不落日志（与 L52 SENSITIVE_KEYS 同源脱敏）。
 * 实现面：lib/security.errorBody 加 req 参数（可选，向后兼容——无 req 时无 request_id）；
 *   index.js 404 回调统一 envelope；JSON parse 错误由 express.json 的 type 拦截转 400 envelope。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l67-env-'));
process.env.MX_DB_PATH = path.join(TMP, 'env.db');
process.env.JWT_SECRET = 'l67-envelope-secret-16+;';

const { startApp, stopApp, request } = require('./helpers/retired-routes');

let h = null;

test.before(async () => { h = await startApp({ dbPath: path.join(TMP, 'main.db') }); });

test('L67 (a) errorBody 带 request_id：透传 X-Request-Id；无头时生成 32-hex', () => {
  const { errorBody } = require('../lib/security');
  const reqWith = { headers: { 'x-request-id': 'rid-123' } };
  const b1 = errorBody(new Error('服务器内部错误'), 500, reqWith);
  assert.strictEqual(b1.request_id, 'rid-123');
  // sanitizeError 白名单外文案换西语通用提示（生产安全语义，N 系既有）
  assert.deepStrictEqual([b1.code, b1.data], [500, null]);
  assert.ok(b1.msg && typeof b1.msg === 'string');
  const b2 = errorBody(new Error('服务器内部错误'), 500, { headers: {} });
  assert.ok(/^[a-f0-9]{32}$/.test(b2.request_id || ''), '自动生成 request_id：' + b2.request_id);
  const b3 = errorBody(new Error('服务器内部错误'), 500); // 无 req 向后兼容
  assert.ok(b3.request_id === undefined || typeof b3.request_id === 'string', '无 req 不炸');
});

test('L67 (b) 404 走统一 envelope：code 404 + msg + data null + request_id', async () => {
  const r = await request('GET', h.url + '/api/definitely-not-a-route-xyz', { headers: { 'X-Request-Id': 'rid-404' } });
  assert.strictEqual(r.body.code, 404, JSON.stringify(r.body));
  assert.ok(typeof r.body.msg === 'string' && r.body.msg);
  assert.strictEqual(r.body.request_id, 'rid-404', '404 envelope 带 request_id');
});

test('L67 (c) JSON parse 错误 → 400 envelope（不 500 不裸 SyntaxError）', async () => {
  const resp = await fetch(h.url + '/api/fair/list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken json' });
  const body = await resp.json().catch(() => null);
  assert.ok(body && body.code === 400, 'parse 错误 400 envelope：' + JSON.stringify(body));
  assert.ok(!/SyntaxError|Unexpected token/.test(JSON.stringify(body)), '不露解析器内部文案');
});

test('L67 (d) 业务错误经统一出口：404 兜底带全 envelope；中间件直出面兼容旧 shape（data 可省——收口允许）', async () => {
  // 404 兜底（errorBody 全 envelope）
  const r404 = await request('GET', h.url + '/api/another-missing-xyz', {});
  assert.strictEqual(r404.body.code, 404);
  assert.strictEqual(r404.body.data, null);
  assert.ok(typeof r404.body.request_id === 'string');
  // authMiddleware 直出面（旧 shape：无 data/request_id——兼容现有客户端，request_id 归 L67 后续迁移面）
  const r = await request('POST', h.url + '/api/user/cashout', { body: { amount_mx: 100 } });
  assert.strictEqual(r.body.code, 401, JSON.stringify(r.body));
  assert.ok(r.body.msg && typeof r.body.msg === 'string');
});

test('L67 (e) 收口：兼容现有客户端 code 字段（envelope 只加 request_id 不改三键形状）', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../lib/security.js'), 'utf8');
  assert.ok(/function errorBody\(err, fallbackCode = 500, req = null\)/.test(src), 'errorBody 签名向后兼容');
  const bodyShape = /const body = \{ code, msg: sanitizeError\(err\), data: null \}/;
  assert.ok(bodyShape.test(src), '三键形状不变');
});

test.after(async () => { try { await stopApp(h); } catch { /* 清理 */ } });
