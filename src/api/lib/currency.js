// currency.js — 多币种底座（LOOP-E04 / D-E1 冻结决策）
// 全链金额=本币 minor unit 整数 BIGINT：MXN/PEN 2 位小数（×100），COP/CLP 0 位（整数元）
// 商户利一律 Math.floor；格式化按国别（0 位币不带小数点）
const CURRENCIES = {
  MXN: { code: 'MXN', minor: 2, symbol: 'MX$' },
  COP: { code: 'COP', minor: 0, symbol: 'COP$' },
  CLP: { code: 'CLP', minor: 0, symbol: 'CLP$' },
  PEN: { code: 'PEN', minor: 2, symbol: 'S/' },
  USD: { code: 'USD', minor: 2, symbol: 'US$' },
};

function isSupported(code) {
  return !!CURRENCIES[String(code || '').toUpperCase()];
}

function def(code) {
  const c = CURRENCIES[String(code || '').toUpperCase()];
  if (!c) { const e = new Error('ERR_CURRENCY: moneda no admitida ' + code); e.code = 'ERR_CURRENCY'; e.businessCode = 422; throw e; }
  return c;
}

/** 大面值 → minor unit（整数；COP/CLP 直接整数；其余 ×100）。非整数小数一律 floor（商户利） */
function toMinor(code, major) {
  const d = def(code);
  const n = Number(major);
  if (!Number.isFinite(n) || n < 0) { const e = new Error('ERR_AMOUNT: monto no válido'); e.code = 'ERR_AMOUNT'; e.businessCode = 422; throw e; }
  return d.minor === 0 ? Math.floor(n) : Math.floor(n * 100);
}

/** minor → 大面值数值（仅展示层用，入账禁止） */
function toMajor(code, minor) {
  const d = def(code);
  const n = Number(minor);
  if (!Number.isInteger(n) || n < 0) { const e = new Error('ERR_AMOUNT: minor debe ser un entero no negativo'); e.code = 'ERR_AMOUNT'; e.businessCode = 422; throw e; }
  return d.minor === 0 ? n : n / 100;
}

/** minor → 展示串（N31：与前端 h5 utils/money.js 逐字节一致——0 位币点千分位无小数；2 位币逗号千分位+点小数） */
function formatMinor(code, minor) {
  const d = def(code);
  const n = Number(minor);
  if (!Number.isInteger(n) || n < 0) { const e = new Error('ERR_AMOUNT: minor debe ser un entero no negativo'); e.code = 'ERR_AMOUNT'; e.businessCode = 422; throw e; }
  const thouDot = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, '.');   // COP/CLP
  const thouComma = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ','); // MXN/PEN/USD
  if (d.minor === 0) return `${d.symbol}${thouDot(n)}`;
  const major = Math.floor(n / 100);
  const dec = String(n % 100).padStart(2, '0');
  return `${d.symbol}${thouComma(major)}.${dec}`;
}

/** 国家 → 币种（D-E1 绑定表；开放白名单四国） */
const COUNTRY_CURRENCY = { MX: 'MXN', CO: 'COP', CL: 'CLP', PE: 'PEN' };
function currencyForCountry(cc) {
  return COUNTRY_CURRENCY[String(cc || '').toUpperCase()] || null;
}

/** 注册时锁定会员币种（E08/D-E1）：开放白名单国按映射，其余一律 MXN；锁定后不可改 */
function applyMemberCurrency(db, memberId, country) {
  const cc = String(country || '').toUpperCase();
  const code = COUNTRY_CURRENCY[cc] || 'MXN';
  db.prepare('UPDATE member SET currency_code = ? WHERE id = ?').run(code, memberId);
  return code;
}

/** 从请求解析国别（与 attribution E03 同源优先级：ctry query > X-Geo-Country 头 > geoip 中间件 > MX） */
function countryFromReq(req) {
  const q = (req && req.query) || {};
  const h = (req && req.headers) || {};
  return String(q.ctry || h['x-geo-country'] || (req && req.geoCountry) || 'MX').toUpperCase();
}

module.exports = { CURRENCIES, COUNTRY_CURRENCY, isSupported, toMinor, toMajor, formatMinor, currencyForCountry, applyMemberCurrency, countryFromReq };
