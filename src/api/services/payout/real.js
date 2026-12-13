// 真实出金 Provider——generic 代付插槽（**预接线≠已联调**）
// 场景：自有/朋友的 D0 通道提供代付（payout/disbursement）API——填三项即用：
//   PAYOUT_PROVIDER=generic + GENERIC_PAYOUT_BASE_URL/API_KEY/SECRET
// 约定形状（[GENERIC-PAYOUT-NOT-VERIFIED] 联调时按通道方 API 文档逐字段核对）：
//   创建：POST {base}/payouts  Authorization: Bearer <key>
//         body { payout_id(=cashout_id), amount_minor, currency, clabe, payee_name, callback_url }
//         响应 { payout_txn_id }（收不到 → ERR_PAYOUT_SHAPE，事务整体回滚不落 paid）
//   回调：POST /api/callback/payout/generic  头 x-signature=HMAC-SHA256(secret, body)
//         body { payout_id, txn_id, status: PAID|FAILED, amount_minor, currency }
//         → 回执落 cashout.response 审计（paid 已终态不反向迁移；FAILED 告警人工对账——
//           自动退回涉及资金状态机反转，联调期先人工，避免错退）
// D-J2 说明：transition('paid') 保持同步单事务（create 成功+回执号落库才 paid）；
//   异步到账由回调记录 response，真实到账时效以通道对账为准
const crypto = require('crypto');
const credentials = require('../../lib/credential-resolver');

function config() {
  const baseUrl = credentials.readRuntime('GENERIC_PAYOUT_BASE_URL').replace(/\/+$/, '');
  const apiKey = credentials.readRuntime('GENERIC_PAYOUT_API_KEY');
  const secret = credentials.readRuntime('GENERIC_PAYOUT_SECRET');
  return { baseUrl, apiKey, secret, realReady: !!(baseUrl && apiKey && secret) };
}

function ready() {
  return credentials.readRuntime('PAYOUT_PROVIDER', 'generic') === 'generic' && config().realReady; // 当前唯一真实实现=generic
}

async function payout(db, cashoutRow) {
  const cfg = config();
  // M15：重试锁先于凭证检查——防重复打款的安全闸不被凭证状态掩盖
  // （processing/paid 锁定单即使凭证临时缺失也必须拒绝重发，而不是先报 NOT_READY 放过锁检查）
  const cashout = require('../../lib/cashout');
  // L28：重试锁——processing（在途未决）/paid（完成）拒绝重发；accepted（已提交失联）/failed/retryable/null 可重试。
  // 防重复打款由 Idempotency-Key（Provider 侧返回首个受理结果）+ processing 锁共同保证。
  const from = cashoutRow.provider_status || null;
  const LOCKED = new Set(['processing', 'paid']);
  if (LOCKED.has(from)) {
    const e = new Error(`ERR_PAYOUT_RETRY_LOCKED: provider_status=${from} — bloqueo de reintento (processing=en curso; paid=completado). Verifica el estado en el Provider antes de reenviar`);
    e.code = 'ERR_PAYOUT_RETRY_LOCKED';
    e.businessCode = 422;
    throw e;
  }
  if (!ready()) {
    const e = new Error('ERR_PAYOUT_NOT_READY: PAYOUT_MODE=real pero faltan credenciales de pago (PAYOUT_PROVIDER=generic + GENERIC_PAYOUT_BASE_URL/API_KEY/SECRET)');
    e.code = 'ERR_PAYOUT_NOT_READY';
    e.businessCode = 503;
    throw e;
  }
  // L26：提交前记录 Provider 状态 accepted（受理申报）；同步失败/超时在 catch 里记 failed。
  // 禁止创建即 paid——paid 只能由 Provider 回调（callback-payout）经 recordProviderStatus 写入。
  // L28：重试上限（PAYOUT_MAX_RETRIES，缺省 5）——accepted 次数即提交次数；超限进死信（人工对账）
  const maxRetries = Number(process.env.PAYOUT_MAX_RETRIES || 5);
  let submitCount = 0;
  try { submitCount = (JSON.parse(cashoutRow.payout_events || '[]').filter((ev) => ev.to === 'accepted')).length; } catch { submitCount = 0; }
  if (submitCount >= maxRetries) {
    const e = new Error(`ERR_PAYOUT_RETRY_EXHAUSTED: ${submitCount} envíos (límite ${maxRetries}) — pasa a dead-letter, conciliación manual`);
    e.code = 'ERR_PAYOUT_RETRY_EXHAUSTED';
    e.businessCode = 422;
    throw e;
  }
  cashout.recordProviderStatus(db, cashoutRow.id, 'accepted', { note: submitCount > 0 ? `retry #${submitCount}` : 'submit to provider' });
  const resp = await fetch(cfg.baseUrl + '/payouts', {
    method: 'POST', redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + cfg.apiKey,
      // L28：Provider 幂等键 = cashout_id（重试同键 → Provider 返回首个受理结果，不重复打款）
      'Idempotency-Key': String(cashoutRow.cashout_id).slice(0, 64),
    },
    body: JSON.stringify({
      payout_id: cashoutRow.cashout_id,
      amount_minor: Number(cashoutRow.amount),
      currency: cashoutRow.currency || 'MXN',
      clabe: cashoutRow.clabe,
      payee_name: cashoutRow.clabe_name,
      callback_url: `${(process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '')}/api/callback/payout/generic`,
    }),
    signal: AbortSignal.timeout(15000),
  }).catch((e2) => {
    // L28：网络超时/连接断开 → retryable（可重试），不是 failed 终态
    const timedOut = e2.name === 'TimeoutError' || /abort|timeout|ECONNRESET|fetch failed/i.test(String(e2.message));
    try { cashout.recordProviderStatus(db, cashoutRow.id, 'retryable', { note: (timedOut ? 'network timeout/disconnect: ' : 'http error: ') + e2.message.slice(0, 60) }); } catch { /* 状态机拒绝时保留原始异常 */ }
    throw Object.assign(new Error('ERR_PAYOUT_HTTP: ' + e2.message), { code: 'ERR_PAYOUT_HTTP', businessCode: 503 });
  });
  // L28：429 Retry-After → retryable（限流退避；不进 failed 终态）
  if (resp.status === 429) {
    try { cashout.recordProviderStatus(db, cashoutRow.id, 'retryable', { note: 'provider 429 (rate limit), retry-after=' + (resp.headers.get('retry-after') || '?') }); } catch { /* 保留原异常 */ }
    throw Object.assign(new Error('ERR_PAYOUT_RATE_LIMITED: provider 429 — reintenta más tarde'), { code: 'ERR_PAYOUT_RATE_LIMITED', businessCode: 429 });
  }
  const j = await resp.json().catch(() => null);
  const txn = j && (j.payout_txn_id || j.txn_id || j.transaction_id || j.id);
  if (!resp.ok || !txn) {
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
  const amount = j.amount_minor;
  const minor = typeof amount === 'number' || (typeof amount === 'string' && /^\d+$/.test(amount))
    ? Number(amount) : null;
  return {
    payout_id: j.payout_id || j.cashout_id || null,
    txn_id: j.txn_id != null ? String(j.txn_id) : null,
    status: String(j.status || '').toUpperCase(),
    amount_minor: Number.isSafeInteger(minor) && minor > 0 ? minor : null,
    currency: typeof j.currency === 'string' ? j.currency.toUpperCase() : null,
  };
}

module.exports = { name: 'generic-payout', config, ready, payout, verifySignature, parseCallback };
