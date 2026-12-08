/**
 * admin-assets.js — U08/U12（LOOP-U）：素材库与上架阻断面板后端。
 *
 * GET  /admin/assets/list     —— 素材库列表（upload_file 记录 + /uploads 目录扫描），支持搜索/类型过滤/分页；
 *                                每行含 hash（sha256 前 16）、来源、尺寸、引用数（goods/blind_box/blind_box_goods/banner 反查）、孤儿标记。
 * GET  /admin/assets/summary  —— 素材库总览（总数/孤儿数/坏类型数/远程 URL 数）。
 * GET  /admin/catalog/blockers—— 上架阻断面板：对全部 id≥8001 的盒子逐盒盘点「缺封面/无在售槽位/槽位缺图/Σbps≠10000/
 *                                EV<price/回购后期望超限/奖品缺估值来源/面值≠msrp/未配置国别价」，输出可操作清单（待处理|阻断两级）。
 *
 * 权限：resourceAs('upload_file'|'boxmeta') 复用既有权限点（G-82 资金与配置操作已有权限模型，本文件为只读盘点，不改数据）。
 */
'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { adminAuth } = require('../middleware/admin-auth');

const router = express.Router();
const as = (resource, action) => (req, res, next) => { req.resource = resource; req.authAction = action; next(); };

const MIME_CLASS = {
  'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'image/gif': 'image', 'image/svg+xml': 'image',
  'audio/wav': 'audio', 'audio/mpeg': 'audio',
};

/** /uploads 目录文件（含 DB 未记录的孤儿文件） */
function scanUploadsDir() {
  const dir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
    // V21/V23（LOOP-V）：数据来源标识——导入目录是演示数据（catalogo-demo 占位来源），不得标成真实来源
  const demoSourceCount = db.prepare("SELECT COUNT(*) c FROM goods WHERE msrp_source = 'https://catalogo-demo.mx.local/premios'").get().c;
  const data_provenance = demoSourceCount > 0
    ? { kind: 'demo', note: '目录含 ' + demoSourceCount + ' 个演示估值来源（占位 URL），生产前须替换为真实溯源 CSV（红线 14）' }
    : { kind: 'production', note: '无演示来源标记' };
  const out = [];
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (!e.isFile()) continue;
    const abs = path.join(dir, e.name);
    let st;
    try { st = fs.statSync(abs); } catch { continue; }
    const head = Buffer.alloc(12);
    try {
      const fd = fs.openSync(abs, 'r');
      fs.readSync(fd, head, 0, 12, 0);
      fs.closeSync(fd);
    } catch { continue; }
    const mime = require('../lib/asset-mime')(head) || 'application/octet-stream';
    out.push({
      filename: e.name,
      url: '/uploads/' + e.name,
      bytes: st.size,
      mtime: st.mtimeMs,
      mime,
      db_recorded: false,
    });
  }
  return out;
}

function hashFile(abs) {
  try {
    const h = crypto.createHash('sha256');
    h.update(fs.readFileSync(abs));
    return h.digest('hex').slice(0, 16);
  } catch { return null; }
}

