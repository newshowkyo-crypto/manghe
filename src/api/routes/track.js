// 短链跳转 + 落地归因（任务卡 J08 / M11）
// GET /s/:slug → 302 target（原样保留 target 全部 query），paused → 302 首页；跳转前 captureLanding
// GET /api/track/landing → 幂等归因捕获 + Set-Cookie（mx_click/mx_ref 180 天）
const express = require('express');
const { getDB } = require('../lib/db');
const { captureLanding } = require('../lib/attribution');

const router = express.Router();

const COOKIE_MAX_AGE = 180 * 24 * 3600;

function setCookies(res, row) {
  const parts = [];
  if (row && row.click_id) parts.push(`mx_click=${encodeURIComponent(row.click_id)}; Max-Age=${COOKIE_MAX_AGE}; Path=/; SameSite=Lax`);
  if (row && row.ref_code) parts.push(`mx_ref=${encodeURIComponent(row.ref_code)}; Max-Age=${COOKIE_MAX_AGE}; Path=/; SameSite=Lax`);
  if (parts.length) res.setHeader('Set-Cookie', parts);
}

router.get('/s/:slug', (req, res) => {
  try {
    const db = getDB();
    const link = db.prepare('SELECT * FROM track_link WHERE slug = ?').get(req.params.slug);
    // 归因先行（点短链即记 click，paused 也记）
    // slug 归因标识（J30 按链接报表）：campaign 未设时记 slug
    if (!req.query.campaign && !req.query.utm_campaign) req.query.campaign = req.params.slug;
    const captured = captureLanding(db, req, 'short_link');
    setCookies(res, captured.row);
    if (!link || link.status !== 'active') {
      return res.redirect(302, '/');
    }
    // 归因透传（红线 11）：广告 query（ttclid/fbclid/gclid/ref_code/utm_*）合并到 target —— target 自带参数优先，缺的补上
    try {
      const targetUrl = new URL(link.target_url, 'http://merge.invalid');
      for (const [k, v] of Object.entries(req.query)) {
        if (!targetUrl.searchParams.has(k) && v) targetUrl.searchParams.set(k, String(v));
      }
      // E03：国别透传（query ctry 缺省时以捕获值兜底）
      if (!targetUrl.searchParams.has('ctry')) targetUrl.searchParams.set('ctry', captured.row.country || 'MX');
      const merged = targetUrl.toString().replace(/^http:\/\/merge\.invalid/, '');
      return res.redirect(302, merged);
    } catch (e) {
      return res.redirect(302, link.target_url);
    }
  } catch (e) {
    console.error('[track/s]', e.message);
    return res.redirect(302, '/');
  }
});

