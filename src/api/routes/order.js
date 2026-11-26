const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { positiveInteger, id: validateId, requestId: validateRequestId } = require('../lib/validate');
const { bodyHash, ensureTable: ensureIdemTable, findExisting: findIdem, saveResult: saveIdem } = require('../lib/idempotency');
const { getActiveVersion, getOrderVersion, drawOnce } = require('../lib/probability');
const { fromCents, toCents, multiplyMinor, currencyDecimals, convertMinor } = require('../lib/money');
const callbackHandler = require('../lib/callback-handler');

console.log('[order.js] Module loaded');

const router = express.Router();

ensureIdemTable(getDB());
const boxOrderContract=require('../lib/box-order-contract');
boxOrderContract.ensureSchema(getDB());
callbackHandler.ensureSchema(getDB());

// 从可信服务端 box 配置推导玩法类型，不信任客户端 play_type 作为唯一依据。
// box_type/type 数值 2 = 一番赏（yfs），6 = 爬塔（tower），3 = 对对碰（ring）。
function derivePlayType(box) {
  const rawType = box.box_type !== undefined && box.box_type !== null && box.box_type !== ''
    ? box.box_type : box.type;
  const numeric = Number(rawType);
  if (Number.isFinite(numeric)) {
    if (numeric === 2) return 'yfs';
    if (numeric === 6) return 'tower';
    if (numeric === 3) return 'ring';
    if (numeric === 1) return 'normal';
  }
  const s = String(rawType || '').trim().toLowerCase();
  if (s === 'yfs' || s === '2' || s === '2.0') return 'yfs';
  if (s === 'tower' || s === '6' || s === '6.0') return 'tower';
  if (s === 'ring' || s === '3' || s === '3.0') return 'ring';
  if (s === 'normal' || s === '1' || s === '1.0') return 'normal';
  return 'normal';
}

// 完整业务摘要：包含所有影响业务结果的关键参数，防止同 request_id 变参绕过。
function orderBusinessSummary(action, { boxId, count, playType, xiangNumber }) {
  return {
    action,
    box_id: boxId,
    buy_count: count,
    play_type: playType || 'normal',
    xiang_number: xiangNumber !== undefined && xiangNumber !== null ? xiangNumber : null,
  };
}

// ==================== 旧开盒（LOOP-K N02：扣旧余额且绕过概率公示与可验证机制，红线 3 / G-11，恒 410） ====================
router.post('/create', require('../lib/feature-retired').featureRetired);
router.post('/draw', require('../lib/feature-retired').featureRetired);


// ==================== 我的订单 ====================
router.get('/my_orders', (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  const db = getDB();
  const list = db.prepare(`
    SELECT o.*, b.name as box_name, b.cover_image
    FROM blind_box_order o
    LEFT JOIN blind_box b ON o.box_id = b.id
    WHERE o.member_id = ?
    ORDER BY o.created_at DESC
    LIMIT ? OFFSET ?
  `).all(req.user.id, limit, offset);

  const count = db.prepare('SELECT COUNT(*) c FROM blind_box_order WHERE member_id = ?').get(req.user.id).c;

  res.json({ code: 200, data: { list:boxOrderContract.projectMany(db,list), total: count } });
});

// ==================== 兑换奖品为积分 ====================
router.post('/prize_exchange', (req, res) => {
  const { prize_id } = req.body;
  const memberId = req.user.id;
  const db = getDB();

  const pidCheck = validateId(prize_id);
  if (!pidCheck.valid) {
    return res.json({ code: 400, msg: '奖品ID不合法', data: null });
  }

  const prize = db.prepare(`
    SELECT * FROM prize_record WHERE id = ? AND member_id = ?
  `).get(pidCheck.value, memberId);

  if (!prize) {
    return res.json({ code: 404, msg: '奖品不存在', data: null });
  }

  if (prize.status !== 0) {
    return res.json({ code: 400, msg: '该奖品不可兑换', data: null });
  }

  // R4-P1-10: prize_value 已经是分，直接计算积分（10分=1积分）
  const exchangeIntegral = Math.floor(Math.round(prize.prize_value) / 10);

  // 批次 C：changes 检查 + 事务
  const tx = db.transaction(() => {
    const update = db.prepare(`
      UPDATE prize_record SET status = 1, exchange_integral = ?, updated_at = datetime('now')
      WHERE id = ? AND status = 0
    `).run(exchangeIntegral, pidCheck.value);

    if (update.changes === 0) {
      throw new Error('PRIZE_ALREADY_EXCHANGED');
    }

    db.prepare(`
      UPDATE member SET integral = integral + ? WHERE id = ?
    `).run(exchangeIntegral, memberId);
  });

  try {
    tx();
    return res.json({ code: 200, msg: '兑换成功', data: { exchange_integral: exchangeIntegral } });
  } catch (e) {
    if (e.message === 'PRIZE_ALREADY_EXCHANGED') {
      return res.json({ code: 400, msg: '该奖品已兑换', data: null });
    }
    console.error('[prize_exchange]', e.message);
    return res.json({ code: 500, msg: '兑换失败', data: null });
  }
});

module.exports = router;