/** V17（LOOP-V）：内置素材索引——base/assets 与 h5/public/assets 两棵树（排除 uploads 与 images/assets 嵌套垃圾）。 */
const BUILTIN_ROOTS = [
  { tree: 'mx_generated', root: path.join(__dirname, '../../assets'), urlBase: '/assets' },
  { tree: 'h5_public', root: path.join(__dirname, '../../h5/public/assets'), urlBase: '/assets' },
];
function scanBuiltin() {
    // V21/V23（LOOP-V）：数据来源标识——导入目录是演示数据（catalogo-demo 占位来源），不得标成真实来源
  const demoSourceCount = db.prepare("SELECT COUNT(*) c FROM goods WHERE msrp_source = 'https://catalogo-demo.mx.local/premios'").get().c;
  const data_provenance = demoSourceCount > 0
    ? { kind: 'demo', note: '目录含 ' + demoSourceCount + ' 个演示估值来源（占位 URL），生产前须替换为真实溯源 CSV（红线 14）' }
    : { kind: 'production', note: '无演示来源标记' };
  const out = [];
  const SKIP_RE = /(^|\/)(uploads|images\/assets)\//; // uploads 不进索引；images/assets 嵌套垃圾已删（V24），保留规则防回归
  const MIME_BY_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
  for (const { tree, root, urlBase } of BUILTIN_ROOTS) {
    const visit = (dir) => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const abs = path.join(dir, e.name);
        if (e.isDirectory()) { visit(abs); continue; }
        const rel = path.relative(root, abs).replace(/\\/g, '/');
        const url = urlBase + '/' + rel;
        if (SKIP_RE.test(url)) continue;
        const ext = path.extname(e.name).toLowerCase();
        const mime = MIME_BY_EXT[ext];
        if (!mime) continue; // 只索引媒体文件
        let st; try { st = fs.statSync(abs); } catch { continue; }
        out.push({
          filename: rel, url, bytes: st.size, mtime: st.mtimeMs, mime,
          db_recorded: false, builtin: true, builtin_tree: tree,
        });
      }
    };
    visit(root);
  }
  return out;
}

router.get('/assets/list', adminAuth, as('upload_file', 'list'), (req, res) => {
  const db = getDB();
  const { search = '', type = '', page = '1', limit = '20', source = '' } = req.query;
  // 1) DB 记录（运营上传）
  const rows = db.prepare('SELECT id, filename, filepath, size, mime, upload_type, created_at FROM upload_file ORDER BY id DESC').all()
    .map((r) => ({
      id: r.id, filename: r.filename, url: '/uploads/' + r.filename, bytes: r.size, mime: r.mime,
      upload_type: r.upload_type, created_at: r.created_at, db_recorded: true,
      hash: hashFile(r.filepath),
      class: MIME_CLASS[r.mime] || 'other',
    }));
  // 2) 目录孤儿（不在 DB 的）
  const recorded = new Set(rows.map((r) => r.filename));
  const orphans = scanUploadsDir().filter((f) => !recorded.has(f.filename))
    .map((f) => ({ ...f, id: null, upload_type: null, created_at: null, class: MIME_CLASS[f.mime] || 'other', hash: null, db_recorded: false }));
  // 3) V17：内置素材（mx_generated / h5_public 两棵树，可查询可预览）
  const builtins = scanBuiltin().map((f) => ({
    ...f, id: null, upload_type: null, created_at: null, class: MIME_CLASS[f.mime] || 'other', hash: hashFile(path.join(__dirname, '../../../', f.url.slice(1))),
  }));
  let all = [...rows, ...orphans, ...builtins];
  // 3) 引用数反查（URL 精确匹配四张内容表）
  const refStmt = {
    goods: db.prepare("SELECT COUNT(*) c FROM goods WHERE cover_image=? OR cover=?"),
    blind_box: db.prepare('SELECT COUNT(*) c FROM blind_box WHERE cover_image=?'),
    slot: db.prepare('SELECT COUNT(*) c FROM blind_box_goods WHERE goods_image=?'),
    banner: db.prepare("SELECT value FROM track_settings WHERE key='banner_config'"),
  };
  let bannerUrls = [];
  try { bannerUrls = JSON.parse(refStmt.banner.get()?.value || '[]').map((b) => b.url).filter(Boolean); } catch { bannerUrls = []; }
  for (const f of all) {
    const g = refStmt.goods.get(f.url, f.url).c;
    const b = refStmt.blind_box.get(f.url).c;
    const s = refStmt.slot.get(f.url).c;
    const n = bannerUrls.filter((u) => u === f.url).length;
    f.refs = { goods: g, blind_box: b, slots: s, banners: n, total: g + b + s + n };
    f.orphan = f.refs.total === 0;
  }
  // 4) 过滤与分页
  if (search) all = all.filter((f) => f.filename.toLowerCase().includes(String(search).toLowerCase()));
  if (type && type !== 'all') all = all.filter((f) => f.class === type);
  if (type === 'orphan') all = all.filter((f) => f.orphan);
  if (source === 'builtin') all = all.filter((f) => f.builtin);
  if (source === 'upload') all = all.filter((f) => !f.builtin);
  const p = Math.max(1, Number(page) || 1);
  const lim = Math.min(100, Math.max(1, Number(limit) || 20));
  const total = all.length;
  return res.json({ code: 0, msg: '', count: total, data: all.slice((p - 1) * lim, p * lim) });
});

