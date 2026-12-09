// /api/callback/payout/generic（出金代付通道回执——编排版；L27 失败回调反转）
// 验签 401（HMAC-SHA256 secret, rawBody）→ 回执落 cashout.response 审计 + Provider 状态机（L26）。
// 语义（L27）：
//   PAID 回执   → recordProviderStatus(paid)（Provider 侧终态；业务 paid 的推进保持 admin 审批链不变）
//   FAILED/REJECTED/EXPIRED 回执 → recordProviderStatus(failed)（保留失败原因）+ 若业务已 paid 则反转：
//                 资金退回 prize_cash（cashout_refund 源，与后台 rejected 同口径）并把 cashout.status
//                 回退 rejected（审计 note 带失败原因）；同事务（恒等式不破）。
//   不可覆盖：provider 已 paid 终态的单不能被（伪造）失败回执覆盖——FAILED 在 provider paid 时只落
//   审计告警（乱序/重复失败），不改 provider_status、不动资金。
const express = require('express');
const { getDB } = require('../lib/db');
const realPayout = require('../services/payout/real');
const cashout = require('../lib/cashout');
const wallet = require('../lib/wallet');

const router = express.Router();

const FAILURE_STATUSES = new Set(['FAILED', 'REJECTED', 'EXPIRED']);

router.post('/api/callback/payout/generic', (req, res) => {
  handleCallback(getDB(), req, res).catch((e) => {
    console.error('[callback/payout]', e.message);
    res.status(e.businessCode || 500).json({ code: e.businessCode || 500, msg: 'Error interno del servidor', data: null });
  });
});

async function handleCallback(db, req, res) {
  const raw = (req.rawBody || Buffer.from('')).toString('utf-8');
  if (!realPayout.verifySignature(req.headers || {}, raw)) {
    return res.status(401).json({ code: 401, msg: 'invalid signature', data: null });
  }
  const p = realPayout.parseCallback(raw);
  if (!p || !p.payout_id) return res.json({ code: 400, msg: 'Falta payout_id.', data: null });
  const row = db.prepare('SELECT * FROM cashout WHERE cashout_id = ?').get(p.payout_id);
  if (!row) return res.json({ code: 404, msg: 'cashout no encontrada', data: null });

  const isFailure = FAILURE_STATUSES.has(p.status);
  const isPaid = p.status === 'PAID';
  if (isPaid || isFailure) {
    const expectedTxn = row.provider_txn || row.spei_ref;
    const mismatch = p.amount_minor !== row.amount ? 'amount'
      : p.currency !== (row.currency || 'MXN') ? 'currency'
      : (expectedTxn && p.txn_id !== expectedTxn) || (isPaid && !p.txn_id) ? 'transaction'
      : null;
    if (mismatch) {
      console.warn('[callback/payout] receipt rejected: %s mismatch, cashout=%s', mismatch, row.id);
      return res.status(422).json({ code: 422, msg: 'El comprobante no coincide con el retiro.', data: null });
    }
  }

  const result = db.transaction(() => recordReceipt(db, row, p, { isFailure, isPaid }))();
  return res.json({ code: 200, msg: 'success', data: result });
}

function recordReceipt(db, row, p, { isFailure, isPaid }) {
  const mark = p.status === 'PAID' ? 'payout_paid_ok' : `payout_${String(p.status).toLowerCase()}`;
  const reasonNote = `${mark}:txn=${p.txn_id || '?'}:amount=${p.amount_minor != null ? p.amount_minor : '?'}`;

  // ---- Provider 状态机推进（L26 recordProviderStatus；终态重复/乱序在此处理） ----
  let providerAction = 'intermediate-ignored';
  if (row.provider_status === 'paid') {
    // provider 终态 paid：后续回执只落审计（重复 PAID 幂等；FAILED 属乱序——不覆盖）
    providerAction = isPaid ? 'duplicate-paid-ignored' : 'failed-after-paid-ignored';
  } else if (row.provider_status === 'failed') {
    // provider 终态 failed：重复失败幂等忽略
    providerAction = 'duplicate-failed-ignored';
  } else if (isPaid) {
    if (!row.provider_status) {
      // L28 兼容：历史单（admin 在 mock 态直接 paid、未走状态机）收到 PAID 回执——补记 provider 终态
      // （跳级容错：直接写 paid + 事件标注 late-record，不经 null→paid 状态机拒绝）
      let evs = [];
      try { evs = row.payout_events ? JSON.parse(row.payout_events) : []; } catch { evs = []; }
      evs.push({ at: new Date().toISOString(), from: 'null', to: 'paid', note: 'late-record (legacy paid row)', txn: p.txn_id || null });
      db.prepare("UPDATE cashout SET provider_status = 'paid', provider_txn = COALESCE(?, provider_txn), payout_events = ?, updated_at = datetime('now') WHERE id = ?")
        .run(p.txn_id || null, JSON.stringify(evs), row.id);
      providerAction = 'late-record-legacy';
    } else {
      cashout.recordProviderStatus(db, row.id, 'paid', { providerTxn: p.txn_id || undefined, note: reasonNote });
      providerAction = 'provider-paid';
    }
  } else if (isFailure) {
    cashout.recordProviderStatus(db, row.id, 'failed', { providerTxn: p.txn_id || undefined, note: reasonNote });
    providerAction = 'provider-failed';
  }

  // ---- L27 资金反转：失败回执且业务状态是 paid（已标记付出）→ 退回 prize_cash + 业务状态回退 rejected ----
  let reversal = 'none';
  if (isFailure) {
    if (row.provider_status === 'paid') {
      reversal = 'blocked-provider-paid'; // 伪造失败不反转（providerAction 已忽略）
    } else if (row.status === 'paid') {
      // 同事务：退回本金+fee → 业务状态回退 rejected（审计 note 带失败原因）——恒等式保持
      const tx = db.transaction(() => {
        wallet.credit(db, row.member_id, row.amount + row.fee, 'prize_cash', 'cashout_refund', 'payout_failed_reversal:' + row.cashout_id);
        db.prepare("UPDATE cashout SET status = 'rejected', audit_note = ?, updated_at = datetime('now') WHERE id = ?")
          .run('payout-failed reversal: ' + reasonNote, row.id);
      });
      tx();
      reversal = 'refunded';
      console.error(`[callback/payout] 失败反转：cashout=${row.cashout_id} 退回 ${row.amount + row.fee} 分（prize_cash），业务状态 paid→rejected`);
    } else {
      reversal = 'not-needed'; // 业务未到 paid：资金尚未标记付出，失败原因已保留（重试链/人工处理）
    }
  }

  db.prepare("UPDATE cashout SET response = ?, updated_at = datetime('now') WHERE cashout_id = ?")
    .run(`${reasonNote}|provider=${providerAction}|reversal=${reversal}`, p.payout_id);

  if (isFailure) {
    console.error(`[callback/payout] 代付失败回执：cashout=${p.payout_id} status=${p.status} txn=${p.txn_id} provider=${providerAction} reversal=${reversal}`);
  }
  return { recorded: mark, provider: providerAction, reversal };
}

module.exports = router;
module.exports.handleCallback = handleCallback;
