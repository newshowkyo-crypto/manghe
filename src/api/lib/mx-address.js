const { normalizeMxPhone } = require('./mx-phone')

const LIMITS = { name: 120, province: 80, city: 120, district: 120, detail: 240, postcode: 5 }
function validateAddress(input = {}) {
  if (!input || typeof input !== 'object') input = {} // M27：null/非对象按空地址处理（显式阻断不 throw——shipping 入口传 addr&&{...} 的 null 形态）
  const fields = ['name', 'phone', 'province', 'city', 'district', 'detail', 'postcode']
  for (const field of fields) {
    if (typeof input[field] !== 'string' || !input[field].trim()) return { ok: false, code: 'ERR_BAD_FIELD', msg: `ERR_BAD_FIELD: ${field} es obligatorio` }
    if (LIMITS[field] && input[field].trim().length > LIMITS[field]) return { ok: false, code: 'ERR_BAD_FIELD', msg: `ERR_BAD_FIELD: ${field} es demasiado largo` }
  }
  const phone = normalizeMxPhone(input.phone)
  if (!phone.ok) return { ok: false, code: 'ERR_BAD_PHONE', msg: 'ERR_BAD_PHONE: El teléfono debe tener 10 dígitos' }
  if (!/^\d{5}$/.test(input.postcode.trim())) return { ok: false, code: 'ERR_BAD_POSTCODE', msg: 'ERR_BAD_POSTCODE: El código postal debe tener 5 dígitos' }
  return { ok: true, value: { name: input.name.trim(), phone: phone.phone, province: input.province.trim(), city: input.city.trim(), district: input.district.trim(), detail: input.detail.trim(), postcode: input.postcode.trim(), is_default: input.is_default ? 1 : 0 } }
}
function normalizeAddressRow(row) { return row }
function createAddress(db, memberId, input) {
  const checked = validateAddress(input)
  if (!checked.ok) return checked
  return db.transaction(() => {
    const count = db.prepare('SELECT count(*) AS c FROM member_address WHERE member_id = ?').get(memberId).c
    const value = checked.value
    const isDefault = count === 0 || value.is_default ? 1 : 0
    if (isDefault) db.prepare('UPDATE member_address SET is_default = 0 WHERE member_id = ?').run(memberId)
    const result = db.prepare('INSERT INTO member_address (member_id, consignee, mobile, country, province, city, district, detail, postcode, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(memberId, value.name, value.phone, 'MX', value.province, value.city, value.district, value.detail, value.postcode, isDefault)
    return { ok: true, id: result.lastInsertRowid }
  })()
}
function ensureDefault(db, memberId) {
  const current = db.prepare('SELECT id FROM member_address WHERE member_id = ? AND is_default = 1 LIMIT 1').get(memberId)
  if (!current) {
    const oldest = db.prepare('SELECT id FROM member_address WHERE member_id = ? ORDER BY id ASC LIMIT 1').get(memberId)
    if (oldest) db.prepare('UPDATE member_address SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE member_id = ?').run(oldest.id, memberId)
  }
}
function updateAddress(db, memberId, id, input) {
  const checked = validateAddress(input)
  if (!checked.ok) return checked
  return db.transaction(() => {
    const value = checked.value
    const existing = db.prepare('SELECT id FROM member_address WHERE id = ? AND member_id = ?').get(id, memberId)
    if (!existing) return { ok: false, code: 'ERR_NOT_FOUND', msg: 'ERR_NOT_FOUND: Dirección no encontrada' }
    if (value.is_default) db.prepare('UPDATE member_address SET is_default = 0 WHERE member_id = ?').run(memberId)
    db.prepare('UPDATE member_address SET consignee = ?, mobile = ?, country = ?, province = ?, city = ?, district = ?, detail = ?, postcode = ?, is_default = ? WHERE id = ? AND member_id = ?').run(value.name, value.phone, 'MX', value.province, value.city, value.district, value.detail, value.postcode, value.is_default, id, memberId)
    ensureDefault(db, memberId)
    return { ok: true }
  })()
}
function deleteAddress(db, memberId, id) {
  return db.transaction(() => {
    const existing = db.prepare('SELECT is_default FROM member_address WHERE id = ? AND member_id = ?').get(id, memberId)
    if (!existing) return { ok: false, code: 'ERR_NOT_FOUND', msg: 'ERR_NOT_FOUND: Dirección no encontrada' }
    db.prepare('DELETE FROM member_address WHERE id = ? AND member_id = ?').run(id, memberId)
    ensureDefault(db, memberId)
    return { ok: true }
  })()
}
module.exports = { validateAddress, normalizeAddressRow, createAddress, updateAddress, deleteAddress, ensureDefault }
