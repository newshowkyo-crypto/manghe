const { isProd } = require('./mock-guard')

function normalizeMxPhone(raw, { allowTestNumber = false } = {}) {
  const digits = String(raw || '').replace(/\D/g, '')
  // L62（G-95）：墨西哥移动号 1 前缀契约——52+1+10 位（wa.me 521 形）与 52+10 位（无 1）都清洗为库内 10 位
  if (digits.startsWith('521') && digits.slice(3).length === 10) return { ok: true, phone: digits.slice(3) }
  if (digits.startsWith('52') && digits.slice(2).length === 10) return { ok: true, phone: digits.slice(2) }
  if (digits.length === 10) return { ok: true, phone: digits }
  if (allowTestNumber && !isProd() && digits.length === 11 && digits.startsWith('1')) return { ok: true, phone: digits }
  return { ok: false, code: 'ERR_BAD_MOBILE' }
}

module.exports = { normalizeMxPhone }