router.get('/api/track/landing', (req, res) => {
  try {
    const db = getDB();
    const captured = captureLanding(db, req, 'main');
    setCookies(res, captured.row);
    return res.json({ code: 200, msg: 'success', data: { click_id: captured.row.click_id, fresh: captured.fresh } });
  } catch (e) {
    console.error('[track/landing]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// ============ S2S postback（对主播联盟/投放平台回传确认，任务卡 J09 / API规格 §7） ============
// POST /s2s/postback?ref_code=&event=first_open|first_deposit&amount=&sig=
// sig = HMAC_SHA256(s2s_secret, `ref_code|event|amount`) hex；验签失败 401（不落任何数据）
const crypto = require('crypto');
const { getSettings } = require('../services/capi');

async function s2sHandler(db, req, res) {
  const q = req.query || {};
  const { ref_code, event, amount, sig } = q;
  const settings = getSettings(db);
  const expected = crypto.createHmac('sha256', settings.s2s_secret).update(`${ref_code}|${event}|${amount}`).digest('hex');
  if (!sig || sig !== expected) {
    return res.status(401).json({ code: 401, msg: 'invalid signature', data: null });
  }
  db.prepare(`INSERT INTO track_event_log
    (event, click_id, member_id, value, event_id, channel, status, response, created_at)
    VALUES (?, ?, NULL, ?, ?, 's2s_in', 'accepted', NULL, datetime('now'))`)
    .run(event || '', ref_code || '', Number(amount) || 0, 's2s_' + crypto.randomUUID());
  return res.json({ code: 200, msg: 'success', data: null });
}

router.post('/s2s/postback', (req, res) => {
  getDB()._s2s = s2sHandler; // 挂引用供复用（无状态）
  s2sHandler(getDB(), req, res).catch((e) => {
    console.error('[s2s/postback]', e.message);
    res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  });
});


// ==================== 区域策略（J21 / 约束 B11 巴西隔离；E01 开放白名单多国化）====================
// GET /api/track/region-policy?country=XX（匿名可达；track 挂载无鉴权）
// 名单走 track_settings.region_policy：{maintenance:[], open:['MX','CO','CL','PE']}
// open 缺省=仅 MX（兼容旧行为）；BR/AR 代码级硬拦截（配置误塞进 open 也拒——LOOP-E 红线 5）
const REGION_HARD_BLOCKED = ['BR', 'AR'];
router.get('/api/track/region-policy', (req, res) => {
  const db = getDB();
  let country = (req.query.country || '').toString().toUpperCase();
  if (!country && req.geoCountry) country = req.geoCountry;
  if (!country) {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      try {
        const jwt = require('jsonwebtoken');
        const decoded = jwt.verify(auth.slice(7), process.env.JWT_SECRET);
        const m = db.prepare('SELECT country_code FROM member WHERE id = ?').get(decoded.id);
        if (m && m.country_code) country = m.country_code;
      } catch { /* 匿名走默认 */ }
    }
  }
  const row = db.prepare("SELECT value FROM track_settings WHERE key = 'region_policy'").get();
  let policy = { maintenance: [], open: ['MX'] };
  if (row) { try { policy = { ...policy, ...JSON.parse(row.value) }; } catch { /* default */ } }
  const region = country || 'MX';
  // 硬拦截优先：BR/AR 恒为维护态，即使被误配进 open（wbs-e 红线 5）
  const open = (policy.open || []).filter((c) => !REGION_HARD_BLOCKED.includes(c));
  const hardBlocked = REGION_HARD_BLOCKED.includes(region);
  const maintenance = hardBlocked || (policy.maintenance || []).includes(region) || !open.includes(region);
  return res.json({ code: 200, msg: 'success', data: { region, maintenance, open, region_open: open.includes(region) && !hardBlocked } });
});


// ==================== 商店壳 click_id 前置签发（任务卡 J24 / M16）====================
// GET /api/track/storeclick?v=a|b&... → 签发 click_id（landing=store_click）→ 302 主站（原 query 全透传）
// GET /api/track/pixel?landing=store_view&... → 1px 打点（商店页访问）
router.get('/api/track/storeclick', (req, res) => {
  const db = getDB();
  const captured = captureLanding(db, req, 'store_click');
  setCookies(res, captured.row);
  const qs = new URLSearchParams();
  // 归因编排（026）：pixel_ID/adType/random/callback 原值透传给主站（H5 像素加载器按 adType+pixel_ID 初始化）
  for (const k of ['ttclid', 'fbclid', 'gclid', 'ref_code', 'campaign', 'ad_id', 'utm_source', 'utm_campaign', 'src', 'v', 'pixel_ID', 'adType', 'random', 'callback']) {
    if (req.query[k]) qs.set(k, req.query[k]);
  }
  qs.set('click_id', captured.row.click_id); // 主站入口统一带 click_id（红线 11：原值透传不重建）
  // E03：国别透传（主站 router 守卫/i18n 优先读 ctry，避免仅靠 geo 头）
  qs.set('ctry', captured.row.country || req.geoCountry || 'MX');
  return res.redirect(302, '/main/home?' + qs.toString());
});

const PIXEL_GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
router.get('/api/track/pixel', (req, res) => {
  const db = getDB();
  captureLanding(db, req, (req.query.landing || 'store_view').toString());
  res.set('Content-Type', 'image/gif');
  res.set('Cache-Control', 'no-store');
  return res.status(200).send(PIXEL_GIF);
});

module.exports = router;                    // Express router（app.use 用）
module.exports.s2sHandler = s2sHandler;    // 测试直取 handler
