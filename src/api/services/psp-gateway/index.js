// psp-gateway — 多国 PSP 聚合层（LOOP-E05 / D-E3 冻结决策；编排版：PSP_<CC> env 路由，不锁定 dLocal）
// Provider：mock=mx-psp 适配器（SPEI/OXXO/card/usdt，非生产）/ dlocal=dLocal 聚合 / generic=任意自有通道（D0）
// 通道限额=本币 minor unit（E04 currency 校验量纲）；红线：无供应商确认绝不伪造 paid（回调必须走验签）
const currency = require('../../lib/currency');
const mxAdapter = require('./mx-adapter');
const dlocal = require('./dlocal');
const generic = require('./generic');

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

// ==== PSP 编排层（多供应商可插拔，不锁定 dLocal）====
// Provider 注册表：mock=mx-psp 模拟（非生产）/ dlocal=dLocal 聚合 / generic=任意自有通道
//   （朋友的 D0 结算通道走 generic：填 GENERIC_PSP_BASE_URL/API_KEY/SECRET 即用）
const PSP_MODULES = { mock: mxAdapter, dlocal, generic };
const PSP_DEFAULTS = { MX: 'mock', CO: 'dlocal', CL: 'dlocal', PE: 'dlocal' };
const PSP_NAMES = Object.keys(PSP_MODULES);

/** 国别→PSP 编排解析：env PSP_<CC>=mock|dlocal|generic（缺省见 PSP_DEFAULTS）
 *  兼容：MX_PROVIDER=dlocal 等价 PSP_MX=dlocal（LOOP-J L04 老 env，不破坏既有部署） */
function resolvePsp(cc) {
  const c = String(cc || '').toUpperCase();
  const envVal = process.env['PSP_' + c];
  // mock=mx-psp 模拟通道，仅对 MX 有意义；其余国配 mock 视为无效回落缺省
  if (envVal && PSP_NAMES.includes(envVal) && (envVal !== 'mock' || c === 'MX')) return envVal;
  if (c === 'MX' && process.env.MX_PROVIDER === 'dlocal') return 'dlocal';
  return PSP_DEFAULTS[c] || null;
}

function providerByName(name) {
  return PSP_MODULES[name] || null;
}

/** 按 cc 解析 Provider 实例（编排路由；BR/AR 无缺省=未开放） */
function providerFor(cc) {
  const name = resolvePsp(cc);
  if (!name) return null;
  return name === 'mock' ? (PROVIDERS_BY_COUNTRY[cc] || null) : providerByName(name);
}

/** L04 兼容导出：MX 当前 Provider 名 */
function mxProviderName() {
  return resolvePsp('MX') || 'mock';
}

/** 展示用通道表：MX 走任一真实 Provider（dlocal/generic）时剔除 usdt（真实收款不存在假地址链上通道，D-J1） */
function channelsForCountry(cc) {
  const list = (CHANNELS_BY_COUNTRY[String(cc || '').toUpperCase()] || []).slice();
  const c = String(cc || '').toUpperCase();
  if (c === 'MX' && resolvePsp('MX') !== 'mock' && resolvePsp('MX') !== null) {
    return list.filter((ch) => ch.channel !== 'usdt');
  }
  return list;
}

function channelDef(country, channel) {
  const list = CHANNELS_BY_COUNTRY[String(country || '').toUpperCase()] || [];
  const def = list.find((c) => c.channel === channel);
  if (!def) { const e = new Error(`ERR_BAD_CHANNEL: ${country} no admite el canal ${channel}`); e.code = 'ERR_BAD_CHANNEL'; e.businessCode = 422; throw e; }
  return def;
}

function checkLimit(country, channel, amountMinor) {
  const def = channelDef(country, channel);
  if (!Number.isInteger(amountMinor) || amountMinor < def.min) {
    const e = new Error(`ERR_AMOUNT_MIN: mínimo ${def.min} en unidad menor`); e.code = 'ERR_AMOUNT_MIN'; e.businessCode = 422; throw e;
  }
  if (def.max && amountMinor > def.max) {
    const e = new Error(`ERR_AMOUNT_MAX: ${channel} tope ${def.max} en unidad menor`); e.code = 'ERR_AMOUNT_MAX'; e.businessCode = 422; throw e;
  }
  return def;
}

/** 创建充值单：返回通道凭证（含 country/currency/amount_minor）
 *  LOOP-I：async 化（真实 Provider 需网络调用；mock 同步返回值经 async 包装语义不变） */
async function createDeposit(country, channel, amountMinor, payId) {
  const cc = String(country || '').toUpperCase();
  const provider = providerFor(cc);
  if (!provider) { const e = new Error(`ERR_REGION_NOT_OPEN: ${country} no está habilitada`); e.code = 'ERR_REGION_NOT_OPEN'; e.businessCode = 422; throw e; }
  // L04（编排版）：MX 走任一真实 Provider 时禁 usdt（无真实链上收款，不得展示/受理）
  if (cc === 'MX' && resolvePsp('MX') !== 'mock' && channel === 'usdt') {
    const e = new Error(`ERR_CHANNEL_UNAVAILABLE_REAL: el cobro real de MX (${resolvePsp('MX')}) no ofrece canal USDT`);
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
  if (!provider) { const e = new Error(`ERR_REGION_NOT_OPEN: ${country} no está habilitada`); e.code = 'ERR_REGION_NOT_OPEN'; e.businessCode = 422; throw e; }
  return provider.parseCallback(raw);
}

/** 回调验签（转发到对应 Provider 的 verifySignature）——L20：rawBody 透传（dLocal 官方 Signature 头绑定原文） */
function verifySignature(country, headers, rawBody) {
  const cc = String(country || '').toUpperCase();
  const provider = providerFor(cc);
  if (!provider || !provider.verifySignature) return false;
  return provider.verifySignature(headers, rawBody);
}

// ==== 按 Provider 名直取（回调端点用，不经国别编排）====
function parseCallbackOf(name, raw) {
  const provider = providerByName(name);
  if (!provider) return { pay_id: null, provider_txn_id: null, status: null, currency: null, amount: null };
  return provider.parseCallback(raw);
}

function verifySignatureOf(name, headers, rawBody) {
  const provider = providerByName(name);
  if (!provider || !provider.verifySignature) return false;
  // generic 需要 rawBody 参与 HMAC；dlocal 只用头（多传忽略）
  return provider.verifySignature(headers, rawBody);
}

module.exports = { CHANNELS_BY_COUNTRY, PROVIDERS_BY_COUNTRY, PSP_MODULES, PSP_DEFAULTS, resolvePsp, providerFor, createDeposit, parseCallback, verifySignature, parseCallbackOf, verifySignatureOf, channelDef, checkLimit, channelsForCountry, mxProviderName };
