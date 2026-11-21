// MX 支付三端点（任务卡 J13 / API规格 §1）：充值单创建/状态轮询/通道列表
// 金额 MXN 整数分；SPEI 上限 MX$8,000、OXXO 上限 MX$10,000 仅充值
const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const psp = require('../services/mx-psp');

const router = express.Router();

function newPayId() {
  return 'P' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}

// GET /api/pay/mx/channels — 按国家返回可用通道与限额
router.get('/channels', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const member = db.prepare('SELECT country_code FROM member WHERE id = ?').get(req.user.id);
    const country = (member && member.country_code) || 'MX';
    const isMX = country === 'MX';
    // USD 参考价（currency_rate 表 MXN→USD；无汇率则 null → H5 隐藏旁注，J22）
    let usdRate = null;
    try {
      const r = db.prepare("SELECT rate FROM currency_rate WHERE from_code = 'MXN' AND to_code = 'USD' ORDER BY id DESC LIMIT 1").get();
      if (r && r.rate > 0) usdRate = r.rate;
    } catch { /* 表不存在则隐藏 */ }
    const channels = Object.entries(psp.CHANNELS)
      .filter(([name]) => isMX || name === 'card' || name === 'usdt')
      .map(([name, def]) => ({
        channel: name,
        min_mx: def.min,
        max_mx: def.max || null,
        deposit_only: name === 'oxxo',
      }));
    return res.json({ code: 200, msg: 'success', data: { country, usd_rate: usdRate, channels } });
  } catch (e) {
    console.error('[paymx/channels]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// 在途单上限（D07：pending ≥3 拒建新单，防垃圾单刷库；30min 过期 job 自动腾位）
const MAX_PENDING_ORDERS = 3;

// POST /api/pay/mx/deposit_quote — 创建充值单并返回通道支付参数
router.post('/deposit_quote', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const { channel, amount_mx } = req.body || {};
    if (!channel || !amount_mx) {
      return res.json({ code: 400, msg: 'channel 与 amount_mx 必填', data: null });
    }
    const amount = Number(amount_mx);
    if (!Number.isInteger(amount) || amount <= 0) {
      return res.json({ code: 400, msg: 'amount_mx 须为正整数（MXN 分）', data: null });
    }
    const pendingCount = db.prepare("SELECT count(*) c FROM mxpay_order WHERE member_id = ? AND status = 'pending'").get(req.user.id).c;
    if (pendingCount >= MAX_PENDING_ORDERS) {
      return res.json({ code: 429, msg: 'ERR_TOO_MANY_PENDING: espere a que sus órdenes en curso expiren', data: null });
    }
    const payId = newPayId();
    let voucher;
    try {
      voucher = psp.createDeposit(payId, channel, amount);
    } catch (e) {
      if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
      throw e;
    }
    db.prepare(`INSERT INTO mxpay_order
      (pay_id, member_id, channel, amount, bonus, status, provider_txn_id, voucher_json, country_code, created_at, expires_at)
      VALUES (?, ?, ?, ?, 0, 'pending', NULL, ?, 'MX', datetime('now'), datetime('now', '+30 minutes'))`)
      .run(payId, req.user.id, channel, amount, JSON.stringify(voucher));
    return res.json({ code: 200, msg: 'success', data: { pay_id: payId, channel, ...voucher } });
  } catch (e) {
    console.error('[paymx/quote]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// GET /api/pay/mx/status?pay_id= — pending|paid|expired|failed
router.get('/status', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const order = db.prepare('SELECT pay_id, channel, amount, bonus, status, provider_txn_id, created_at, expires_at, paid_at FROM mxpay_order WHERE pay_id = ? AND member_id = ?')
      .get(req.query.pay_id || '', req.user.id);
    if (!order) return res.json({ code: 404, msg: 'Orden de recarga no encontrada', data: null });
    return res.json({ code: 200, msg: 'success', data: order });
  } catch (e) {
    console.error('[paymx/status]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
