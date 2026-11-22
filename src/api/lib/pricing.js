// pricing.js — 国别定价解析层（LOOP-E09 / D-E2 冻结决策）
// MX 不落表：country='MX' 恒走现行 mx 配置（零漂移=e2e 不破的根基）
// 非 MX：country_price/goods_price 表读价；盒价行缺失=该国未上架→422；品行缺失=按参考汇率换算兜底
//   （兜底理由：过滤缺行品会破坏 odds Σ=10000 红线——整品过滤禁用，缺行换算保 odds 完整）
const currency = require('./currency');

const MOCK_RATES = { MXN: 18.5, COP: 3950, CLP: 950, PEN: 3.75 }; // 与 fx-sync/021 同源

function friendlyRound(code, minor) {
  if (code === 'COP') return Math.round(minor / 1000) * 1000;
  if (code === 'CLP') return Math.round(minor / 100) * 100;
  if (code === 'PEN') return Math.round(minor / 50) * 50;
  return Math.round(minor);
}

/** MXN minor → 目标国 minor（运行时兜底换算；正式价以表为准） */
function convertFromMx(code, mxMinor) {
  // code=国别（CO/CL/PE）→ 先映射币种再查汇率（MOCK_RATES 键=币种，防 undefined→NaN 静默吞行）
  const cc = currency.COUNTRY_CURRENCY[code] || code;
  const major = mxMinor / 100;
  const targetMajor = (major / MOCK_RATES.MXN) * MOCK_RATES[cc];
  const targetMinor = cc === 'COP' || cc === 'CLP' ? targetMajor : targetMajor * 100;
  return friendlyRound(cc, targetMinor);
}

/** 会员国别（country_code 缺省 MX） */
function countryOf(db, memberId) {
  const m = db.prepare('SELECT country_code FROM member WHERE id = ?').get(memberId);
  return String((m && m.country_code) || 'MX').toUpperCase();
}

/** 盒价：MX 返回 null（调用方走现行价）；非 MX 返回表价，无行→null（上层 422 未上架） */
function boxPrice(db, boxId, country) {
  const cc = String(country || 'MX').toUpperCase();
  if (cc === 'MX') return null;
  const row = db.prepare('SELECT price_minor FROM country_price WHERE box_id = ? AND country = ?').get(boxId, cc);
  return row ? row.price_minor : null;
}

/** 品价值覆盖表：MX 返回 null；非 MX 返回 Map(bg_id→value_minor)，缺行项不在 Map 内 */
function goodsOverride(db, boxId, country) {
  const cc = String(country || 'MX').toUpperCase();
  if (cc === 'MX') return null;
  const rows = boxId
    ? db.prepare('SELECT bg_id, value_minor FROM goods_price WHERE bg_id IN (SELECT id FROM blind_box_goods WHERE box_id = ?) AND country = ?').all(boxId, cc)
    : [];
  return new Map(rows.map((r) => [r.bg_id, r.value_minor]));
}

/** 单品价值：非 MX 优先表价，缺行按汇率兜底（保 odds Σ=10000 完整性） */
function goodsValue(db, bgId, country, mxFallbackMinor) {
  const cc = String(country || 'MX').toUpperCase();
  if (cc === 'MX') return mxFallbackMinor;
  const row = db.prepare('SELECT value_minor FROM goods_price WHERE bg_id = ? AND country = ?').get(bgId, cc);
  return row ? row.value_minor : convertFromMx(cc, mxFallbackMinor);
}

function notAvailable() {
  const e = new Error('ERR_BOX_NOT_AVAILABLE_IN_REGION: caja no disponible en tu región');
  e.code = 'ERR_BOX_NOT_AVAILABLE_IN_REGION';
  e.businessCode = 422;
  throw e;
}

/**
 * 盒+品定价应用（E09 统一入口）
 * @param country 'MX' → 原样返回（零变化）；非 MX → 盒价换表价（无行 422 未上架）、品价换表价（缺行兜底换算）
 * @returns {priceCents, items}（字段名沿用 *_cents 语义=本币 minor unit）
 */
function applyBox(db, boxId, country, { priceCents, items }) {
  const cc = String(country || 'MX').toUpperCase();
  if (cc === 'MX') return { priceCents, items };
  if (!currency.currencyForCountry(cc)) notAvailable();
  const priced = boxPrice(db, boxId, cc);
  if (!priced) notAvailable();
  const ov = goodsOverride(db, boxId, cc);
  const newItems = items.map((i) => (ov && ov.has(i.bg_id)
    ? { ...i, value_cents: ov.get(i.bg_id) }
    : { ...i, value_cents: convertFromMx(cc, i.value_cents) }));
  return { priceCents: priced, items: newItems };
}

module.exports = { countryOf, boxPrice, goodsOverride, goodsValue, applyBox, convertFromMx, MOCK_RATES, friendlyRound };
