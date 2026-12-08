// 通用货币格式化工具 - V13（LOOP-V）：展示币由共享契约派生（src/api/lib/shared-currencies.js 单一事实源）。
// 关键契约：界面语言可以任意（13 语言），但**展示币必须落在交易白名单内**（MXN/COP/CLP/PEN/USD）——
// 不允许出现「界面显示 CNY/JPY 可支付而后端拒绝」的币种。非白名单 locale 一律回落本站主币 MXN。
// 展示币 ≠ 结算币：结算币由会员 currency_code 注册时锁定（API lib/currency.applyMemberCurrency）。

import { LOCALE_DISPLAY_CURRENCY, CURRENCIES } from './shared-currency-contract'

const SYMBOLS = Object.fromEntries(Object.entries(CURRENCIES).map(([code, def]) => [code, def.symbol]))
const LOCALES = Object.keys(LOCALE_DISPLAY_CURRENCY)

const DEFAULT_LOCALE = 'es-MX' // MX 站主币 MXN（J22）

/**
 * 获取当前 locale 的货币配置（展示币白名单内；未知回落 MXN）
 * @param {string} locale - 语言代码
 * @returns {object} 货币配置 { currency, symbol, locale }
 */
export function getCurrencyConfig(locale) {
  const code = LOCALE_DISPLAY_CURRENCY[locale] || 'MXN'
  return { currency: code, symbol: SYMBOLS[code], locale: locale || DEFAULT_LOCALE }
}

/**
 * 格式化货币金额
 * @param {number} value - 金额（单位：分）
 * @param {string} locale - 语言代码
 * @param {object} options - 格式化选项
 * @returns {string} 格式化后的货币字符串
 */
export function formatCurrency(value, locale, options = {}) {
  const config = getCurrencyConfig(locale)
  const {
    divideBy100 = true,  // 是否除以 100（分转元）
    decimals = 2,        // 小数位数
    showSymbol = true,   // 是否显示货币符号
    useIntl = false,     // 是否使用 Intl.NumberFormat
  } = options

  if (value === null || value === undefined || isNaN(value)) {
    return showSymbol ? `${config.symbol}0.${'0'.repeat(decimals)}` : `0.${'0'.repeat(decimals)}`
  }

  // R26-P1-01: 强制转数值（处理合法数值字符串）
  const numValue = Number(divideBy100 ? Number(value) / 100 : value)
  if (!Number.isFinite(numValue)) {
    return showSymbol ? `${config.symbol}0.${'0'.repeat(decimals)}` : `0.${'0'.repeat(decimals)}`
  }

  if (useIntl) {
    try {
      return new Intl.NumberFormat(config.locale, {
        style: 'currency',
        currency: config.currency,
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(numValue)
    } catch (e) {
      // Intl 不支持时回退到手动格式化
    }
  }

  const formatted = numValue.toFixed(decimals)
  return showSymbol ? `${config.symbol}${formatted}` : formatted
}

/**
 * 获取当前 locale 的货币符号
 * @param {string} locale - 语言代码
 * @returns {string} 货币符号
 */
export function getCurrencySymbol(locale) {
  const config = getCurrencyConfig(locale)
  return config.symbol
}

/**
 * 格式化日期
 * @param {Date|string|number} date - 日期
 * @param {string} locale - 语言代码
 * @param {object} options - 格式化选项
 * @returns {string} 格式化后的日期字符串
 */
export function formatDate(date, locale, options = {}) {
  if (!date) return ''

  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return ''

  try {
    return new Intl.DateTimeFormat(locale || DEFAULT_LOCALE, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...options,
    }).format(d)
  } catch (e) {
    // 回退到简单格式
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
}

/**
 * 格式化日期时间
 * @param {Date|string|number} date - 日期
 * @param {string} locale - 语言代码
 * @returns {string} 格式化后的日期字符串
 */
export function formatDateTime(date, locale) {
  return formatDate(date, locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

/**
 * 格式化数字（带千位分隔符）
 * @param {number} value - 数字
 * @param {string} locale - 语言代码
 * @param {number} decimals - 小数位数
 * @returns {string} 格式化后的数字字符串
 */
export function formatNumber(value, locale, decimals = 2) {
  if (value === null || value === undefined || isNaN(value)) return '0'

  // R26-P1-01: 强制转数值
  const numValue = Number(value)
  if (!Number.isFinite(numValue)) return '0'

  try {
    return new Intl.NumberFormat(locale || DEFAULT_LOCALE, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(numValue)
  } catch (e) {
    return numValue.toFixed(decimals)
  }
}

export default {
  getCurrencyConfig,
  formatCurrency,
  getCurrencySymbol,
  formatDate,
  formatDateTime,
  formatNumber,
}
