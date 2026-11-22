// psp-gateway — 多国 PSP 聚合层（LOOP-E05 / D-E3 冻结决策）
// Provider 注册表按国家路由：MX=mx-psp 适配器（SPEI/OXXO/card/usdt），CO/CL/PE=dLocal 聚合
// 通道限额=本币 minor unit（E04 currency 校验量纲）；红线：无供应商确认绝不伪造 paid（回调必须走验签）
const currency = require('../../lib/currency');
const mxAdapter = require('./mx-adapter');
const dlocal = require('./dlocal');

// 各国可用通道与限额（minor unit；初值为运营占位，可在 track_settings 覆盖——E15 接配置）
const CHANNELS_BY_COUNTRY = {
  MX: [
    { channel: 'spei', min: 1000, max: 800000, deposit_only: false },
    { channel: 'oxxo', min: 1000, max: 1000000, deposit_only: true },
    { channel: 'card', min: 1000, max: null, deposit_only: false },
    { channel: 'usdt', min: 1000, max: null, deposit_only: false },
  ],
  CO: [
    { channel: 'pse', min: 5000, max: 20000000, deposit_only: true },
    { channel: 'nequi', min: 5000, max: 2000000, deposit_only: true },
    { channel: 'card', min: 5000, max: null, deposit_only: false },
    { channel: 'usdt', min: 5000, max: null, deposit_only: false },
  ],
  CL: [
    { channel: 'webpay', min: 500, max: 500000, deposit_only: true },
    { channel: 'servipag', min: 500, max: 500000, deposit_only: true },
    { channel: 'card', min: 500, max: null, deposit_only: false },
    { channel: 'usdt', min: 500, max: null, deposit_only: false },
  ],
  PE: [
    { channel: 'yape', min: 500, max: 2000000, deposit_only: true },
    { channel: 'plin', min: 500, max: 2000000, deposit_only: true },
    { channel: 'card', min: 500, max: null, deposit_only: false },
    { channel: 'usdt', min: 500, max: null, deposit_only: false },
  ],
};

const PROVIDERS_BY_COUNTRY = { MX: mxAdapter, CO: dlocal, CL: dlocal, PE: dlocal };

// L04：MX 收款 Provider 切换（MX_PROVIDER=dlocal → MX 单走 dLocal 托管页；缺省 mock=mx-psp 模拟四通道）
function mxProviderName() {
  return process.env.MX_PROVIDER === 'dlocal' ? 'dlocal' : 'mock';
}
/** 按 cc 解析 Provider（MX 在 dlocal 模式下动态路由到 dLocal；其余按注册表） */
function providerFor(cc) {
  if (cc === 'MX' && mxProviderName() === 'dlocal') return dlocal;
  return PROVIDERS_BY_COUNTRY[cc] || null;
}
/** 展示用通道表：MX dlocal 真实态剔除 usdt（真实收款不存在假地址链上通道，D-J1） */
function channelsForCountry(cc) {
  const list = (CHANNELS_BY_COUNTRY[String(cc || '').toUpperCase()] || []).slice();
  if (String(cc).toUpperCase() === 'MX' && mxProviderName() === 'dlocal') {
    return list.filter((c) => c.channel !== 'usdt');
  }
  return list;
}

function channelDef(country, channel) {
  const list = CHANNELS_BY_COUNTRY[String(country || '').toUpperCase()] || [];
  const def = list.find((c) => c.channel === channel);
  if (!def) { const e = new Error(`ERR_BAD_CHANNEL: ${country} 不支持通道 ${channel}`); e.code = 'ERR_BAD_CHANNEL'; e.businessCode = 422; throw e; }
  return def;
}

function checkLimit(country, channel, amountMinor) {
  const def = channelDef(country, channel);
  if (!Number.isInteger(amountMinor) || amountMinor < def.min) {
    const e = new Error(`ERR_AMOUNT_MIN: 最低 ${def.min} minor unit`); e.code = 'ERR_AMOUNT_MIN'; e.businessCode = 422; throw e;
  }
  if (def.max && amountMinor > def.max) {
    const e = new Error(`ERR_AMOUNT_MAX: ${channel} 上限 ${def.max} minor unit`); e.code = 'ERR_AMOUNT_MAX'; e.businessCode = 422; throw e;
  }
  return def;
}

/** 创建充值单：返回通道凭证（含 country/currency/amount_minor）
 *  LOOP-I：async 化（dLocal 真实态需网络调用；mx-psp/其余同步返回值经 async 包装语义不变） */
async function createDeposit(country, channel, amountMinor, payId) {
  const cc = String(country || '').toUpperCase();
  const provider = providerFor(cc);
  if (!provider) { const e = new Error(`ERR_REGION_NOT_OPEN: ${country} 未开放`); e.code = 'ERR_REGION_NOT_OPEN'; e.businessCode = 422; throw e; }
  // L04：MX dlocal 真实态禁 usdt（无真实链上收款，不得展示/受理）
  if (cc === 'MX' && mxProviderName() === 'dlocal' && channel === 'usdt') {
    const e = new Error('ERR_CHANNEL_UNAVAILABLE_REAL: MX 真实收款（dLocal）不提供 USDT 通道');
    e.code = 'ERR_CHANNEL_UNAVAILABLE_REAL'; e.businessCode = 422; throw e;
  }
  const def = checkLimit(cc, channel, amountMinor);
  const voucher = await provider.createDeposit(payId, channel, amountMinor, cc);
  return { country: cc, currency: currency.currencyForCountry(cc), channel, amount_minor: amountMinor, deposit_only: def.deposit_only, ...voucher };
}

/** 回调解析（各国同构：pay_id/provider_txn_id/status/currency/amount） */
function parseCallback(country, raw) {
  const cc = String(country || '').toUpperCase();
  const provider = providerFor(cc);
  if (!provider) { const e = new Error(`ERR_REGION_NOT_OPEN: ${country} 未开放`); e.code = 'ERR_REGION_NOT_OPEN'; e.businessCode = 422; throw e; }
  return provider.parseCallback(raw);
}

/** 回调验签（转发到对应 Provider 的 verifySignature） */
function verifySignature(country, headers) {
  const cc = String(country || '').toUpperCase();
  const provider = providerFor(cc);
  if (!provider || !provider.verifySignature) return false;
  return provider.verifySignature(headers);
}

module.exports = { CHANNELS_BY_COUNTRY, PROVIDERS_BY_COUNTRY, createDeposit, parseCallback, verifySignature, channelDef, checkLimit, channelsForCountry, mxProviderName };
