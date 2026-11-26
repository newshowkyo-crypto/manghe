// money.js — 前端金额格式化镜像（E16，与 api lib/currency.js 同常量表）
export const CURRENCIES = {
  MXN: { code: 'MXN', minor: 2, symbol: 'MX$' },
  COP: { code: 'COP', minor: 0, symbol: 'COP$' },
  CLP: { code: 'CLP', minor: 0, symbol: 'CLP$' },
  PEN: { code: 'PEN', minor: 2, symbol: 'S/' },
  USD: { code: 'USD', minor: 2, symbol: 'US$' },
}

const thouDot = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, '.')   // COP/CLP（es-CO/CL 习惯）
const thouComma = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',') // MXN/PEN/USD（es-MX 习惯，与 toLocaleString('es-MX') 逐字节一致）

/** minor → 展示串（0 位币无小数点+点千分位；2 位币两位小数+逗号千分位） */
export function formatMinor(code, minor) {
  const d = CURRENCIES[String(code || 'MXN').toUpperCase()] || CURRENCIES.MXN
  const n = Number(minor)
  if (!Number.isInteger(n) || n < 0) return `${d.symbol}0`
  if (d.minor === 0) return `${d.symbol}${thouDot(n)}`
  const major = Math.floor(n / 100)
  const dec = String(n % 100).padStart(2, '0')
  return `${d.symbol}${thouComma(major)}.${dec}`
}

// ---- 全局活动币种（F02：currency-store 注入；默认 MXN=存量零回归） ----
export const COUNTRY_CURRENCY = { MX: 'MXN', CO: 'COP', CL: 'CLP', PE: 'PEN' }
let _active = 'MXN'
export function setActiveCurrency(code) {
  const c = String(code || 'MXN').toUpperCase()
  if (CURRENCIES[c]) _active = c
  return _active
}
export function getActiveCurrency() { return _active }
/** 活动币种格式化（组件模板/方法统一入口） */
export function fmtMinor(minor) { return formatMinor(_active, minor) }

export function majorToMinor(code, input) {
  const d = CURRENCIES[String(code || 'MXN').toUpperCase()] || CURRENCIES.MXN
  const value = String(input ?? '').trim()
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > d.minor) return null
  if (d.minor === 0 && fraction.length > 0) return null
  const digits = fraction.padEnd(d.minor, '0')
  const result = Number(whole) * (10 ** d.minor) + Number(digits || 0)
  return Number.isSafeInteger(result) ? result : null
}
export function symbolOf(code) {
  return (CURRENCIES[String(code || 'MXN').toUpperCase()] || CURRENCIES.MXN).symbol
}
