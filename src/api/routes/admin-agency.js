// admin 裂变后台（任务卡 J29 / API规格 §8 + §10）
// /admin/agency/*：层级树 / 佣金报表 / 冻结操作 / T+7 结算导出 / 物料生成（短链+二维码+文案包 zip）
const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const QRCode = require('qrcode');
const { buildZip } = require('../lib/zip-lite');

const router = express.Router();

// 层级树（按 member 展开 3 级）
router.get('/agency/tree', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  const db = getDB();
  const rootId = Number(req.query.member_id) || null;
  const rows = rootId
    ? db.prepare('SELECT * FROM agency_relation WHERE member_id = ? OR path LIKE ?').all(rootId, `%/${rootId}/%`)
    : db.prepare('SELECT * FROM agency_relation ORDER BY level, id LIMIT 200').all();
  return res.json({ code: 200, msg: 'success', data: { relations: rows } });
});

// 佣金报表：按代理汇总（应计/冻结/已结/取消）
router.get('/agency/commissions', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  const db = getDB();
  const rows = db.prepare(`SELECT member_id,
    SUM(commission) total,
    SUM(CASE WHEN status = 'frozen' THEN commission ELSE 0 END) frozen,
    SUM(CASE WHEN status = 'settled' THEN commission ELSE 0 END) settled,
    SUM(CASE WHEN status = 'cancelled' THEN commission ELSE 0 END) cancelled,
    count(*) entries
    FROM commission_ledger_mx GROUP BY member_id ORDER BY total DESC LIMIT 200`).all();
  return res.json({ code: 200, msg: 'success', data: { items: rows } });
});

// 冻结/解冻/取消操作（写审计）
router.post('/agency/commission/:id/:action', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const db = getDB();
  const { id, action } = req.params;
  const allowed = { freeze: 'frozen', unfreeze: 'settled', cancel: 'cancelled' };
  if (!allowed[action]) return res.json({ code: 400, msg: 'action debe ser freeze|unfreeze|cancel.', data: null });
  const target = allowed[action];
  const dbRow = db.prepare('SELECT * FROM commission_ledger_mx WHERE id = ?').get(id);
  if (!dbRow) return res.json({ code: 404, msg: 'El registro de comisión no existe.', data: null });
  if (target === 'cancelled' && dbRow.status === 'settled') return res.json({ code: 422, msg: 'Liquidado; no se puede cancelar.', data: null });
  db.prepare('UPDATE commission_ledger_mx SET status = ?, cancel_reason = COALESCE(?, cancel_reason) WHERE id = ?')
    .run(target, (req.body || {}).note || ('admin_' + action), id);
  return res.json({ code: 200, msg: 'success', data: db.prepare('SELECT * FROM commission_ledger_mx WHERE id = ?').get(id) });
});

// T+7 结算导出 CSV
router.get('/agency/settlement.csv', adminAuth, requirePermission('export'), audit('export'), (req, res) => {
  const db = getDB();
  const rows = db.prepare(`SELECT l.id, l.member_id, m.mobile, l.from_member_id, l.base_amount, l.rate_bps, l.commission, l.status, l.created_at
    FROM commission_ledger_mx l LEFT JOIN member m ON m.id = l.member_id
    WHERE l.status = 'settled' ORDER BY l.id DESC LIMIT 5000`).all();
  const csv = ['ledger_id,agent_mobile,from_member,base_amount,rate_bps,commission,status,created_at']
    .concat(rows.map((r) => [r.id, r.mobile || '', r.from_member_id, r.base_amount, r.rate_bps, r.commission, r.status, r.created_at].join(','))).join('\n');
  res.set('Content-Type', 'text/csv');
  res.set('Content-Disposition', 'attachment; filename="agency_settlement.csv"');
  return res.send(csv);
});

// 物料生成：ref_code → 短链 + 二维码 PNG + 西语文案包 → zip
router.post('/agency/material', adminAuth, requirePermission('update'), audit('update'), async (req, res) => {
  try {
    const db = getDB();
    const { ref_code, base_url } = req.body || {};
    if (!ref_code) return res.json({ code: 400, msg: 'ref_code es obligatorio.', data: null });
    const origin = base_url || (req.headers.origin || `http://localhost:${process.env.PORT || 3000}`);
    // 短链（slug 6-8 位唯一）
    const slug = crypto.randomBytes(4).toString('hex').slice(0, 8);
    const target = `${origin}/main/home?ref_code=${encodeURIComponent(ref_code)}&utm_source=kol&utm_campaign=material`;
    db.prepare(`INSERT INTO track_link (slug, target_url, label, channel, kol_code, status, created_by, created_at)
                VALUES (?, ?, 'kol material', 'kol', ?, 'active', 'admin', datetime('now'))`)
      .run(slug, target, ref_code);
    const shortUrl = `${origin}/s/${slug}`;
    const png = await QRCode.toBuffer(shortUrl, { width: 512 });
    const copyPack = [
      `1) ¡Abre tu caja misteriosa y gana premios reales! Usa mi código ${ref_code} y recibe tu primera caja GRATIS: ${shortUrl}`,
      `2) Premios reales, retiro vía SPEI 24/7. Regístrate con mi código ${ref_code} → ${shortUrl}`,
      `3) Probabilidades transparentes y retiro comprobado. Entra con mi código ${ref_code}: ${shortUrl}`,
    ].join('\n');
    const zip = buildZip([
      { name: 'short_link.txt', data: shortUrl },
      { name: 'qr.png', data: png },
      { name: 'copy_es-MX.txt', data: copyPack },
    ]);
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', `attachment; filename="material_${ref_code}.zip"`);
    return res.send(zip);
  } catch (e) {
    console.error('[agency/material]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
