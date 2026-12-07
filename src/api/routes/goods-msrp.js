/**
 * goods-msrp.js — U09（LOOP-U）：奖品估值/来源专用更新端点（后台 GoodsEditor 用）。
 *
 * POST /admin/goods/msrp  body: { id, msrp_mx, msrp_source }
 *   - 权限：resourceAs('goods','update')（复用商品更新权限点）
 *   - 守卫：msrp_mx 非负整数；msrp_source 形式（http(s) 或 nominal，lib/msrp-source 归一）
 *   - 同一事务：更新 goods.msrp_mx/msrp_source + 把引用该奖品的「在售槽位」value_cents 一并更新
 *     （打款基数与公示价同源——G-14 硬要求；与 scripts/import-msrp-sources.js 同一模式）
 *   - 写 admin_audit_log
 */
'use strict';
const express = require('express');
const { getDB } = require('../lib/db');
const { adminAuth } = require('../middleware/admin-auth');
const msrp = require('../lib/msrp-source');

const router = express.Router();
const as = (resource, action) => (req, res, next) => { req.resource = resource; req.authAction = action; next(); };

router.post('/goods/msrp', adminAuth, as('goods', 'update'), (req, res) => {
  const db = getDB();
  const { id, msrp_mx, msrp_source } = req.body || {};
  const gid = Number(id);
  if (!Number.isInteger(gid) || gid <= 0) return res.json({ code: 422, msg: 'ERR_BAD_ID: id no válido', data: null });
  const cents = Number(msrp_mx);
  if (!Number.isInteger(cents) || cents < 0) return res.json({ code: 422, msg: 'ERR_BAD_MSRP: msrp_mx debe ser un entero no negativo', data: null });
  const row = db.prepare('SELECT id, msrp_mx, msrp_source FROM goods WHERE id = ?').get(gid);
  if (!row) return res.json({ code: 404, msg: 'Producto no encontrado', data: null });
  // msrp_mx>0 必须带合法来源；清空（cents=0）允许 source=null
  let source = null;
  if (cents > 0) {
    source = msrp.normalizeMsrpSource(msrp_source);
    if (!source) return res.json({ code: 422, msg: 'ERR_MSRP_SOURCE_REQUIRED: la fuente del valor es obligatoria (enlace http(s) o "nominal")', data: null });
  } else if (msrp_source != null && String(msrp_source).trim() !== '') {
    source = msrp.normalizeMsrpSource(msrp_source);
    if (!source) return res.json({ code: 422, msg: 'ERR_MSRP_SOURCE_INVALID: forma de fuente no válida', data: null });
  }
  // 槽位同步计划（在售槽位 value_cents == 新估值）
  const slots = db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE status = 1').all();
  const slotPlan = [];
  for (const s of slots) {
    try {
      const mx = JSON.parse(s.mx_meta || '{}');
      if (Number(mx.goods_id) === gid && Number(mx.value_cents) !== cents) slotPlan.push({ id: s.id, meta: mx });
    } catch { /* 坏 meta 跳过 */ }
  }
  const tx = db.transaction(() => {
    db.prepare('UPDATE goods SET msrp_mx = ?, msrp_source = ? WHERE id = ?').run(cents, source, gid);
    const upd = db.prepare('UPDATE blind_box_goods SET mx_meta = ? WHERE id = ?');
    for (const s of slotPlan) {
      s.meta.value_cents = cents;
      upd.run(JSON.stringify(s.meta), s.id);
    }
    try {
      db.prepare("INSERT INTO admin_audit_log (admin_id, admin_username, action, resource, resource_id, details) VALUES (0, 'goods-msrp', 'msrp_update', 'goods', ?, ?)")
        .run(gid, JSON.stringify({ msrp_mx: cents, source, slots_updated: slotPlan.length }));
    } catch { /* 审计表列差异不阻塞 */ }
  });
  tx();
  return res.json({ code: 200, msg: 'success', data: { saved: true, slots_updated: slotPlan.length } });
});

module.exports = router;
