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
    const captured = captureLanding(db, req, 'short_link');
    setCookies(res, captured.row);
    if (!link || link.status !== 'active') {
      return res.redirect(302, '/');
    }
    return res.redirect(302, link.target_url); // target query 原样透传（302 不改写 URL）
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
    return res.json({ code: 500, msg: '服务器内部错误', data: null });
  }
});

module.exports = router;
