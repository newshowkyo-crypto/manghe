const { isProd } = require('./mock-guard')

function normalizeMxPhone(raw, { allowTestNumber = false } = {}) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.startsWith('52') && digits.slice(2).length === 10) return { ok: true, phone: digits.slice(2) }
  if (digits.length === 10) return { ok: true, phone: digits }
  if (allowTestNumber && !isProd() && digits.length === 11 && digits.startsWith('1')) return { ok: true, phone: digits }
  return { ok: false, code: 'ERR_BAD_MOBILE' }
}

module.exports = { normalizeMxPhone }
