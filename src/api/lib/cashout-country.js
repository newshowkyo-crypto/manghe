// cashout-country.js — 出金国别策略（LOOP-E12 / D-E12）
// 每国：账号类型+校验器/手续费/最低额（minor unit 初值=运营占位，可被 track_settings.cashout 按国覆盖）
// 校验器独立函数+单测；未知国 422；MX CLABE 模37 算法本体不动（lib/cashout.js validateClabe）
const POLICIES = {
  MX: { account: 'clabe', label: 'CLABE', fee: 1500, min: 20000, kyc: 'uma' },
  CO: { account: 'nequi_phone', label: 'Nequi (celular)', fee: 300000, min: 2000000, kyc: 'sagra_laft' },     // COP minor：费 COP$3.000 / 最低 COP$2.000.000
  CL: { account: 'email_rut', label: 'Transferencia (RUT)', fee: 100000, min: 1000000, kyc: 'uaf' },          // CLP：费 CLP$1.000 / 最低 CLP$1.000.000
  PE: { account: 'cci', label: 'CCI', fee: 500, min: 5000, kyc: 'sbs' },                                       // PEN minor：费 S/5.00 / 最低 S/50.00
};

function policyFor(country) {
  const cc = String(country || '').toUpperCase();
  const p = POLICIES[cc];
  if (!p) { const e = new Error('ERR_REGION_NOT_SUPPORTED: region no soportada para retiros'); e.code = 'ERR_REGION_NOT_SUPPORTED'; e.businessCode = 422; throw e; }
  return { country: cc, ...p };
}

/** CO 手机：去 +57 前缀后 10 位数字（3xx 开头） */
function validateCoPhone(v) {
  let s = String(v || '').replace(/[^\d]/g, '');
  if (s.length === 12 && s.startsWith('57')) s = s.slice(2);
  return /^3\d{9}$/.test(s);
}

/** CL RUT：7-8 位数字 + 校验位（0-9/K），模 11 */
function validateClRut(v) {
  const s = String(v || '').toUpperCase().replace(/[.\-\s]/g, '');
  const m = s.match(/^(\d{7,8})([\dK])$/);
  if (!m) return false;
  const body = m[1];
  let sum = 0, factor = 2;
  for (let i = body.length - 1; i >= 0; i--) { sum += Number(body[i]) * factor; factor = factor === 7 ? 2 : factor + 1; }
  const rest = 11 - (sum % 11);
  const dv = rest === 11 ? '0' : rest === 10 ? 'K' : String(rest);
  return dv === m[2];
}

/** PE CCI：20 位数字（含账户/机构校验段，初版仅长度+数字） */
function validatePeCci(v) {
  return /^\d{20}$/.test(String(v || ''));
}

function validateAccount(country, value) {
  const cc = String(country || '').toUpperCase();
  if (cc === 'MX') return null; // MX 走 lib/cashout.js validateClabe（模37 本体保留）
  if (cc === 'CO') return validateCoPhone(value) ? null : 'ERR_BAD_NEQUI: celular Nequi inválido (3XX XXX XXXX)';
  if (cc === 'CL') return validateClRut(value) ? null : 'ERR_BAD_RUT: RUT inválido';
  if (cc === 'PE') return validatePeCci(value) ? null : 'ERR_BAD_CCI: CCI debe tener 20 dígitos';
  return 'ERR_REGION_NOT_SUPPORTED';
}

/** 运营覆盖层：track_settings.cashout_country={"CO":{"fee":...,"min":...}} */
function effectivePolicy(db, country) {
  const p = policyFor(country);
  try {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'cashout_country'").get();
    if (row) {
      const ov = JSON.parse(row.value)[p.country];
      if (ov) return { ...p, ...ov };
    }
  } catch { /* 默认 */ }
  return p;
}

module.exports = { POLICIES, policyFor, effectivePolicy, validateAccount, validateCoPhone, validateClRut, validatePeCci };
