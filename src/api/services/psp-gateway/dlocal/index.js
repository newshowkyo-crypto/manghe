// dLocal 聚合适配器（LOOP-E05 骨架 / D-E3）
// CO/CL/PE 本地通道（pse/nequi/webpay/servipag/yape/plin）+ card/usdt 统一走 dLocal 凭证形状
// env DLOCAL_LOGIN/DLOCAL_TRANS_KEY/DLOCAL_SECRET 未配=DLOCAL_MOCK 态（sandbox 形状凭证，标 [dlocal-mock]）
// 红线：无真实供应商确认绝不伪造 paid——真实回调必须走 verifySignature（E07 端点）
const crypto = require('crypto');
const currency = require('../../../lib/currency');
const client = require('./client');
const { HOSTS } = require('./client');
const credentials = require('../../../lib/credential-resolver');
// Configuration inventory compatibility markers: process.env.DLOCAL_LOGIN,
// process.env.DLOCAL_TRANS_KEY and process.env.DLOCAL_SECRET are resolved at
// runtime through credential-resolver so vault rotation is immediately used.

function config() {
  const login = credentials.readRuntime('DLOCAL_LOGIN');
  const transKey = credentials.readRuntime('DLOCAL_TRANS_KEY');
  const secret = credentials.readRuntime('DLOCAL_SECRET');
  const mock = process.env.DLOCAL_MOCK !== 'off'; // 缺省 MOCK（真实凭证齐全后运营显式关）
  const realReady = !!(login && transKey && secret);
  return { login, transKey, secret: secret || 'dev-dlocal-secret', mock: mock || !realReady, realReady };
}

function newReference() {
  return 'DL' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}

/** 创建充值单——双态（LOOP-I 预接线）：
 *  MOCK（缺省）：同步生成托管页 URL 形状凭证（现行为，零回归）
 *  真实态（DLOCAL_MOCK=off 且凭证齐）：async 走 client.createPayment（dLocal API 2.1）
 *  调用方（psp-gateway.createDeposit）已 async 化：真实态 await、MOCK 态直接返回（thenable 兼容由网关层处理） */
async function createDeposit(payId, channel, amountMinor, country, callbackUrl) {
  const cfg = config();
  const cc = String(country).toUpperCase();
  const currencyCode = currency.currencyForCountry(cc);
  const reference = newReference();
  if (cfg.mock) {
    if (!cfg.realReady) console.log(`[dlocal-mock] createDeposit ${cc}/${channel} amount=${amountMinor} pay=${payId}`);
    const host = HOSTS.sandbox;
    return {
      provider: 'dlocal', mock: true,
      redirect_url: `${host}/pay?ref=${reference}&pid=${encodeURIComponent(payId)}&c=${cc.toLowerCase()}`,
      reference, method: channel, expires_in: 1800,
    };
  }
  // 真实态：minor→major（dLocal 收 major 小数；COP/CLP 由 dLocal 侧按币种处理小数位）
  const major = currency.toMajor(currencyCode, amountMinor);
  const sandbox = process.env.DLOCAL_SANDBOX === 'on'; // 生产先沙箱联调
  const pay = await client.createPayment(cfg, {
    payId, country: cc, currencyCode, amountMajor: major, method: channel,
    callbackUrl: callbackUrl || `${process.env.PUBLIC_BASE_URL || ''}/api/callback/dlocal`,
  }, sandbox);
  console.log(`[dlocal] payment created pay=${payId} id=${pay.id || pay.payment_id} status=${pay.status}`);
  return {
    provider: 'dlocal', mock: false,
    payment_id: pay.id || pay.payment_id,
    redirect_url: pay.redirect_url,
    reference, method: channel, expires_in: 1800,
  };
}

/** 回调验签（L20）：官方 V2 通知形状——Signature 头（无前缀）、原文=X-Login+X-Date+rawBody（恒时比对）。
 *  旧 x-hash 形状（规范串 login|transKey|date、不含 body）只在 MOCK 态保留（端到端夹具），真实态是明确拒绝+诊断。
 *  签名细节在 dlocal/notifications.js（L20 专项）；此处委托并保持 verifySignature(headers, rawBody) 签名兼容。 */
function verifySignature(headers, rawBody) {
  const cfg = config();
  const notifications = require('./notifications');
  const r = notifications.verifyNotification(headers || {}, rawBody || Buffer.from(''), cfg);
  if (!r.ok) console.error('[dlocal/notify] rejected: ' + r.reason);
  return r.ok;
}

/** 回调解析（同构五字段）：
 *  dLocal JSON: { order_id, payment_id, status, currency, amount } */
function parseCallback(raw) {
  let j = null;
  try { j = JSON.parse(String(raw)); } catch { /* 非法体 */ }
  if (!j) return { pay_id: null, provider_txn_id: null, status: null, currency: null, amount: null };
  return {
    pay_id: j.order_id || null,
    provider_txn_id: j.payment_id != null ? String(j.payment_id) : null,
    status: j.status || null,
    currency: j.currency ? String(j.currency).toUpperCase() : null,
    amount: j.amount != null ? Number(j.amount) : null,
  };
}

module.exports = { name: 'dlocal', config, createDeposit, verifySignature, parseCallback, newReference };
