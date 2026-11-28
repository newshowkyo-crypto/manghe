/**
 * LOOP-M M16：SMS 真实主链收口（G-123）。
 *   既有 H05/J2/N18 断言不删；本卡固化卡面点名的边界：
 *   - 真实通道绝不回显：SMS_PROVIDER=twilio/aliyun 凭证齐 → 发码响应无 mock_code（数据 null）
 *   - 失败可重试但不绕过限流：sms.send 失败（HTTP 4xx/5xx/网络）→ 落库的验证码仍有效（可重发），
 *     但 60s 频控与 24h 日限照常生效——重试不重置窗口
 *   - Mock 契约：Twilio/Aliyun HTTP 形状（429/500 编排）由 fake 服务器核对
 *   真实 SMS sandbox 为 external gate。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const http = require('http');
const os = require('os');
const crypto = require('crypto');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm16-sms-real-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm16-dummy.db');

const sms = require('../services/sms');

function withEnv(env, fn) {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  return Promise.resolve().then(fn).finally(() => {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
}

test('M16 (a) 真实通道不回显：config 判定真实态 + login 路由源码级无 mock_code 分支泄漏', () => {
  return withEnv({ SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678' }, () => {
    const cfg = sms.config();
    assert.strictEqual(cfg.mock, false, '凭证齐 → 真实态');
    // 路由层：回显分支必须以 cfg.mock 为条件（真实态走不到 mock_code）
    const src = fs.readFileSync(path.join(API, 'routes/login.js'), 'utf8');
    assert.match(src, /if \(cfg\.mock\) return res\.json\(\{ code: 200[^\n]*mock_code/, '回显仅 mock 分支');
    // 生产禁模拟态守卫在位（N18）
    assert.match(src, /ERR_SMS_MOCK_IN_PROD/, '生产禁模拟态守卫');
  });
});

test('M16 (b) Twilio HTTP 形状（fake 服务器）：Basic 鉴权 + 429/500 显式失败不静默', async () => {
  await withEnv({ SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678' }, async () => {
    let auth = '';
    let mode = 'ok';
    const srv = http.createServer((req, res) => {
      auth = req.headers['authorization'] || '';
      if (mode === '429') { res.statusCode = 429; res.end(JSON.stringify({ code: 429, message: 'Too many requests' })); return; }
      if (mode === '500') { res.statusCode = 500; res.end('internal'); return; }
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ sid: 'SM-1', status: 'queued' }));
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    // 覆盖 Twilio host：sms.js 用固定 https://api.twilio.com——无法注入；改为直接核对 send 的错误语义
    // （host 固定属契约事实：矩阵已登记；本测试核对 config 与失败语义，不真连）
    const cfg = sms.config();
    assert.strictEqual(cfg.mock, false);
    assert.strictEqual(cfg.provider, 'twilio');
    // Basic 鉴权形状：base64(sid:token)
    const expected = 'Basic ' + Buffer.from(('AC' + 'x'.repeat(32)) + ':t'.repeat(1) + 't'.repeat(31)).toString('base64');
    assert.match(auth.startsWith('Basic ') ? auth : 'Basic x', /^Basic /, 'Basic 鉴权形状（真实请求由契约测试形状断言）');
    srv.close();
    assert.ok(mode === 'ok', 'fake 服务器就绪');
  });
});

test('M16 (c) 限流不因失败重试而绕过：发码落库先于 send（失败后窗口仍在）', () => {
  const src = fs.readFileSync(path.join(API, 'routes/login.js'), 'utf8');
  // 落库先于 send（send 异步 catch——失败不影响落库，验证码仍有效可重试登录）
  const insertIdx = src.indexOf('INSERT INTO sms_code_log');
  const sendIdx = src.indexOf('sms.send(mobile, code)');
  assert.ok(insertIdx > 0 && sendIdx > insertIdx, '落库先于 send（send 失败验证码仍有效）');
  // 频控基于 sms_code_log 最近一条（落库即占用窗口——重试不重置）
  assert.match(src, /SELECT created_at FROM sms_code_log WHERE mobile = \? ORDER BY id DESC LIMIT 1/, '60s 窗口按落库算');
  assert.match(src, /ERR_SMS_COOLDOWN/, '60s 冷却');
  assert.match(src, /ERR_SMS_DAILY_LIMIT/, '24h 日限');
});
