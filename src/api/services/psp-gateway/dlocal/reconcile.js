/**
 * LOOP-M M06（G-114）：dLocal 查单对账兜底（reconcile）。
 *   场景：回调丢失/延迟时，对 pending 订单主动查单（client.getPayment）补账。
 *   纪律与回调链（routes/callback-dlocal.js handleCallback）同构：
 *   - 只补 pending/expired（占位条件同一条——幂等红线 A4：查单与回调殊途同归只入账一次；
 *     回调先到时订单已 paid，reconcile 跳过）
 *   - 金额不符（major→minor 换算后 ≠ order.amount）→ failed + response 注记，绝不入账
 *   - 查单网络失败 → 跳过该单计数，不炸批（下轮重试）
 *   - 入账走 wallet.credit 唯一入口（红线 A1，balance 池，source=deposit）
 *   超时窗：只查 created_at 早于 olderThanMinutes 的单（给回调留到达时间，缺省 10 分钟）。
 */
'use strict';
const currency = require('../../../lib/currency');
const wallet = require('../../../lib/wallet');

/**
 * @param db SQLite
 * @param {{getPayment?: Function, olderThanMinutes?: number, limit?: number}} opts
 *   getPayment 注入（fake 契约测试用）；缺省用 client.getPayment（真实态凭证齐才可查，MOCK 态跳过）
 * @returns {{scanned:number, reconciled:number, skipped:number, failed:number, errors:number}}
 */
async function reconcilePendingPayments(db, opts = {}) {
  const client = require('./client');
  const cfg = require('./index').config();
  const olderThan = opts.olderThanMinutes !== undefined ? opts.olderThanMinutes : 10;
  const limit = opts.limit || 50;
  const getPayment = opts.getPayment || ((paymentId) => client.getPayment(cfg, paymentId, process.env.DLOCAL_SANDBOX === 'on'));

  const out = { scanned: 0, reconciled: 0, skipped: 0, failed: 0, errors: 0 };
  // MOCK 态无真实查单语义（夹具链由回调驱动）——但注入 getPayment 的调用方（契约测试/沙箱核对）不受此限
  if (cfg.mock && !opts.getPayment) return out;

  const rows = db.prepare(`
    SELECT * FROM mxpay_order
    WHERE status IN ('pending','expired')
      AND provider_txn_id IS NULL
      AND created_at <= datetime('now', '-' || ? || ' minutes')
    ORDER BY created_at ASC LIMIT ?`).all(olderThan, limit);

  for (const order of rows) {
    out.scanned += 1;
    let pay;
    try {
      pay = await getPayment(order.pay_id);
    } catch (e) {
      out.errors += 1; // 网络失败跳过，下轮重试
      continue;
    }
    if (!pay || String(pay.status || '').toUpperCase() !== 'PAID') { out.skipped += 1; continue; }
    // 金额核对：dLocal 返回 major（两位小数）→ minor 换算后必须等于订单金额
    const currencyCode = pay.currency ? String(pay.currency).toUpperCase() : (order.currency || 'MXN');
    const amountMinor = currency.toMinor(currencyCode, Number(pay.amount));
    if (Number(order.amount) !== amountMinor) {
      db.prepare("UPDATE mxpay_order SET status = 'failed', response = ? WHERE pay_id = ? AND status IN ('pending','expired')")
        .run(`reconcile_amount_mismatch: expected=${order.amount} got=${amountMinor}`, order.pay_id);
      console.error(`[dlocal/reconcile] 金额不符 pay_id=${order.pay_id} 期望=${order.amount} 实收=${amountMinor}`);
      out.failed += 1;
      continue;
    }
    // 占位+入账同事务（与回调链同判据；回调先到时占位失败 → 跳过不重复入账）
    const claimed = db.transaction(() => {
      const c = db.prepare(
        "UPDATE mxpay_order SET status = 'paid', provider_txn_id = ?, paid_at = datetime('now'), response = 'credited:reconcile' WHERE pay_id = ? AND status IN ('pending','expired')"
      ).run(String(pay.id || pay.payment_id || ''), order.pay_id);
      if (!c.changes) return false;
      wallet.credit(db, order.member_id, order.amount, 'balance', 'deposit', order.pay_id);
      return true;
    })();
    if (claimed) out.reconciled += 1; else out.skipped += 1;
  }
  return out;
}

module.exports = { reconcilePendingPayments };
