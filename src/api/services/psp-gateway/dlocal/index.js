// dLocal 聚合适配器（LOOP-E05 骨架 / D-E3）
// CO/CL/PE 本地通道（pse/nequi/webpay/servipag/yape/plin）+ card/usdt 统一走 dLocal 凭证形状
// env DLOCAL_LOGIN/DLOCAL_TRANS_KEY/DLOCAL_SECRET 未配=DLOCAL_MOCK 态（sandbox 形状凭证，标 [dlocal-mock]）
// 红线：无真实供应商确认绝不伪造 paid——真实回调必须走 verifySignature（E07 端点）
const crypto = require('crypto');
const currency = require('../../../lib/currency');
const client = require('./client');
const { HOSTS } = require('./client');

function config() {
  const login = process.env.DLOCAL_LOGIN || '';
  const transKey = process.env.DLOCAL_TRANS_KEY || '';
  const secret = process.env.DLOCAL_SECRET || '';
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

/** 回调验签：dLocal 规范头 x-login / x-trans-key / x-date / x-hash
 *  hash = HMAC-SHA256(secret, `${login}|${transKey}|${date}`) hex，timingSafeEqual 比对
 *  MOCK 态：DLOCAL_MOCK=on 时接受 dev-dlocal-secret 测试签名（E18 sandbox 验收） */
function verifySignature(headers) {
  const cfg = config();
  const login = headers['x-login'] || '';
  const transKey = headers['x-trans-key'] || '';
  const date = headers['x-date'] || '';
  const hash = headers['x-hash'] || '';
  if (!hash || !date) return false;
  if (cfg.realReady && (login !== cfg.login || transKey !== cfg.transKey)) return false;
  const expected = crypto.createHmac('sha256', cfg.secret).update(`${login}|${transKey}|${date}`).digest('hex');
  const a = Buffer.from(expected, 'utf-8');
  const b = Buffer.from(String(hash), 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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
