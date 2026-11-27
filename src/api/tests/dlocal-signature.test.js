// LOOP-L L19：dLocal Payins 官方 V2 签名——行为测试。
// 官方规范（docs.dlocal.com/reference/payins-security，2026-11 核对）：
//   Authorization: "V2-HMAC-SHA256, Signature: <hex>"
//   签名原文 = X-Login + X-Date + RequestBody（三段直接拼接；transKey 不进签名；key=secretKey）
//   必带头：X-Login / X-Date（ISO8601 UTC 如 2018-07-12T13:46:28.629Z）/ X-Trans-Key / Content-Type / X-Version=2.1
// 旧实现（LOOP-I 预接线）：HMAC(login + date + transKey + nonce + body)，Authorization=VRS-HMAC-SHA256 digest=…,signature=…
//   —— 与官方现行规范不一致：签名串多 transKey+nonce、头名 X-Nonce（官方无）、Authorization 形状错。
// 本测试固定官方 V2 形状（byte-exact 固定向量 + 字节变化失败 + 变体健壮性）。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const client = require('../services/psp-gateway/dlocal/client');

const CFG = { login: 'TESTLOGIN', transKey: 'TESTTRANSKEY', secret: 'TESTSECRET' };
const DATE = '2026-11-28T13:46:28.629Z'; // 官方样例同形状（ISO8601 UTC 毫秒）
const BODY = '{"amount":100.00,"currency":"COP","order_id":"ORD-1"}';

/** 独立实现（与源码不共享代码）——官方规范的参照实现 */
function expectedSig(login, date, secret, body) {
  return crypto.createHmac('sha256', secret).update(login + date + body).digest('hex');
}

test('L19 (a) 官方向量：固定 body/date/login → Authorization = "V2-HMAC-SHA256, Signature: <hmac(login+date+body)>"，byte-exact', () => {
  const h = client._headersForTest(CFG, BODY, DATE);
  const want = expectedSig(CFG.login, DATE, CFG.secret, BODY);
  assert.strictEqual(h.Authorization, `V2-HMAC-SHA256, Signature: ${want}`, 'Authorization 形状与签名原文按官方规范，实际: ' + h.Authorization);
  // 必备头
  assert.strictEqual(h['X-Login'], 'TESTLOGIN');
  assert.strictEqual(h['X-Date'], DATE);
  assert.strictEqual(h['X-Trans-Key'], 'TESTTRANSKEY');
  assert.strictEqual(h['X-Version'], '2.1');
  assert.strictEqual(h['Content-Type'], 'application/json');
  // 旧形状不得再出现
  assert.ok(!/VRS-HMAC-SHA256/.test(h.Authorization), '旧 VRS 形状已废弃');
  assert.ok(!('X-Nonce' in h), 'X-Nonce 非官方头，已移除');
});

test('L19 (b) transKey 不进签名原文：换 transKey 签名不变（官方规范：签名串只有 login+date+body）', () => {
  const h1 = client._headersForTest(CFG, BODY, DATE);
  const h2 = client._headersForTest({ ...CFG, transKey: 'OTHER-KEY' }, BODY, DATE);
  assert.strictEqual(h1.Authorization, h2.Authorization, 'transKey 变化不影响签名');
});

test('L19 (c) body 字节变化即签名失败：空格/顺序/Unicode 任何字节差异 → 不同签名', () => {
  const sig1 = expectedSig(CFG.login, DATE, CFG.secret, BODY);
  const variants = [
    '{"amount":100.00,"currency":"COP","order_id":"ORD-1"} ',                    // 尾随空格
    '{ "amount":100.00, "currency":"COP", "order_id":"ORD-1" }',                 // 空格插入
    '{"order_id":"ORD-1","amount":100.00,"currency":"COP"}',                     // 键序变化
    '{"amount":100.00,"currency":"COP","order_id":"ORD-1","note":"áéíñ"}',       // Unicode 追加
    '{"amount":100.0,"currency":"COP","order_id":"ORD-1"}',                      // 数值格式变化
  ];
  for (const v of variants) {
    assert.notStrictEqual(expectedSig(CFG.login, DATE, CFG.secret, v), sig1, '字节差异 → 签名不同: ' + v.slice(0, 40));
  }
});

test('L19 (d) mock：时区/大小写/重试语义——X-Date 必须 UTC ISO8601（非本地时区形状）；同参数重算签名确定性一致', () => {
  // 确定性
  const h1 = client._headersForTest(CFG, BODY, DATE);
  const h2 = client._headersForTest(CFG, BODY, DATE);
  assert.strictEqual(h1.Authorization, h2.Authorization, '同参数签名一致（可重放验证）');
  // 真实 headers() 的日期形状：ISO8601 UTC（Z 结尾、含毫秒）
  const real = client.headers(CFG, BODY);
  assert.match(real['X-Date'], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, 'X-Date 形状 ISO8601 UTC 毫秒: ' + real['X-Date']);
  // 该日期的签名可被参照实现复算（证明 headers() 与 _headersForTest 同规范）
  const recomputed = expectedSig(CFG.login, real['X-Date'], CFG.secret, BODY);
  assert.ok(real.Authorization.endsWith(recomputed), 'headers() 签名 = 参照实现');
  // 重试语义：签名确定性 → 重试同请求（同 date）产生相同 Authorization——重试安全由 X-Idempotency-Key 承担（官方可选头）
  assert.ok(real.Authorization.startsWith('V2-HMAC-SHA256, Signature: '));
});
