/**
 * 金额计算工具模块
 *
 * 金额在数据库中始终以“最小货币单位”的整数保存。
 * 元单位仅在边界处按币种小数位转换，不能固定按分（100）处理。
 * 例如：CNY/USD/EUR 为 2 位小数，JPY/KRW 为 0 位小数。
 */

const crypto = require('crypto');

// ISO 4217 常用币种小数位。未知币种保守使用 2 位，调用方可通过 currencyDecimals 覆盖。
const CURRENCY_DECIMALS = Object.freeze({
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
  BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0,
  KRW: 0, PYG: 0, RWF: 0, UGX: 0, UYI: 0, VND: 0, VUV: 0,
  XAF: 0, XOF: 0, XPF: 0,
});

function normalizeCurrency(currency) {
  return typeof currency === 'string' && currency.trim()
    ? currency.trim().toUpperCase()
    : null;
}

function currencyDecimals(currency) {
  const code = normalizeCurrency(currency);
  if (!code) return 2;
  if (Object.prototype.hasOwnProperty.call(CURRENCY_DECIMALS, code)) {
    return CURRENCY_DECIMALS[code];
  }
  return 2;
}

function unitFactor(currency) {
  const decimals = currencyDecimals(currency);
  if (!Number.isInteger(decimals) || decimals < 0) {
    throw new Error(`INVALID_CURRENCY_DECIMALS:${currency}`);
  }
  return 10 ** decimals;
}

/**
 * 将元单位金额转换为该币种最小单位的整数。
 * JPY/KRW 等 0 位币种会按整数舍入；CNY/USD 等保留分。
 */
function toCents(amount, currency = 'MXN') { // U25：缺省币=MX（白名单主币）
  if (typeof amount !== 'number' || !isFinite(amount)) return 0;
  const factor = unitFactor(currency);
  const scaled = amount * factor;
  // EPSILON 只修正浮点表示误差，不改变业务舍入规则。
  return Math.round(scaled + Math.sign(scaled) * Number.EPSILON);
}

/**
 * 将最小单位整数转换为元单位数字。
 * 0 位币种返回整数，2 位币种返回元值。
 */
function fromCents(cents, currency = 'MXN') { // U25
  if (typeof cents !== 'number' || !isFinite(cents)) return 0;
  const rounded = Math.round(cents);
  const factor = unitFactor(currency);
  return rounded / factor;
}

/** 按币种小数位舍入到最小单位。 */
function roundToCurrencyMinor(amount, currency = 'CNY') {
  if (typeof amount !== 'number' || !isFinite(amount)) return 0;
  return toCents(amount, currency);
}

/**
 * 按目标币种汇率把源币种最小单位换算为目标币种最小单位。
 * 示例：CNY 100 分（1 CNY）按 21 JPY/CNY → 21 JPY。
 */
function convertMinor(amountMinor, rate, fromCurrency, toCurrency) {
  if (typeof amountMinor !== 'number' || !isFinite(amountMinor)) return 0;
  if (typeof rate !== 'number' || !isFinite(rate) || rate < 0) {
    throw new Error('INVALID_EXCHANGE_RATE');
  }
  const amountMajor = fromCents(amountMinor, fromCurrency);
  const convertedMajor = amountMajor * rate;
  return toCents(convertedMajor, toCurrency);
}

/** 按币种小数位格式化，不混入其他展示符号。 */
function format(amount, currency = 'CNY') {
  if (typeof amount !== 'number' || !isFinite(amount)) return (0).toFixed(currencyDecimals(currency));
  return amount.toFixed(currencyDecimals(currency));
}

/** 安全乘法：先转最小单位，再乘整数数量。 */
function multiply(price, count, currency = 'CNY') {
  if (typeof price !== 'number' || typeof count !== 'number') return 0;
  if (!isFinite(price) || !isFinite(count)) return 0;
  const priceMinor = toCents(price, currency);
  const totalMinor = priceMinor * Math.round(count);
  return fromCents(totalMinor, currency);
}

/** 数据库中的最小单位整数乘数量，绝不经过元单位浮点。 */
function multiplyMinor(priceMinor, count) {
  if (typeof priceMinor !== 'number' || !Number.isFinite(priceMinor)) return 0;
  if (typeof count !== 'number' || !Number.isFinite(count)) return 0;
  return Math.round(priceMinor) * Math.round(count);
}

/** 安全加法：多个元单位金额相加。 */
function add(currency, ...amounts) {
  let totalMinor = 0;
  for (const amount of amounts) {
    if (typeof amount === 'number' && isFinite(amount)) {
      totalMinor += toCents(amount, currency);
    }
  }
  return fromCents(totalMinor, currency);
}

/** 安全减法：元单位金额相减。 */
function subtract(a, b, currency = 'CNY') {
  if (typeof a !== 'number' || typeof b !== 'number') return 0;
  if (!isFinite(a) || !isFinite(b)) return 0;
  return fromCents(toCents(a, currency) - toCents(b, currency), currency);
}

/** 解析金额字符串。 */
function parse(value) {
  if (typeof value === 'number') return isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const num = parseFloat(value);
    return isFinite(num) ? num : 0;
  }
  return 0;
}

function isValid(amount) {
  return typeof amount === 'number' && isFinite(amount) && amount >= 0;
}

module.exports = {
  CURRENCY_DECIMALS,
  currencyDecimals,
  unitFactor,
  toCents,
  fromCents,
  roundToCurrencyMinor,
  convertMinor,
  multiply,
  multiplyMinor,
  add,
  subtract,
  format,
  parse,
  isValid,
};
