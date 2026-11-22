// 汇率定时同步 + GeoIP（任务卡 K21 / 联调预备；E04 多币种扩展）
// fx：每小时刷 currency_rate 各币→USD；源 env FX_URL 可配，MOCK（无 env）写静态参考值
// 汇率职责收窄（D-E4）：只用于 admin 报表折 USD 与 channels USD 旁注——绝不进定价/入账/结算
const MOCK_RATES = { MXN: 18.5, COP: 3950, CLP: 950, PEN: 3.75 }; // 本币→1 USD 的汇率（1 USD = X 本币）
const fx = {
  MOCK_RATES,
  async sync(db) {
    const url = process.env.FX_URL || '';
    const out = {};
    for (const code of Object.keys(MOCK_RATES)) {
      let rate = MOCK_RATES[code]; // MOCK 默认（1 USD = rate 本币）
      let source = 'mock';
      if (url) {
        try {
          const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
          const j = await resp.json();
          // 形状自适应（LOOP-I J3）：
          //  A) base=本币（exchangerate.host）：j.rates.USD = 1 本币兑 USD → rate = 1/x
          //  B) base=USD（open.er-api.com / keyless）：j.rates[CODE] = 1 USD 兑本币 → rate = x（推荐，一个 URL 刷四币）
          if (j && j.rates && typeof j.rates[code] === 'number' && j.base_code === 'USD') {
            rate = j.rates[code]; source = 'fx_api_usd_base';
          } else if (j && j.rates && j.rates.USD) {
            rate = 1 / j.rates.USD; source = 'fx_api';
          } else {
            source = 'fx_unknown_shape';
          }
        } catch (e) { source = 'failed_keep_old'; }
      }
      const existing = db.prepare('SELECT rate FROM currency_rate WHERE from_code = ? AND to_code = ? ORDER BY id DESC LIMIT 1').get(code, 'USD');
      if (existing) {
        db.prepare("UPDATE currency_rate SET rate = ?, updated_at = datetime('now') WHERE from_code = ? AND to_code = 'USD'").run(rate, code);
      } else {
        db.prepare('INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES (?, ?, ?, datetime(\'now\'))').run(code, 'USD', rate);
      }
      out[code] = { rate, source };
    }
    return out;
  },
  start(db, intervalMs = 3600000) {
    const t = setInterval(() => { fx.sync(db).catch((e) => console.error('[fx-sync]', e.message)); }, intervalMs);
    t.unref && t.unref();
    fx.sync(db).catch(() => {});
    return t;
  },
  /** 读最新汇率（1 USD = X from_code）；无行返回 null（调用方跳过并标 fx_missing） */
  latest(db, fromCode) {
    const r = db.prepare('SELECT rate FROM currency_rate WHERE from_code = ? AND to_code = ? ORDER BY id DESC LIMIT 1').get(String(fromCode).toUpperCase(), 'USD');
    return r && r.rate > 0 ? r.rate : null;
  },
  /** minor（本币）→ USD 数值（报表折算；无汇率返回 null） */
  toUsd(db, currency, minor) {
    const rate = fx.latest(db, currency);
    if (!rate) return null;
    const c = require('../lib/currency');
    return c.toMajor(currency, minor) / rate;
  },
};

// GeoIP 简版中间件：X-Geo-Country 头优先 → 内置段表（简版示例）→ 默认 MX
const IP_TABLE = [
  { prefix: '201.', country: 'BR' },
  { prefix: '187.', country: 'BR' },
  { prefix: '189.', country: 'BR' },
  { prefix: '2804:', country: 'BR' },
];
function geoip(req, res, next) {
  let country = req.headers['x-geo-country'] || null;
  if (!country) {
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || '';
    const hit = IP_TABLE.find((r) => ip.startsWith(r.prefix));
    country = hit ? hit.country : 'MX';
  }
  req.geoCountry = String(country).toUpperCase();
  next();
}

module.exports = { fx, geoip, IP_TABLE };
