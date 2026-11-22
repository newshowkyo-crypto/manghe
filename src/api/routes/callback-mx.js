// /api/callback/mxpsp（任务卡 J14 / M1 / 红线 A4 幂等；D01 入账段原子化）
// 验签 401 → 原子入账事务：占位（provider_txn_id，仅 pending/expired 可置 paid）→ 金额核对不符标 failed
//   → 首充活动赠送（engine.grant，内层事务自动 savepoint 嵌套）→ 本金全额 credit（wallet 唯一入口）
//   —— 任一步抛错整体回滚（订单回 pending，PSP 重推可自愈）；dup 不重复入账
// 钩子链（事务外，try/catch 不回滚入账）：agency.onNetDeposit(净额) + capi.emit(FirstDeposit|Purchase) + campaigns.onDepositPaid
const express = require('express');
const { getDB } = require('../lib/db');
const sign = require('../services/mx-psp/sign');
const psp = require('../services/mx-psp');
const capi = require('../services/capi');
const agency = require('../lib/agency');
const engine = require('../lib/campaign-engine');
const wallet = require('../lib/wallet');

const router = express.Router();

// 原始体由 index.js 全局 express.json verify 钩子捕获（req.rawBody，仅 /api/callback/ 路径）
router.post('/api/callback/mxpsp', (req, res) => {
  handleCallback(getDB(), req, res).catch((e) => {
    console.error('[callback/mxpsp]', e.message);
    res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  });
});

async function handleCallback(db, req, res) {
  const raw = (req.rawBody || Buffer.from('')).toString('utf-8');
  // 1. 验签：失败 401，不进任何事务
  //    L03：生产环境密钥不安全时 getSecret 抛错 → 5xx 拒绝服务，绝不带病验签入账
  const sig = req.headers['x-signature'] || '';
  let secret;
  try {
    secret = psp.getSecret();
  } catch (e) {
    console.error('[callback/mxpsp]', e.message);
    return res.status(503).json({ code: 503, msg: 'payment verification unavailable', data: null });
  }
  if (!sign.verify(secret, raw, sig)) {
    return res.status(401).json({ code: 401, msg: 'invalid signature', data: null });
  }
  // 2. 解析（各通道 parseCallback 同构）
  const parsed = psp.PROVIDERS.spei.parseCallback(raw);
  if (!parsed.pay_id || !parsed.provider_txn_id) {
    return res.json({ code: 400, msg: '缺少 pay_id/provider_txn_id', data: null });
  }
  const order = db.prepare('SELECT * FROM mxpay_order WHERE pay_id = ?').get(parsed.pay_id);
  if (!order) return res.json({ code: 404, msg: 'Orden de recarga no encontrada', data: null });

  // 3-5. 原子入账事务（D01）：占位+核对+赠送+本金同事务；事务体内无 await（async 钩子全部留在外面，铁律 J.3）
  const result = db.transaction(() => {
    // 占位：仅 pending/expired 可被置 paid（幂等红线：同 txn 重复推送只入账一次）
    const claimed = db.prepare(
      "UPDATE mxpay_order SET status = 'paid', provider_txn_id = ?, paid_at = datetime('now') WHERE pay_id = ? AND status IN ('pending','expired')"
    ).run(parsed.provider_txn_id, parsed.pay_id);
    if (!claimed.changes) return { dup: true };
    if (parsed.status !== 'paid') {
      db.prepare("UPDATE mxpay_order SET status = 'failed', response = ? WHERE pay_id = ?").run('callback:' + parsed.status, parsed.pay_id);
      return { status: 'failed' };
    }
    // 金额核对：不符 → failed + 审计，绝不入账
    if (Number(parsed.amount) !== Number(order.amount)) {
      db.prepare("UPDATE mxpay_order SET status = 'failed', response = ? WHERE pay_id = ?")
        .run(`amount_mismatch: expected=${order.amount} got=${parsed.amount}`, parsed.pay_id);
      console.error(`[callback/mxpsp] 金额不符 pay_id=${parsed.pay_id} 期望=${order.amount} 实收=${parsed.amount}`);
      return { status: 'failed', reason: 'amount_mismatch' };
    }
    // 首充判定（事务内读，与写入一致）+ 首充活动赠送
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
    // pool: balance —— 充值本金（+赠送同池）走 wallet 唯一入口（J15/红线 A1）；失败抛错=整单回滚
    wallet.credit(db, order.member_id, order.amount, 'balance', 'deposit', order.pay_id);
    return { status: 'paid', credited: order.amount, bonus: bonusGranted, net, wasFirstDeposit };
  })();

  if (result.dup) return res.json({ code: 200, msg: 'success', data: { dup: true } });
  if (result.status === 'failed') return res.json({ code: 200, msg: 'success', data: result });

  // 6. 钩子链（事务外：失败只记日志，不回滚已入账资金）
  try {
    agency.onNetDeposit(db, order.member_id, result.net);
  } catch (e) { console.error('[callback] agency hook:', e.message); }
  try {
    const attr = db.prepare('SELECT click_id FROM attribution WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(order.member_id);
    const event = result.wasFirstDeposit ? 'FirstDeposit' : 'Purchase';
    capi.emit(db, event, { click_id: attr && attr.click_id, member_id: order.member_id, value: result.net, currency: 'MXN' });
  } catch (e) { console.error('[callback] capi hook:', e.message); }
  try {
    const campaigns = require('../lib/campaigns');
    await campaigns.onDepositPaid(db, order.member_id, result.net, result.wasFirstDeposit);
  } catch (e) { console.error('[callback] campaign hook:', e.message); }

  return res.json({ code: 200, msg: 'success', data: { status: 'paid', credited: result.credited, bonus: result.bonus, net: result.net } });
}

// OXXO/SPEI 过期 job：60s 扫 pending 且 expires_at 已过 → expired
// （迟到回调仍可入账：入账占位条件含 expired，事务内以回调为准）
function startExpiryJob(db) {
  const tick = () => {
    try {
      const r = db.prepare("UPDATE mxpay_order SET status = 'expired' WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at < datetime('now')").run();
      if (r.changes) console.log('[mx-expiry] expired:', r.changes);
    } catch (e) { console.error('[mx-expiry]', e.message); }
  };
  tick();
  return setInterval(tick, 60000);
}

module.exports = router;
module.exports.handleCallback = handleCallback;
module.exports.startExpiryJob = startExpiryJob;
