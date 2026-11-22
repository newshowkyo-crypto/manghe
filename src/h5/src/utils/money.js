// money.js — 前端金额格式化镜像（E16，与 api lib/currency.js 同常量表）
export const CURRENCIES = {
  MXN: { code: 'MXN', minor: 2, symbol: 'MX$' },
  COP: { code: 'COP', minor: 0, symbol: 'COP$' },
  CLP: { code: 'CLP', minor: 0, symbol: 'CLP$' },
  PEN: { code: 'PEN', minor: 2, symbol: 'S/' },
  USD: { code: 'USD', minor: 2, symbol: 'US$' },
}

const thou = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** minor → 展示串（0 位币无小数点；2 位币两位小数；千分位点分隔=西语习惯） */
export function formatMinor(code, minor) {
  const d = CURRENCIES[String(code || 'MXN').toUpperCase()] || CURRENCIES.MXN
  const n = Number(minor)
  if (!Number.isInteger(n) || n < 0) return `${d.symbol}0`
  return d.minor === 0 ? `${d.symbol}${thou(n)}` : `${d.symbol}${thou(Math.floor(n / 100))}.${String(n % 100).padStart(2, '0')}`
}

export function symbolOf(code) {
  return (CURRENCIES[String(code || 'MXN').toUpperCase()] || CURRENCIES.MXN).symbol
}
