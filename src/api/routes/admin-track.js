// admin track 后台（任务卡 J30 / API规格 §9）
// /admin/track/settings（凭证打码）/ links（长链/短链/暂停）/ kol（CRUD）/ reports（链接/渠道/KOL 三视图+CSV）
const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const capi = require('../services/capi');

const router = express.Router();

const maskToken = (t) => (t && t.length > 4 ? '*'.repeat(Math.max(0, String(t).length - 4)) + String(t).slice(-4) : '');

// ============ settings（事件映射/测试码/TRACK_MOCK/凭证打码回显） ============
router.get('/track/settings', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  const db = getDB();
  const s = capi.getSettings(db);
  return res.json({
    code: 200, msg: 'success',
    data: {
      track_mock: s.track_mock,
      meta: { pixel_id: s.meta.pixel_id, access_token_masked: maskToken(s.meta.access_token), has_token: !!s.meta.access_token, test_event_code: s.meta.test_event_code },
      tiktok: { pixel_id: s.tiktok.pixel_id, access_token_masked: maskToken(s.tiktok.access_token), has_token: !!s.tiktok.access_token, test_event: s.tiktok.test_event },
      events: s.events,
      s2s_secret_masked: maskToken(s.s2s_secret),
    },
  });
});

router.post('/track/settings', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const db = getDB();
  const { track_mock, meta, tiktok, events } = req.body || {};
  const s = capi.getSettings(db);
  const patch = {};
  if (track_mock !== undefined) patch.track_mock = !!track_mock;
  if (meta) patch.meta = { ...s.meta, ...meta, access_token: meta.access_token !== undefined ? meta.access_token : s.meta.access_token };
  if (tiktok) patch.tiktok = { ...s.tiktok, ...tiktok, access_token: tiktok.access_token !== undefined ? tiktok.access_token : s.tiktok.access_token };
  if (events) patch.events = events;
  const next = capi.setSettings(db, patch);
  return res.json({ code: 200, msg: 'success', data: { track_mock: next.track_mock } });
});

// ============ links：长链/短链生成 + 列表 + 暂停恢复 ============
router.get('/track/links', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  const db = getDB();
  const origin = req.headers.origin || `http://localhost:${process.env.PORT || 3000}`;
  const rows = db.prepare('SELECT * FROM track_link ORDER BY id DESC LIMIT 200').all().map((r) => ({
    ...r,
    short_url: `${origin}/s/${r.slug}`,
    clicks: db.prepare("SELECT count(*) c FROM attribution WHERE campaign = ? AND landing = 'short_link'").get(r.slug).c,
  }));
  return res.json({ code: 200, msg: 'success', data: { links: rows } });
});

router.post('/track/links', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const db = getDB();
  const { target_url, label, channel, kol_code } = req.body || {};
  if (!target_url) return res.json({ code: 400, msg: 'target_url es obligatorio.', data: null });
  const slug = crypto.randomBytes(4).toString('hex').slice(0, 8);
  db.prepare(`INSERT INTO track_link (slug, target_url, label, channel, kol_code, status, created_by, created_at)
              VALUES (?, ?, ?, ?, ?, 'active', 'admin', datetime('now'))`)
    .run(slug, target_url, label || null, channel || 'other', kol_code || null);
  const origin = req.headers.origin || `http://localhost:${process.env.PORT || 3000}`;
  return res.json({ code: 200, msg: 'success', data: { slug, short_url: `${origin}/s/${slug}` } });
});

// 长链模板生成（§9 长链：utm/click_id 占位符）
router.post('/track/links/longurl', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const { base_url, utm_source, utm_campaign, ref_code, ttclid, fbclid, gclid } = req.body || {};
  if (!base_url) return res.json({ code: 400, msg: 'base_url es obligatorio.', data: null });
  const q = new URLSearchParams();
  if (utm_source) q.set('utm_source', utm_source);
  if (utm_campaign) q.set('utm_campaign', utm_campaign);
  if (ref_code) q.set('ref_code', ref_code);
  if (ttclid) q.set('ttclid', ttclid);
  if (fbclid) q.set('fbclid', fbclid);
  if (gclid) q.set('gclid', gclid);
  q.set('click_id', '{click_id}');
  return res.json({ code: 200, msg: 'success', data: { long_url: `${base_url}?${q.toString()}` } });
});

router.post('/track/links/:id/:action', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const db = getDB();
  const { id, action } = req.params;
  if (!['pause', 'resume'].includes(action)) return res.json({ code: 400, msg: 'action debe ser pause|resume.', data: null });
  const status = action === 'pause' ? 'paused' : 'active';
  db.prepare('UPDATE track_link SET status = ? WHERE id = ?').run(status, id);
  return res.json({ code: 200, msg: 'success', data: db.prepare('SELECT * FROM track_link WHERE id = ?').get(id) });
});

// ============ kol 码 CRUD ============
router.get('/track/kol', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  const db = getDB();
  const rows = db.prepare('SELECT * FROM kol_code ORDER BY id DESC LIMIT 200').all().map((r) => ({
    ...r,
    registers: db.prepare('SELECT count(*) c FROM attribution WHERE ref_code = ?').get(r.code).c,
  }));
  return res.json({ code: 200, msg: 'success', data: { kols: rows } });
});

