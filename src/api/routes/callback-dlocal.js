// /api/callback/dlocal · /api/callback/generic（LOOP-E07 / D-E3；D01 原子骨架；编排版泛化）
// 验签 401（按 Provider 规范，timingSafeEqual）→ 原子入账事务：占位（provider_txn_id，仅 pending/expired）
//   → 金额+币种核对不符标 failed → 首充赠送（engine.grant savepoint）→ 本金 credit（wallet 唯一入口）
//   —— 任一步抛错整体回滚（订单回 pending，重推自愈）；dup 不重复入账
// 钩子链（事务外，try/catch 不回滚入账）：agency.onNetDeposit + capi.emit + campaigns.onDepositPaid
// 编排版：入账逻辑一份，按 Provider 名验签/解析（dLocal=规范头四段；generic=HMAC rawBody）
const express = require('express');
const { getDB } = require('../lib/db');
const gateway = require('../services/psp-gateway');
const capi = require('../services/capi');
const agency = require('../lib/agency');
const engine = require('../lib/campaign-engine');
const wallet = require('../lib/wallet');

const router = express.Router();

// 原始体由 index.js 全局 express.json verify 钩子捕获（仅 /api/callback/ 前缀）
function mount(path, providerName) {
  router.post(path, (req, res) => {
    handleCallback(getDB(), req, res, providerName).catch((e) => {
      console.error('[callback/' + providerName + ']', e.message);
      res.json({ code: 500, msg: 'Error interno del servidor', data: null });
    });
  });
}
mount('/api/callback/dlocal', 'dlocal');
mount('/api/callback/generic', 'generic'); // 自有/D0 通道回调端点（GENERIC_PSP_SECRET 验签）