router.get('/assets/summary', adminAuth, as('upload_file', 'list'), (req, res) => {
  const db = getDB();
  const dbCount = db.prepare('SELECT COUNT(*) c FROM upload_file').get().c;
  const dirFiles = scanUploadsDir();
  const recorded = new Set(db.prepare('SELECT filename FROM upload_file').all().map((r) => r.filename));
  const orphanFiles = dirFiles.filter((f) => !recorded.has(f.filename));
  const badMime = dirFiles.filter((f) => f.mime === 'application/octet-stream');
  // 远程 URL 引用（内容表里 http(s) 开头的图片字段）
  const remote = db.prepare("SELECT COUNT(*) c FROM goods WHERE cover_image LIKE 'http%' OR cover LIKE 'http%'").get().c
    + db.prepare("SELECT COUNT(*) c FROM blind_box WHERE cover_image LIKE 'http%'").get().c
    + db.prepare("SELECT COUNT(*) c FROM blind_box_goods WHERE goods_image LIKE 'http%'").get().c;
  return res.json({
    code: 0, msg: '', data: {
      db_records: dbCount, dir_files: dirFiles.length, orphan_files: orphanFiles.length,
      bad_mime_files: badMime.length, remote_url_refs: remote,
    },
  });
});

router.get('/catalog/blockers', adminAuth, as('boxmeta', 'list'), (req, res) => {
  const db = getDB();
  const fair = require('../services/fair');
  const msrp = require('../lib/msrp-source');
  const boxes = db.prepare('SELECT id, name, cover_image, status, extra_config FROM blind_box WHERE id >= 8001 ORDER BY id').all();
    // V21/V23（LOOP-V）：数据来源标识——导入目录是演示数据（catalogo-demo 占位来源），不得标成真实来源
  const demoSourceCount = db.prepare("SELECT COUNT(*) c FROM goods WHERE msrp_source = 'https://catalogo-demo.mx.local/premios'").get().c;
  const data_provenance = demoSourceCount > 0
    ? { kind: 'demo', note: '目录含 ' + demoSourceCount + ' 个演示估值来源（占位 URL），生产前须替换为真实溯源 CSV（红线 14）' }
    : { kind: 'production', note: '无演示来源标记' };
  const out = [];
  for (const box of boxes) {
    let mx = {};
    try { mx = JSON.parse(box.extra_config || '{}').mx || {}; } catch { mx = {}; }
    const price = mx.price_cents || Math.round((box.price || 0) * 100);
    const slots = db.prepare('SELECT id, goods_name, goods_image, status, mx_meta FROM blind_box_goods WHERE box_id = ?').all(box.id);
    const active = slots.filter((s) => s.status === 1);
    const metas = active.map((s) => { try { return { id: s.id, goods_name: s.goods_name, goods_image: s.goods_image, mx: JSON.parse(s.mx_meta || 'null') }; } catch { return { id: s.id, goods_name: s.goods_name, goods_image: s.goods_image, mx: null }; } });
    const blockers = [];   // 阻断（守卫必拒）
    const pending = [];    // 待处理（建议补齐）
    if (!box.cover_image) pending.push({ code: 'NO_COVER', msg: 'Falta la portada de la caja' });
    if (active.length === 0) blockers.push({ code: 'NO_ACTIVE_SLOTS', msg: 'Sin slots en venta' });
    const noImg = metas.filter((m) => !m.goods_image);
    if (noImg.length) pending.push({ code: 'SLOTS_NO_IMAGE', msg: `${noImg.length} slots sin imagen de premio`, ids: noImg.map((m) => m.id) });
    const badMeta = metas.filter((m) => !m.mx);
    if (badMeta.length) blockers.push({ code: 'SLOTS_NO_META', msg: `${badMeta.length} slots con mx_meta ausente/dañado`, ids: badMeta.map((m) => m.id) });
    const sum = metas.reduce((a, m) => a + (Number(m.mx?.odds_bps) || 0), 0);
    if (metas.length && sum !== 10000) blockers.push({ code: 'ODDS_SUM', msg: `Suma de probabilidades ${sum} ≠ 10000` });
    if (!price) blockers.push({ code: 'NO_PRICE', msg: 'mx.price_cents no configurado' });
    const evr = fair.validateBoxEV({ price, items: metas.map((m) => ({ odds_bps: m.mx?.odds_bps || 0, value: m.mx?.value_cents || 0 })) });
    if (price && metas.length && !evr.ok) blockers.push({ code: 'EV_INVALID', msg: 'EV inválido:  ' + evr.reasons.join('; ') });
    const rcEvr = fair.validateRecycleEV({ price, items: metas.map((m) => ({ odds_bps: m.mx?.odds_bps || 0, value_cents: m.mx?.value_cents || 0, cashout_rate_bps: m.mx?.cashout_rate_bps || 8200 })) });
    if (price && metas.length && !rcEvr.ok) blockers.push({ code: 'RECYCLE_EV', msg: 'EV tras reciclaje sobre el tope:  ' + rcEvr.reasons.join('; ') });
    const goodsIds = metas.map((m) => Number(m.mx?.goods_id)).filter((x) => Number.isInteger(x));
    const srcMap = msrp.sourcesForGoods(db, goodsIds);
    const noSrc = metas.filter((m) => m.mx?.goods_id != null && (() => { const g = srcMap.get(Number(m.mx.goods_id)); return !g || !g.source; })());
    if (noSrc.length) blockers.push({ code: 'NO_MSRP_SOURCE', msg: `${noSrc.length} premios sin fuente de valor`, ids: noSrc.map((m) => m.mx.goods_id) });
    const mism = metas.filter((m) => { const g = srcMap.get(Number(m.mx?.goods_id)); return g && g.source && Number(m.mx?.value_cents) !== Number(g.msrp_mx); });
    if (mism.length) blockers.push({ code: 'VALUE_MISMATCH', msg: `${mism.length} slots con valor ≠ msrp del premio`, ids: mism.map((m) => m.id) });
    const demoSrc = db.prepare("SELECT COUNT(*) c FROM blind_box_goods bg JOIN goods g ON g.id = CAST(json_extract(bg.mx_meta,'\$.goods_id') AS INTEGER) WHERE bg.box_id = ? AND g.msrp_source = 'https://catalogo-demo.mx.local/premios'").get(box.id).c;
    if (demoSrc > 0) pending.push({ code: 'DEMO_MSRP_SOURCE', msg: demoSrc + ' 个奖品使用演示估值来源（占位 URL）——生产前须替换真实溯源' });
    const cpCount = db.prepare('SELECT COUNT(*) c FROM country_price WHERE box_id = ?').get(box.id).c;
    if (cpCount === 0) pending.push({ code: 'NO_COUNTRY_PRICE', msg: 'Sin precios por país CO/CL/PE (MX normal)' });
    out.push({
      box_id: box.id, name: box.name, status: box.status,
      cover: box.cover_image || null, price_cents: price,
      slots_total: slots.length, slots_active: active.length,
      blockers, pending,
      can_publish: blockers.length === 0,
      state: box.status === 1 ? 'on_sale' : (blockers.length ? 'blocked' : (pending.length ? 'pending' : 'ready')),
    });
  }
  const summary = {
    total: out.length,
    on_sale: out.filter((o) => o.state === 'on_sale').length,
    ready: out.filter((o) => o.state === 'ready').length,
    pending: out.filter((o) => o.state === 'pending').length,
    blocked: out.filter((o) => o.state === 'blocked').length,
  };
  return res.json({ code: 200, msg: 'success', data: { summary, boxes: out, data_provenance } });
});

module.exports = router;
