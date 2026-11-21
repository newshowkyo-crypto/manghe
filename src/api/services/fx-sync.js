// 汇率定时同步 + GeoIP（任务卡 K21 / 联调预备）
// fx：每小时刷 currency_rate MXN→USD；源 env FX_URL 可配，MOCK（无 env）写静态 18.5
const fx = {
  async sync(db) {
    const url = process.env.FX_URL || '';
    let rate = 18.5; // MOCK 默认
    let source = 'mock';
    if (url) {
      try {
        const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
        const j = await resp.json();
        if (j && j.rates && j.rates.USD) { rate = 1 / j.rates.USD; source = 'fx_api'; }
        else if (j && j.MXN) { rate = 1 / j.MXN; source = 'fx_api'; }
      } catch (e) { source = 'failed_keep_old'; }
    }
    const existing = db.prepare("SELECT rate FROM currency_rate WHERE from_code = 'MXN' AND to_code = 'USD' ORDER BY id DESC LIMIT 1").get();
    if (existing) {
      db.prepare("UPDATE currency_rate SET rate = ?, updated_at = datetime('now') WHERE from_code = 'MXN' AND to_code = 'USD'").run(rate);
    } else {
      db.prepare(`INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('MXN', 'USD', ?, datetime('now'))`).run(rate);
    }
    return { rate, source };
  },
  start(db, intervalMs = 3600000) {
    const t = setInterval(() => { fx.sync(db).catch((e) => console.error('[fx-sync]', e.message)); }, intervalMs);
    t.unref && t.unref();
    fx.sync(db).catch(() => {});
    return t;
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