router.post('/track/kol', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const db = getDB();
  const { code, alias, rate_bps, owner_member_id } = req.body || {};
  const finalCode = code || 'KOL' + crypto.randomBytes(3).toString('hex').toUpperCase();
  try {
    db.prepare('INSERT INTO kol_code (code, alias, owner_member_id, rate_bps, status, created_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
      .run(finalCode, alias || null, owner_member_id || null, rate_bps || 3000, 'active');
  } catch (e) {
    return res.json({ code: 422, msg: 'El código KOL ya existe.', data: null });
  }
  return res.json({ code: 200, msg: 'success', data: db.prepare('SELECT * FROM kol_code WHERE code = ?').get(finalCode) });
});

router.post('/track/kol/:id/:action', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const db = getDB();
  const { id, action } = req.params;
  if (action === 'suspend' || action === 'activate') {
    db.prepare('UPDATE kol_code SET status = ? WHERE id = ?').run(action === 'suspend' ? 'suspended' : 'active', id);
    return res.json({ code: 200, msg: 'success', data: db.prepare('SELECT * FROM kol_code WHERE id = ?').get(id) });
  }
  if (action === 'rate') {
    db.prepare('UPDATE kol_code SET rate_bps = ? WHERE id = ?').run(Number((req.body || {}).rate_bps) || 3000, id);
    return res.json({ code: 200, msg: 'success', data: db.prepare('SELECT * FROM kol_code WHERE id = ?').get(id) });
  }
  return res.json({ code: 400, msg: 'action debe ser suspend|activate|rate.', data: null });
});

// ============ reports：按链接 / 按渠道 / 按 KOL 码（日期区间） ============
router.get('/track/reports', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  const db = getDB();
  const from = req.query.from || '2000-01-01';
  const to = req.query.to || '2099-12-31';
  const byLink = db.prepare(`SELECT campaign AS slug, count(*) clicks,
    SUM(CASE WHEN member_id IS NOT NULL THEN 1 ELSE 0 END) registered
    FROM attribution WHERE landing = 'short_link' AND date(created_at) BETWEEN ? AND ?
    GROUP BY campaign ORDER BY clicks DESC LIMIT 100`).all(from, to);
  const byChannel = db.prepare(`SELECT COALESCE(utm_source, campaign) AS channel, count(*) clicks,
    SUM(CASE WHEN member_id IS NOT NULL THEN 1 ELSE 0 END) registered
    FROM attribution WHERE date(created_at) BETWEEN ? AND ?
    GROUP BY channel ORDER BY clicks DESC LIMIT 50`).all(from, to);
  // E03：国别维度汇总（投流分国报表；存量 NULL 行按 MX 计）
  const byCountry = db.prepare(`SELECT COALESCE(country, 'MX') AS country, count(*) clicks,
    SUM(CASE WHEN member_id IS NOT NULL THEN 1 ELSE 0 END) registered
    FROM attribution WHERE date(created_at) BETWEEN ? AND ?
    GROUP BY country ORDER BY clicks DESC LIMIT 50`).all(from, to);
  // E10：按国充值金额（本币分列 + USD 折算；无汇率行 fx_missing 计数，D-E4 报表专用）
  const fx = require('../services/fx-sync').fx;
  const currencyLib = require('../lib/currency');
  const byCountryDeposits = db.prepare(`SELECT COALESCE(m.country_code, 'MX') AS country, o.currency,
    COUNT(*) orders, COALESCE(SUM(o.amount), 0) total_minor
    FROM mxpay_order o JOIN member m ON m.id = o.member_id
    WHERE o.status = 'paid' AND date(o.created_at) BETWEEN ? AND ?
    GROUP BY country, o.currency ORDER BY total_minor DESC LIMIT 50`).all(from, to);
  let fxMissing = 0;
  for (const r of byCountryDeposits) {
    const usd = fx.toUsd(db, r.currency || 'MXN', r.total_minor);
    if (usd === null) { fxMissing++; r.usd = null; } else r.usd = Math.round(usd * 100) / 100;
    void currencyLib;
  }
  const byKol = db.prepare(`SELECT k.code, k.alias, k.rate_bps, k.status,
    (SELECT count(*) FROM attribution a WHERE a.ref_code = k.code AND date(a.created_at) BETWEEN ? AND ?) registers,
    (SELECT COALESCE(SUM(base_amount),0) FROM commission_ledger_mx c WHERE c.member_id = k.owner_member_id) commissions_mx
    FROM kol_code k ORDER BY registers DESC LIMIT 100`).all(from, to);
  return res.json({ code: 200, msg: 'success', data: { by_link: byLink, by_channel: byChannel, by_country: byCountry, by_country_deposits: byCountryDeposits, fx_missing: fxMissing, by_kol: byKol } });
});

router.get('/track/reports.csv', adminAuth, requirePermission('export'), audit('export'), (req, res) => {
  const db = getDB();
  const from = req.query.from || '2000-01-01';
  const to = req.query.to || '2099-12-31';
  const rows = db.prepare(`SELECT utm_source, campaign, count(*) clicks, SUM(CASE WHEN member_id IS NOT NULL THEN 1 ELSE 0 END) registered
    FROM attribution WHERE date(created_at) BETWEEN ? AND ? GROUP BY utm_source, campaign`).all(from, to);
  const csv = ['utm_source,campaign,clicks,registered'].concat(rows.map((r) => `${r.utm_source || ''},${r.campaign || ''},${r.clicks},${r.registered}`)).join('\n');
  res.set('Content-Type', 'text/csv');
  res.set('Content-Disposition', 'attachment; filename="track_report.csv"');
  return res.send(csv);
});

module.exports = router;
