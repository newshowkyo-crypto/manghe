// 归因服务（任务卡 J08 / M11+M21）
// click_id 全透传铁律（红线 11）：ttclid/fbclid/gclid 原值保留，任何跳转不重建。
// 无 click_id 的自然流量才生成本部 id（org_ 前缀，仅内部主键用途，外部 id 永不改写）。
const crypto = require('crypto');

/**
 * 解析 RichAds/Pop 风格 click_id：{campaign}_{zone}_{creative}_{timestamp}
 * 从右侧切（campaign 可含下划线）；末段非数字或段数不足 → 整体作 campaign（不丢原值）
 */
function parseClickId(clickId) {
  const raw = String(clickId || '');
  if (!raw) return { campaign: '', zone: '', creative: '', timestamp: null, raw: '' };
  const parts = raw.split('_');
  const last = parts[parts.length - 1];
  if (parts.length >= 4 && /^\d{6,}$/.test(last)) {
    const creative = parts[parts.length - 2];
    const zone = parts[parts.length - 3];
    const campaign = parts.slice(0, parts.length - 3).join('_');
    return { campaign, zone, creative, timestamp: Number(last), raw };
  }
  return { campaign: raw, zone: '', creative: '', timestamp: null, raw };
}

/** 从 Express req 提取归因字段（query + headers），落库前组装 */
function extractAttribution(req, landing) {
  const q = req.query || {};
  const h = req.headers || {};
  const clickId = q.click_id || q.clickid || null;
  const parsed = parseClickId(clickId);
  return {
    click_id: clickId || ('org_' + crypto.randomBytes(12).toString('hex')),
    ref_code: q.ref_code || q.ref || null,
    campaign: parsed.campaign || q.utm_campaign || null, // click_id 解析值优先（透传铁律），utm 兜底
    ad_id: q.ad_id || null,
    zone: parsed.zone || null,
    creative: parsed.creative || null,
    ttclid: q.ttclid || null,
    fbclid: q.fbclid || null,
    gclid: q.gclid || null,
    utm_source: q.utm_source || null,
    utm_medium: q.utm_medium || null,
    ip: (h['x-forwarded-for'] ? String(h['x-forwarded-for']).split(',')[0].trim() : null) || req.ip || null,
    ua: h['user-agent'] || null,
    device_fp: q.device_fp || h['x-device-fp'] || null,
    // E03：国别维度（ctry query 优先 → X-Geo-Country 头 → geoip 中间件 → MX 兜底）
    country: String(q.ctry || h['x-geo-country'] || req.geoCountry || 'MX').toUpperCase(),
    landing: landing || 'main',
    // 归因编排（迁移 026）：投放系统链接形态 ?pixel_ID=&adType=&random=&callback=
    pixel_id: q.pixel_ID || q.pixel_id || null,           // 点击级像素/转化 ID（多 BM 并投每链接不同）
    ad_type: String(q.adType || q.adtype || q.ad_type || '').toLowerCase() || null, // facebook/tiktok/google/…
    random_click: q.random || null,                        // 投放系统点击归因串（回传宏 {random}）
    callback_url: q.callback || null,                      // 联盟回传 URL（转化时调用）
  };
}

/** 落库（幂等：同 click_id 不重复插），返回 {row, fresh} */
function captureLanding(db, req, landing) {
  const a = extractAttribution(req, landing);
  const exist = db.prepare('SELECT * FROM attribution WHERE click_id = ?').get(a.click_id);
  if (exist) return { row: exist, fresh: false };
  db.prepare(`INSERT INTO attribution
    (click_id, ref_code, campaign, ad_id, zone, creative, ttclid, fbclid, gclid,
     utm_source, utm_medium, ip, ua, device_fp, member_id, landing, country, created_at,
     pixel_id, ad_type, random_click, callback_url)
    VALUES (@click_id, @ref_code, @campaign, @ad_id, @zone, @creative, @ttclid, @fbclid, @gclid,
     @utm_source, @utm_medium, @ip, @ua, @device_fp, NULL, @landing, @country, datetime('now'),
     @pixel_id, @ad_type, @random_click, @callback_url)`).run(a);
  return { row: db.prepare('SELECT * FROM attribution WHERE click_id = ?').get(a.click_id), fresh: true };
}

/** 注册/登录后回填 member_id */
function bindMember(db, clickId, memberId) {
  if (!clickId || !memberId) return 0;
  return db.prepare('UPDATE attribution SET member_id = ? WHERE click_id = ? AND member_id IS NULL').run(memberId, clickId).changes;
}

function getAttribution(db, clickId) {
  return db.prepare('SELECT * FROM attribution WHERE click_id = ?').get(clickId) || null;
}

/** 防薅初筛（J10 用）：同 ip 或 device_fp 下当日注册数 */
function riskFlagBase(db, { ip, deviceFp }) {
  const row = db.prepare(`SELECT
    (SELECT count(*) FROM attribution WHERE ip = ? AND date(created_at) = date('now')) AS ip_cnt,
    (SELECT count(*) FROM attribution WHERE device_fp = ? AND device_fp IS NOT NULL AND date(created_at) = date('now')) AS dev_cnt`).get(ip || '', deviceFp || '');
  return { ipCount: row.ip_cnt, deviceCount: row.dev_cnt };
}

module.exports = { parseClickId, extractAttribution, captureLanding, bindMember, getAttribution, riskFlagBase };
