// dlocal/client.js — dLocal 真实 API 客户端
// L19：按官方 Payins 现行规范（docs.dlocal.com/reference/payins-security）实现签名：
//   Authorization: "V2-HMAC-SHA256, Signature: <hex>"
//   签名原文 = X-Login + X-Date + RequestBody（三段直接拼接；transKey 不进签名；key = secretKey）
//   必带头：X-Login / X-Date（ISO8601 UTC 毫秒）/ X-Trans-Key / Content-Type: application/json / X-Version: 2.1
//   可选头：X-Idempotency-Key（≤42 字符，7 天幂等窗）——重试安全由调用方按需附加
// 旧 LOOP-I 形状（VRS-HMAC-SHA256 digest=…，签名串含 transKey+nonce、头名 X-Nonce）与官方现行规范不一致，已替换。
// 沙箱联调仍须逐头核对（DLOCAL_SANDBOX=on 走 sandbox host）；本模块只在 DLOCAL_MOCK=off 且凭证齐时被调用。
const crypto = require('crypto');

const HOSTS = { prod: 'https://api.dlocal.com', sandbox: 'https://sandbox.dlocal.com' };

/** 签名（官方规范）：HMAC-SHA256(secret, X-Login + X-Date + RequestBody) hex */
function signatureOf(login, date, secret, body) {
  return crypto.createHmac('sha256', secret).update(login + date + body).digest('hex');
}

function headers(cfg, body, { idempotencyKey } = {}) {
  const date = new Date().toISOString(); // ISO8601 UTC 毫秒（官方样例形状 2018-07-12T13:46:28.629Z）
  const h = {
    'Content-Type': 'application/json',
    'X-Login': cfg.login,
    'X-Trans-Key': cfg.transKey,
    'X-Date': date,
    'X-Version': '2.1',
    'Authorization': `V2-HMAC-SHA256, Signature: ${signatureOf(cfg.login, date, cfg.secret, body)}`,
  };
  if (idempotencyKey) h['X-Idempotency-Key'] = String(idempotencyKey).slice(0, 42);
  return h;
}

/** 创建支付单（redirect 托管页模式）
 * @param cfg {login,transKey,secret}
 * @param payer {name,email} 可选
 * @returns dLocal payment 对象（含 redirect_url/payment_id/status） */
function resolveHost(sandbox) {
  // L21：sandbox 参数为字符串时作为 baseUrl 覆盖（fake-provider 契约测试专用，指向 127.0.0.1 本地 fake；
  // 生产调用方只传布尔——绝不指向真实主机以外的地址）
  if (typeof sandbox === 'string') return sandbox;
  return sandbox ? HOSTS.sandbox : HOSTS.prod;
}

async function createPayment(cfg, { payId, country, currencyCode, amountMajor, method, callbackUrl, payer, idempotencyKey }, sandbox) {
  const body = JSON.stringify({
    payment_method_id: method,           // 如 'PD'/PSE 等通道 ID——沙箱核对后由 dlocal/index.js 映射
    amount: amountMajor,                 // dLocal 用 major（两位小数）；COP/CLP 由调用方换算（dLocal 侧同样支持小数）
    currency: currencyCode,
    country: String(country).toUpperCase(),
    payment_method_flow: 'REDIRECT',
    payer: payer || { name: 'USER-' + payId },
    order_id: payId,
    notification_url: callbackUrl,
  });
  const resp = await fetch(`${resolveHost(sandbox)}/payments`, {
    method: 'POST', headers: headers(cfg, body, { idempotencyKey: idempotencyKey || payId }), body, signal: AbortSignal.timeout(15000),
  });
  const j = await resp.json().catch(() => null);
  if (!resp.ok || !j) {
    const e = new Error(`ERR_DLOCAL_CREATE: ${resp.status} ${JSON.stringify(j).slice(0, 200)}`);
    e.code = 'ERR_DLOCAL_CREATE'; e.businessCode = 502; throw e;
  }
  return j; // { id/payment_id, status, redirect_url, order_id, ... }
}

/** 主动查单（对账兜底：回调丢失时轮询）——GET 无 body，签名原文为空串 */
async function getPayment(cfg, paymentId, sandbox) {
  const h = headers(cfg, '');
  delete h['Content-Type']; // GET 无 body
  const resp = await fetch(`${resolveHost(sandbox)}/payments/${paymentId}`, {
    headers: h, signal: AbortSignal.timeout(15000),
  });
  const j = await resp.json().catch(() => null);
  if (!resp.ok || !j) { const e = new Error(`ERR_DLOCAL_GET: ${resp.status}`); e.code = 'ERR_DLOCAL_GET'; e.businessCode = 502; throw e; }
  return j;
}

/** 生成签名头（导出供单测断言形状；不发起网络。dateOverride/nonceOverride 供确定性向量测试） */
function _headersForTest(cfg, body, dateOverride) {
  const date = dateOverride || new Date().toISOString();
  const h = {
    'X-Login': cfg.login,
    'X-Trans-Key': cfg.transKey,
    'X-Date': date,
    'X-Version': '2.1',
    'Content-Type': 'application/json',
    'Authorization': `V2-HMAC-SHA256, Signature: ${signatureOf(cfg.login, date, cfg.secret, body)}`,
  };
  return h;
}

module.exports = { createPayment, getPayment, headers, signatureOf, _headersForTest, HOSTS };
