// dLocal 聚合适配器（LOOP-E05 骨架 / D-E3）
// CO/CL/PE 本地通道（pse/nequi/webpay/servipag/yape/plin）+ card/usdt 统一走 dLocal 凭证形状
// env DLOCAL_LOGIN/DLOCAL_TRANS_KEY/DLOCAL_SECRET 未配=DLOCAL_MOCK 态（sandbox 形状凭证，标 [dlocal-mock]）
// 红线：无真实供应商确认绝不伪造 paid——真实回调必须走 verifySignature（E07 端点）
const crypto = require('crypto');
const currency = require('../../../lib/currency');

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

/** 创建充值单（sandbox MOCK：生成托管页 URL 形状凭证） */
function createDeposit(payId, channel, amountMinor, country) {
  const cfg = config();
  const cc = String(country).toUpperCase();
  const currencyCode = currency.currencyForCountry(cc);
  const reference = newReference();
  if (cfg.mock) console.log(`[dlocal-mock] createDeposit ${cc}/${channel} amount=${amountMinor} pay=${payId}`);
  const host = cfg.mock ? 'https://sandbox.dlocal.com' : 'https://api.dlocal.com';
  return {
    provider: 'dlocal',
    mock: cfg.mock,
    redirect_url: `${host}/pay?ref=${reference}&pid=${encodeURIComponent(payId)}&c=${cc.toLowerCase()}`,
    reference,
    method: channel,
    expires_in: 1800,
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
