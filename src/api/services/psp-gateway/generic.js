// generic PSP 适配器（LOOP-J 后编排版）——**预接线≠已联调**
// 场景：自有/朋友的 D0 结算通道等任意 PSP——填 base_url + api_key + 回调 secret 即用，
//       不锁定 dLocal（dLocal 仅是备选 Provider 之一，KYC 漫长时可先用本通道上线收款）。
// 约定形状（[GENERIC-NOT-VERIFIED] 沙箱/联调时按通道方 API 文档逐字段核对，解析不到预期字段
// 显式抛 ERR_PSP_SHAPE 而非猜测兜底——宁可失败不造假流水）：
//   创建：POST {base}/payments  Authorization: Bearer <key>
//         body { order_id, amount_minor, currency, channel, callback_url, return_url }
//         响应 { payment_id, redirect_url }
//   回调：POST /api/callback/generic  头 x-signature = HMAC-SHA256(secret, rawBody) hex
//         body { order_id, payment_id, status, amount, currency }（同构五字段）
// env：GENERIC_PSP_BASE_URL / GENERIC_PSP_API_KEY / GENERIC_PSP_SECRET / GENERIC_PSP_LABEL(显示名)
const crypto = require('crypto');
const credentials = require('../../lib/credential-resolver');

function config() {
  const baseUrl = credentials.readRuntime('GENERIC_PSP_BASE_URL').replace(/\/+$/, '');
  const apiKey = credentials.readRuntime('GENERIC_PSP_API_KEY');
  const secret = credentials.readRuntime('GENERIC_PSP_SECRET');
  const label = process.env.GENERIC_PSP_LABEL || 'PSP';
  return { baseUrl, apiKey, secret, label, realReady: !!(baseUrl && apiKey && secret) };
}

function ready() {
  return config().realReady;
}

function newReference() {
  return 'GP' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex').toUpperCase();
}

/** 创建充值单：走真实通道 REST；凭证缺 → NOT_READY；响应形状不符 → ERR_PSP_SHAPE */
async function createDeposit(payId, channel, amountMinor, country, callbackUrl, extra = {}) {
  const cfg = config();
  if (!cfg.realReady) {
    const e = new Error('ERR_PSP_NOT_READY: faltan GENERIC_PSP_BASE_URL/API_KEY/SECRET');
    e.code = 'ERR_PSP_NOT_READY';
    e.businessCode = 503;
    throw e;
  }
  const currency = require('../../lib/currency').currencyForCountry(String(country).toUpperCase());
  const resp = await fetch(cfg.baseUrl + '/payments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
    body: JSON.stringify({
      order_id: payId, amount_minor: amountMinor, currency, channel,
      callback_url: callbackUrl || `${process.env.PUBLIC_BASE_URL || ''}/api/callback/generic`,
      return_url: extra.return_url || null,
    }),
    signal: AbortSignal.timeout(10000),
  }).catch((e2) => { throw Object.assign(new Error('ERR_PSP_HTTP: ' + e2.message), { code: 'ERR_PSP_HTTP', businessCode: 503 }); });
  const j = await resp.json().catch(() => null);
  const paymentId = j && (j.payment_id || j.paymentId || j.id);
  const redirect = j && (j.redirect_url || j.redirectUrl || j.checkout_url);
  if (!paymentId || !redirect) {
    throw Object.assign(new Error(`ERR_PSP_SHAPE: la respuesta de ${cfg.label} no trae payment_id/redirect_url (verifica el nombre del campo con la documentación)`), { code: 'ERR_PSP_SHAPE', businessCode: 503 });
  }
  return { provider: 'generic', provider_label: cfg.label, mock: false, payment_id: String(paymentId), redirect_url: redirect, reference: newReference(), method: channel, expires_in: 1800 };
}

/** 回调验签：HMAC-SHA256(secret, rawBody) hex vs 头 x-signature，timingSafeEqual */
function verifySignature(headers, rawBody) {
  const cfg = config();
  const sig = (headers['x-signature'] || headers['X-Signature'] || '').toString();
  if (!sig || !cfg.secret) return false;
  const expected = crypto.createHmac('sha256', cfg.secret).update(String(rawBody)).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** 回调解析（同构五字段；兼容蛇形/驼峰） */
function parseCallback(raw) {
  let j = null;
  try { j = JSON.parse(String(raw)); } catch { /* 非法体 */ }
  const pick = (...ks) => { for (const k of ks) if (j && j[k] != null) return j[k]; return null; };
  if (!j) return { pay_id: null, provider_txn_id: null, status: null, currency: null, amount: null };
  return {
    pay_id: pick('order_id', 'orderId'),
    provider_txn_id: pick('payment_id', 'paymentId') != null ? String(pick('payment_id', 'paymentId')) : null,
    status: pick('status'),
    currency: pick('currency') != null ? String(pick('currency')).toUpperCase() : null,
    amount: pick('amount', 'amount_minor') != null ? Number(pick('amount', 'amount_minor')) : null,
  };
}

module.exports = { name: 'generic', config, ready, createDeposit, verifySignature, parseCallback };