async function handleCallback(db, req, res, providerName = 'dlocal') {
  const raw = (req.rawBody || Buffer.from('')).toString('utf-8');
  // 1. 验签：失败 401，不进任何事务（订单自身 currency/amount 做核对，与国别无关）
  if (!gateway.verifySignatureOf(providerName, req.headers || {}, raw)) {
    return res.status(401).json({ code: 401, msg: 'invalid signature', data: null });
  }
  // 2. 解析（Provider JSON → 同构五字段）
  const parsed = gateway.parseCallbackOf(providerName, raw);
  if (!parsed.pay_id || !parsed.provider_txn_id) {
    return res.json({ code: 400, msg: 'Faltan pay_id/provider_txn_id.', data: null });
  }
  const order = db.prepare('SELECT * FROM mxpay_order WHERE pay_id = ?').get(parsed.pay_id);
  if (!order) return res.json({ code: 404, msg: 'Orden de recarga no encontrada', data: null });

  // 3-5. 原子入账事务（D01 骨架）：占位+核对+赠送+本金同事务；事务体内无 await
  const result = db.transaction(() => {
    // 占位：仅 pending/expired 可被置 paid（幂等红线 A4：同 txn 重复推送只入账一次）
    const claimed = db.prepare(
      "UPDATE mxpay_order SET status = 'paid', provider_txn_id = ?, paid_at = datetime('now') WHERE pay_id = ? AND status IN ('pending','expired')"
    ).run(parsed.provider_txn_id, parsed.pay_id);
    if (!claimed.changes) return { dup: true };
    if (String(parsed.status || '').toUpperCase() !== 'PAID') {
      db.prepare("UPDATE mxpay_order SET status = 'failed', response = ? WHERE pay_id = ?").run('callback:' + parsed.status, parsed.pay_id);
      return { status: 'failed' };
    }
    // 金额+币种核对：不符 → failed + 审计，绝不入账（E07：currency_mismatch 新增）
    if (Number(parsed.amount) !== Number(order.amount)) {
      db.prepare("UPDATE mxpay_order SET status = 'failed', response = ? WHERE pay_id = ?")
        .run(`amount_mismatch: expected=${order.amount} got=${parsed.amount}`, parsed.pay_id);
      console.error(`[callback/dlocal] 金额不符 pay_id=${parsed.pay_id} 期望=${order.amount} 实收=${parsed.amount}`);
      return { status: 'failed', reason: 'amount_mismatch' };
    }
    const orderCurrency = order.currency || 'MXN';
    if (parsed.currency && String(parsed.currency).toUpperCase() !== String(orderCurrency).toUpperCase()) {
      db.prepare("UPDATE mxpay_order SET status = 'failed', response = ? WHERE pay_id = ?")
        .run(`currency_mismatch: expected=${orderCurrency} got=${parsed.currency}`, parsed.pay_id);
      console.error(`[callback/dlocal] 币种不符 pay_id=${parsed.pay_id} 期望=${orderCurrency} 实收=${parsed.currency}`);
      return { status: 'failed', reason: 'currency_mismatch' };
    }
    // 首充判定 + 首充活动赠送（engine.grant 内层事务自动 savepoint）
    const wasFirstDeposit = db.prepare(
      "SELECT count(*) c FROM mxpay_order WHERE member_id = ? AND status = 'paid' AND pay_id != ?"
    ).get(order.member_id, order.pay_id).c === 0;
    let bonusGranted = 0;
    if (wasFirstDeposit) {
      const cfg = engine.getConfig(db, 'first_deposit_bonus');
      if (cfg && cfg.enabled) {
        const b = cfg.config || {};
        if (order.amount >= (b.min_deposit_cents || 0)) {
          const bonus = Math.min(Math.floor((order.amount * (b.bonus_rate_bps || 0)) / 10000), b.max_bonus_cents || 0);
          if (bonus > 0) {
            const freq = b.frequency || 'once_member';
            const j = engine.join(db, 'first_deposit_bonus', order.member_id, null, { frequency: freq });
            if (j.allowed) {
              const g = engine.grant(db, 'first_deposit_bonus', order.member_id, bonus, { bizRef: order.pay_id });
              if (g.ok) bonusGranted = bonus;
            }
          }
        }
      }
    }
    const net = order.amount - bonusGranted;
    db.prepare("UPDATE mxpay_order SET bonus = ?, response = 'credited' WHERE pay_id = ?").run(bonusGranted, order.pay_id);
    // pool: balance —— 充值本金走 wallet 唯一入口（红线 A1）；失败抛错=整单回滚
    wallet.credit(db, order.member_id, order.amount, 'balance', 'deposit', order.pay_id);
    return { status: 'paid', credited: order.amount, bonus: bonusGranted, net, wasFirstDeposit };
  })();

  if (result.dup) return res.json({ code: 200, msg: 'success', data: { dup: true } });
  if (result.status === 'failed') return res.json({ code: 200, msg: 'success', data: result });

  // 6. 钩子链（事务外：失败只记日志，不回滚已入账资金）
  try {
    agency.onNetDeposit(db, order.member_id, result.net, order.currency || 'MXN'); // E10：佣金按下级充值币种记账
  } catch (e) { console.error('[callback/dlocal] agency hook:', e.message); }
  try {
    const attr = db.prepare('SELECT click_id FROM attribution WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(order.member_id);
    const event = result.wasFirstDeposit ? 'FirstDeposit' : 'Purchase';
    capi.emit(db, event, { click_id: attr && attr.click_id, member_id: order.member_id, value: result.net, currency: order.currency || 'MXN' });
  } catch (e) { console.error('[callback/dlocal] capi hook:', e.message); }
  try {
    const campaigns = require('../lib/campaigns');
    await campaigns.onDepositPaid(db, order.member_id, result.net, result.wasFirstDeposit);
  } catch (e) { console.error('[callback/dlocal] campaign hook:', e.message); }

  return res.json({ code: 200, msg: 'success', data: { status: 'paid', credited: result.credited, bonus: result.bonus, net: result.net, currency: order.currency || 'MXN' } });
}

module.exports = router;
module.exports.handleCallback = handleCallback;
