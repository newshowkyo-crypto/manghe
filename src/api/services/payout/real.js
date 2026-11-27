// 真实出金 Provider——generic 代付插槽（**预接线≠已联调**）
// 场景：自有/朋友的 D0 通道提供代付（payout/disbursement）API——填三项即用：
//   PAYOUT_PROVIDER=generic + GENERIC_PAYOUT_BASE_URL/API_KEY/SECRET
// 约定形状（[GENERIC-PAYOUT-NOT-VERIFIED] 联调时按通道方 API 文档逐字段核对）：
//   创建：POST {base}/payouts  Authorization: Bearer <key>
//         body { payout_id(=cashout_id), amount_minor, currency, clabe, payee_name, callback_url }
//         响应 { payout_txn_id }（收不到 → ERR_PAYOUT_SHAPE，事务整体回滚不落 paid）
//   回调：POST /api/callback/payout/generic  头 x-signature=HMAC-SHA256(secret, body)
//         body { payout_id, txn_id, status: PAID|FAILED, amount_minor }
//         → 回执落 cashout.response 审计（paid 已终态不反向迁移；FAILED 告警人工对账——
//           自动退回涉及资金状态机反转，联调期先人工，避免错退）
// D-J2 说明：transition('paid') 保持同步单事务（create 成功+回执号落库才 paid）；
//   异步到账由回调记录 response，真实到账时效以通道对账为准
const crypto = require('crypto');

function config() {
  const baseUrl = (process.env.GENERIC_PAYOUT_BASE_URL || '').replace(/\/+$/, '');
  const apiKey = process.env.GENERIC_PAYOUT_API_KEY || '';
  const secret = process.env.GENERIC_PAYOUT_SECRET || '';
  return { baseUrl, apiKey, secret, realReady: !!(baseUrl && apiKey && secret) };
}

function ready() {
  return process.env.PAYOUT_PROVIDER !== 'estafeta' && config().realReady; // 当前唯一真实实现=generic
}

async function payout(db, cashoutRow) {
  const cfg = config();
  if (!ready()) {
    const e = new Error('ERR_PAYOUT_NOT_READY: PAYOUT_MODE=real pero faltan credenciales de pago (PAYOUT_PROVIDER=generic + GENERIC_PAYOUT_BASE_URL/API_KEY/SECRET)');
    e.code = 'ERR_PAYOUT_NOT_READY';
    e.businessCode = 503;
    throw e;
  }
  // L26：提交前记录 Provider 状态 accepted（受理申报）；同步失败/超时在 catch 里记 failed。
  // 禁止创建即 paid——paid 只能由 Provider 回调（callback-payout）经 recordProviderStatus 写入。
  const cashout = require('../../lib/cashout');
  cashout.recordProviderStatus(db, cashoutRow.id, 'accepted', { note: 'submit to provider' });
  const resp = await fetch(cfg.baseUrl + '/payouts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
    body: JSON.stringify({
      payout_id: cashoutRow.cashout_id,
      amount_minor: Number(cashoutRow.amount),
      currency: cashoutRow.currency || 'MXN',
      clabe: cashoutRow.clabe,
      payee_name: cashoutRow.clabe_name,
      callback_url: `${process.env.PUBLIC_BASE_URL || ''}/api/callback/payout/generic`,
    }),
    signal: AbortSignal.timeout(15000),
  }).catch((e2) => {
    try { cashout.recordProviderStatus(db, cashoutRow.id, 'failed', { note: 'http error: ' + e2.message.slice(0, 80) }); } catch { /* 状态机拒绝时保留原始异常 */ }
    throw Object.assign(new Error('ERR_PAYOUT_HTTP: ' + e2.message), { code: 'ERR_PAYOUT_HTTP', businessCode: 503 });
  });
  const j = await resp.json().catch(() => null);
  const txn = j && (j.payout_txn_id || j.txn_id || j.transaction_id || j.id);
  if (!txn) {
    try { cashout.recordProviderStatus(db, cashoutRow.id, 'failed', { note: 'shape error: no payout_txn_id' }); } catch { /* 保留原始异常 */ }
    throw Object.assign(new Error('ERR_PAYOUT_SHAPE: la respuesta del pago no trae payout_txn_id (verifica el nombre del campo con la documentación del proveedor)'), { code: 'ERR_PAYOUT_SHAPE', businessCode: 503 });
  }
  // Provider 侧进入 processing（已受理有单号；paid 等回调）
  cashout.recordProviderStatus(db, cashoutRow.id, 'processing', { providerTxn: String(txn), note: 'accepted by provider' });
  return { spei_ref: String(txn), provider: 'generic_payout', eta: 'D0-1d' };
}

/** 出金回调验签/解析（routes/callback-payout 消费） */
function verifySignature(headers, rawBody) {
  const cfg = config();
  const sig = (headers['x-signature'] || '').toString();
  if (!sig || !cfg.secret) return false;
  const expected = crypto.createHmac('sha256', cfg.secret).update(String(rawBody)).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseCallback(raw) {
  let j = null;
  try { j = JSON.parse(String(raw)); } catch { /* 非法体 */ }
  if (!j) return null;
  return {
    payout_id: j.payout_id || j.cashout_id || null,
    txn_id: j.txn_id != null ? String(j.txn_id) : null,
    status: String(j.status || '').toUpperCase(),
    amount_minor: j.amount_minor != null ? Number(j.amount_minor) : null,
  };
}

module.exports = { name: 'generic-payout', config, ready, payout, verifySignature, parseCallback };
