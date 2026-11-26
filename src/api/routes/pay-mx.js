// MX 支付三端点（任务卡 J13 / API规格 §1）：充值单创建/状态轮询/通道列表
// 金额 MXN 整数分；SPEI 上限 MX$8,000、OXXO 上限 MX$10,000 仅充值
const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const psp = require('../services/mx-psp');
const gateway = require('../services/psp-gateway');
const currency = require('../lib/currency');
const fx = require('../services/fx-sync').fx;

// E06：开放名单读取（与 region-policy 端点同源；BR/AR 代码级硬拦截——LOOP-E 红线 5）
const REGION_HARD_BLOCKED = ['BR', 'AR'];
function regionOpen(db, country) {
  const cc = String(country || '').toUpperCase();
  if (REGION_HARD_BLOCKED.includes(cc)) return false;
  const row = db.prepare("SELECT value FROM track_settings WHERE key = 'region_policy'").get();
  let open = ['MX'];
  if (row) { try { open = (JSON.parse(row.value).open || ['MX']).filter((c) => !REGION_HARD_BLOCKED.includes(c)); } catch { /* default */ } }
  return open.includes(cc);
}

const router = express.Router();

function newPayId() {
  return 'P' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}

// GET /api/pay/mx/channels — 按国家返回可用通道与限额（E06：psp-gateway 四国注册表）
router.get('/channels', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const member = db.prepare('SELECT country_code FROM member WHERE id = ?').get(req.user.id);
    const country = (member && member.country_code) || 'MX';
    const currencyCode = currency.currencyForCountry(country) || 'MXN';
    // USD 参考价（fx.latest 本币→USD；无汇率则 null → H5 隐藏旁注，J22/E04）
    let usdRate = null;
    try { usdRate = fx.latest(db, currencyCode); } catch { /* 隐藏 */ }
    const channels = (gateway.channelsForCountry(country) || gateway.channelsForCountry('MX'))
      .map((def) => ({
        channel: def.channel,
        min_mx: def.min,   // 语义=本币 minor unit（E06 起泛化；字段名保留兼容）
        max_mx: def.max || null,
        deposit_only: !!def.deposit_only,
        currency: currencyCode,
      }));
    return res.json({ code: 200, msg: 'success', data: { country, currency: currencyCode, usd_rate: usdRate, channels } });
  } catch (e) {
    console.error('[paymx/channels]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// 在途单上限（D07：pending ≥3 拒建新单，防垃圾单刷库；30min 过期 job 自动腾位）
const MAX_PENDING_ORDERS = 3;

// POST /api/pay/mx/deposit_quote — 创建充值单并返回通道支付参数
router.post('/deposit_quote', authMiddleware, async (req, res) => {
  try {
    const db = getDB();
    const { channel, amount_mx } = req.body || {};
    if (!channel || !amount_mx) {
      return res.json({ code: 400, msg: 'channel y amount_mx son obligatorios.', data: null });
    }
    const amount = Number(amount_mx);
    if (!Number.isInteger(amount) || amount <= 0) {
      return res.json({ code: 400, msg: 'amount_mx debe ser un entero positivo (centavos MXN).', data: null });
    }
    const pendingCount = db.prepare("SELECT count(*) c FROM mxpay_order WHERE member_id = ? AND status = 'pending'").get(req.user.id).c;
    if (pendingCount >= MAX_PENDING_ORDERS) {
      return res.json({ code: 429, msg: 'ERR_TOO_MANY_PENDING: espere a que sus órdenes en curso expiren', data: null });
    }
    // E06：按会员国别路由 psp-gateway；未开放国家拒单（BR/AR 恒拒——与 region-policy 同源硬拦截）
    const member = db.prepare('SELECT country_code FROM member WHERE id = ?').get(req.user.id);
    const country = String((member && member.country_code) || 'MX').toUpperCase();
    if (!regionOpen(db, country)) {
      return res.json({ code: 422, msg: 'ERR_REGION_NOT_OPEN: region no disponible', data: null });
    }
    const payId = newPayId();
    let voucher;
    try {
      voucher = await gateway.createDeposit(country, channel, amount, payId);
    } catch (e) {
      if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
      throw e;
    }
    const currencyCode = voucher.currency || currency.currencyForCountry(country) || 'MXN';
    db.prepare(`INSERT INTO mxpay_order
      (pay_id, member_id, channel, amount, bonus, status, provider_txn_id, voucher_json, country_code, currency, created_at, expires_at)
      VALUES (?, ?, ?, ?, 0, 'pending', NULL, ?, ?, ?, datetime('now'), datetime('now', '+30 minutes'))`)
      .run(payId, req.user.id, channel, amount, JSON.stringify(voucher), country, currencyCode);
    return res.json({ code: 200, msg: 'success', data: { pay_id: payId, channel, country, currency: currencyCode, ...voucher } });
  } catch (e) {
    console.error('[paymx/quote]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// GET /api/pay/mx/status?pay_id= — pending|paid|expired|failed
router.get('/status', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    const order = db.prepare('SELECT pay_id, channel, amount, currency, bonus, status, provider_txn_id, created_at, expires_at, paid_at FROM mxpay_order WHERE pay_id = ? AND member_id = ?')
      .get(req.query.pay_id || '', req.user.id);
    if (!order) return res.json({ code: 404, msg: 'Orden de recarga no encontrada', data: null });
    return res.json({ code: 200, msg: 'success', data: order });
  } catch (e) {
    console.error('[paymx/status]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
