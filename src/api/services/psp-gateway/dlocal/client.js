// dlocal/client.js — dLocal 真实 API 客户端（LOOP-I / 预接线）
// dLocal API 2.1 规范（docs.dlocal.com）：POST /payments + VRS-HMAC-SHA256 签名头
// ⚠ 标注：签名串与字段按公开文档实现，**沙箱联调时必须逐头核对**（DLOCAL_SANDBOX=on 走 sandbox host）
// 本模块只在 DLOCAL_MOCK=off 且凭证齐时被调用；否则 dlocal/index.js 走 MOCK 快速路径（现行为零回归）
const crypto = require('crypto');

const HOSTS = { prod: 'https://api.dlocal.com', sandbox: 'https://sandbox.dlocal.com' };

function headers(cfg, body) {
  const date = new Date().toISOString();
  const nonce = crypto.randomBytes(12).toString('hex');
  // 规范：HMAC-SHA256(secret, login + date + transKey + nonce + body)
  const signature = crypto.createHmac('sha256', cfg.secret).update(cfg.login + date + cfg.transKey + nonce + body).digest('hex');
  return {
    'Content-Type': 'application/json',
    'X-Login': cfg.login,
    'X-Trans-Key': cfg.transKey,
    'X-Date': date,
    'X-Nonce': nonce,
    'X-Version': '2.1',
    'Authorization': `VRS-HMAC-SHA256 digest=${signature}, signature=${signature}`,
  };
}

/** 创建支付单（redirect 托管页模式）
 * @param cfg {login,transKey,secret}
 * @param payer {name,email} 可选
 * @returns dLocal payment 对象（含 redirect_url/payment_id/status） */
async function createPayment(cfg, { payId, country, currencyCode, amountMajor, method, callbackUrl, payer }, sandbox) {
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
  const resp = await fetch(`${sandbox ? HOSTS.sandbox : HOSTS.prod}/payments`, {
    method: 'POST', headers: headers(cfg, body), body, signal: AbortSignal.timeout(15000),
  });
  const j = await resp.json().catch(() => null);
  if (!resp.ok || !j) {
    const e = new Error(`ERR_DLOCAL_CREATE: ${resp.status} ${JSON.stringify(j).slice(0, 200)}`);
    e.code = 'ERR_DLOCAL_CREATE'; e.businessCode = 502; throw e;
  }
  return j; // { id/payment_id, status, redirect_url, order_id, ... }
}

/** 主动查单（对账兜底：回调丢失时轮询） */
async function getPayment(cfg, paymentId, sandbox) {
  const resp = await fetch(`${sandbox ? HOSTS.sandbox : HOSTS.prod}/payments/${paymentId}`, {
    headers: headers(cfg, paymentId), signal: AbortSignal.timeout(15000),
  });
  const j = await resp.json().catch(() => null);
  if (!resp.ok || !j) { const e = new Error(`ERR_DLOCAL_GET: ${resp.status}`); e.code = 'ERR_DLOCAL_GET'; e.businessCode = 502; throw e; }
  return j;
}

/** 生成签名头（导出供单测断言形状；不发起网络） */
function _headersForTest(cfg, body, dateOverride) {
  const date = dateOverride || new Date().toISOString();
  const nonce = 'nonce-for-test';
  const signature = crypto.createHmac('sha256', cfg.secret).update(cfg.login + date + cfg.transKey + nonce + body).digest('hex');
  return { 'X-Login': cfg.login, 'X-Trans-Key': cfg.transKey, 'X-Date': date, 'X-Nonce': nonce, 'X-Version': '2.1', Authorization: `VRS-HMAC-SHA256 digest=${signature}, signature=${signature}` };
}

module.exports = { createPayment, getPayment, headers, _headersForTest, HOSTS };
