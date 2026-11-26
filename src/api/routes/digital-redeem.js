// 数字品发码路由（任务卡 J20 / API规格 §6）
// POST /api/prize/redeem_digital — 领码（同物品重复领取 409；防重发红线 A7）
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const digitalCode = require('../lib/digital-code');

const router = express.Router();

router.post('/api/prize/redeem_digital', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const { user_goods_id } = req.body || {};
    if (!user_goods_id) return res.json({ code: 400, msg: 'user_goods_id es obligatorio.', data: null });
    const prize = db.prepare('SELECT * FROM prize_record WHERE id = ? AND member_id = ?').get(user_goods_id, req.user.id);
    if (!prize) return res.json({ code: 404, msg: 'Premio no encontrado', data: null });
    if (prize.status !== 0) return res.json({ code: 409, msg: 'ERR_ALREADY_REDEEMED: el artículo ya fue procesado (reciclado/enviado/canjeado)', data: null });

    const bg = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(prize.goods_id);
    let mx = null;
    try { mx = bg && bg.mx_meta ? JSON.parse(bg.mx_meta) : null; } catch { mx = null; }
    if (!mx || mx.fulfill_type !== 'digital') {
      return res.json({ code: 422, msg: 'ERR_NOT_DIGITAL: Este premio no es digital', data: null });
    }

    // 防重发：同 prize 已发过码 → 409（重复领取即重发）
    const already = db.prepare("SELECT * FROM digital_code WHERE issued_to = ? AND status IN ('issued','claimed')").get(user_goods_id);
    if (already) {
      return res.json({ code: 409, msg: 'ERR_ALREADY_ISSUED: este artículo ya tiene un código emitido', data: { code_masked: already.code.slice(0, 5) + '***' } });
    }

    const codeRow = digitalCode.issue(db, prize.goods_id, req.user.id, user_goods_id);
    digitalCode.transition(db, codeRow.id, 'claimed', { issued_to: user_goods_id });
    // 持有品核销（status=4 已收；区别于回收的 1 已兑换）
    db.prepare("UPDATE prize_record SET status = 4, updated_at = datetime('now') WHERE id = ?").run(user_goods_id);

    return res.json({
      code: 200, msg: 'success',
      data: { code: codeRow.code, vendor: codeRow.vendor, msrp_mx: mx.value_cents || 0 },
    });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[redeem_digital]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
