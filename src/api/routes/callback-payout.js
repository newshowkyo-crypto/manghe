// /api/callback/payout/generic（出金代付通道回执——编排版）
// 验签 401（HMAC-SHA256 secret, rawBody）→ 回执落 cashout.response 审计
// 状态机语义：paid 已是终态，本端点只记录到账回执（paid_ok / payout_failed 告警）；
//   通道报 FAILED → console.error 告警 + response 标 payout_failed（人工对账处理，
//   不做自动资金反转——错退风险高于延迟，联调期先人工）
const express = require('express');
const { getDB } = require('../lib/db');
const realPayout = require('../services/payout/real');

const router = express.Router();

router.post('/api/callback/payout/generic', (req, res) => {
  handleCallback(getDB(), req, res);
});

async function handleCallback(db, req, res) {
  const raw = (req.rawBody || Buffer.from('')).toString('utf-8');
  if (!realPayout.verifySignature(req.headers || {}, raw)) {
    return res.status(401).json({ code: 401, msg: 'invalid signature', data: null });
  }
  const p = realPayout.parseCallback(raw);
  if (!p || !p.payout_id) return res.json({ code: 400, msg: 'Falta payout_id.', data: null });
  const row = db.prepare('SELECT cashout_id, status, amount, spei_ref FROM cashout WHERE cashout_id = ?').get(p.payout_id);
  if (!row) return res.json({ code: 404, msg: 'cashout no encontrada', data: null });
  const mark = p.status === 'PAID' ? 'payout_paid_ok' : `payout_${String(p.status).toLowerCase()}`;
  db.prepare("UPDATE cashout SET response = ?, updated_at = datetime('now') WHERE cashout_id = ?")
    .run(`${mark}:txn=${p.txn_id || '?'}:amount=${p.amount_minor != null ? p.amount_minor : '?'}`, p.payout_id);
  if (p.status !== 'PAID') {
    console.error(`[callback/payout] ⚠ 代付通道回执非 PAID：cashout=${p.payout_id} status=${p.status} txn=${p.txn_id}（人工对账处理）`);
  }
  return res.json({ code: 200, msg: 'success', data: { recorded: mark } });
}

module.exports = router;
module.exports.handleCallback = handleCallback;
