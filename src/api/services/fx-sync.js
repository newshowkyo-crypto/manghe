// 汇率定时同步 + GeoIP（任务卡 K21 / 联调预备；E04 多币种扩展；L02 GeoIP 修正）
// fx：每小时刷 currency_rate 各币→USD；源 env FX_URL 可配，MOCK（无 env）写静态参考值
// 汇率职责收窄（D-E4）：只用于 admin 报表折 USD 与 channels USD 旁注——绝不进定价/入账/结算
const fs = require('fs');
const credentials = require('../lib/credential-resolver');
const MOCK_RATES = { MXN: 18.5, COP: 3950, CLP: 950, PEN: 3.75 }; // 本币→1 USD 的汇率（1 USD = X 本币）
const fx = {
  MOCK_RATES,
  async sync(db) {
    const url = credentials.readRuntime('FX_URL');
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
  /** 读最新汇率（1 USD = X from_code）；无行或过期（>25h——同步周期 1h 的宽限上限）返回 null（调用方跳过并标 fx_missing） */
  latest(db, fromCode) {
    const r = db.prepare("SELECT rate, updated_at FROM currency_rate WHERE from_code = ? AND to_code = ? ORDER BY id DESC LIMIT 1").get(String(fromCode).toUpperCase(), 'USD');
    if (!r || !(r.rate > 0)) return null;
    // L59（G-90e）：过期汇率拒用——陈旧价展示错误金额比缺价更糟；同步失败 25h 内仍可用（容忍单次失败重试窗）
    const ageMs = Date.now() - new Date(r.updated_at.replace(' ', 'T') + 'Z').getTime();
    if (!Number.isFinite(ageMs) || ageMs > 25 * 3600 * 1000) return null;
    return r.rate;
  },
  /** minor（本币）→ USD 数值（报表折算；无汇率返回 null） */
  toUsd(db, currency, minor) {
    const rate = fx.latest(db, currency);
    if (!rate) return null;
    const c = require('../lib/currency');
    return c.toMajor(currency, minor) / rate;
  },
};

// GeoIP 中间件（L02 修正）：X-Geo-Country 头优先（nginx/CDN 注入）→ 可选精确 CIDR 文件 → 默认 MX
// 旧实现按整 /8 前缀猜国别（201./187./189. 判 BR）已删除：这些段被拉美多国运营商分割持有，
// Telmex（AS8151，墨西哥最大 ISP）约 98% 的 IPv4 段落其中（RIPEstat 2026-11-22 核对），
// 会把墨西哥用户误判成 BR 触发硬拦截页。2804:（v6）同样无法整段确权，一并删除。
// 合规红线不变：BR 访客靠「反代注入 X-Geo-Country: BR」或 GEOIP_CIDR_FILE 精确段拦截（region-policy 消费 geoCountry）。
const IP_TABLE = []; // deprecated：整 /8 前缀表已废弃（L02），保留空导出兼容旧 require
let CIDR_CACHE = { file: null, table: [] };
function loadCidrTable() {
  const f = process.env.GEOIP_CIDR_FILE || '';
  if (f === CIDR_CACHE.file) return CIDR_CACHE.table;
  const table = [];
  if (f) {
    try {
      const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
      for (const r of Array.isArray(raw) ? raw : []) {
        if (r && r.cidr && r.country) table.push({ cidr: String(r.cidr), country: String(r.country).toUpperCase() });
      }
    } catch (e) { console.error('[geoip] error al leer GEOIP_CIDR_FILE:', e.message); }
  }
  CIDR_CACHE = { file: f, table };
  return table;
}
function _resetCidrCache() { CIDR_CACHE = { file: null, table: [] }; }

function v4ToInt(ip) {
  const m = String(ip).match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  return ((+m[1] << 24) | (+m[2] << 16) | (+m[3] << 8) | +m[4]) >>> 0;
}
/** 精确 CIDR 匹配（IPv4 位运算；IPv6 仅前缀字面）。未命中返回 null */
function matchCidr(ip, table) {
  const t = table || loadCidrTable();
  for (const r of t) {
    if (r.cidr.includes(':')) {
      if (String(ip || '').toLowerCase().startsWith(r.cidr.toLowerCase().split('/')[0])) return r.country;
      continue;
    }
    const slash = r.cidr.indexOf('/');
    const net = slash === -1 ? r.cidr : r.cidr.slice(0, slash);
    const a = v4ToInt(ip); const b = v4ToInt(net);
    if (a === null || b === null) continue;
    const n = Math.min(slash === -1 ? 32 : parseInt(r.cidr.slice(slash + 1), 10) || 0, 32);
    const mask = n === 0 ? 0 : (0xFFFFFFFF << (32 - n)) >>> 0;
    if ((a & mask) === (b & mask)) return r.country;
  }
  return null;
}
function geoip(req, res, next) {
  let country = req.headers['x-geo-country'] || null;
  if (!country) {
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || '';
    country = matchCidr(ip) || 'MX';
  }
  req.geoCountry = String(country).toUpperCase();
  next();
}

module.exports = { fx, geoip, IP_TABLE, matchCidr, loadCidrTable, _resetCidrCache };
