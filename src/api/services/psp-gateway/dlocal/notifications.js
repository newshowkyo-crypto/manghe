/**
 * dlocal/notifications.js — LOOP-L L20：dLocal 通知（回调）验签与事件解析（官方规范形状）。
 *
 * 官方规范（docs.dlocal.com/reference/notifications-v2-platforms + payins-security，2026-11 核对）：
 *   - dLocal 发送的头：X-Login、X-Date、Signature（无 'V2-HMAC-SHA256, Signature:' 前缀，纯 hex）
 *   - 签名原文 = X-Login + X-Date + 原始请求体字节（rawBody，不得重序列化）
 *   - key = 商户 secretKey；HMAC-SHA256；恒时比对
 *   - 通知重试：每小时一次直至端点 200，最长 7 天——端点必须幂等（重复通知只处理一次）
 *
 * 旧 LOOP-I 形状（x-hash 头、规范串 login|transKey|date、不含 body）与官方现行规范不一致：
 * 按卡面收口决策，旧格式只作为「明确拒绝 + 诊断日志」，绝不作为成功分支。
 * MOCK 态（DLOCAL_MOCK=on，无真实凭证）：为端到端测试保留 dev 签名路径——接受 hmac(dev-dlocal-secret, '||'+date)
 * 形状（与 e2e/既有测试的夹具一致）；生产（realReady 且 MOCK=off）绝不走 mock 路径。
 */
const crypto = require('crypto');

/** 官方 V2 通知签名：HMAC-SHA256(secret, X-Login + X-Date + rawBody) hex */
function notificationSignatureOf(login, date, secret, rawBody) {
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf-8');
  return crypto.createHmac('sha256', secret).update(login).update(date).update(bodyBuf).digest('hex');
}

/** 恒时比较（长度不等直接 false） */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a), 'utf-8');
  const bb = Buffer.from(String(b), 'utf-8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * 通知验签（L20）。
 * @param headers 请求头（小写键）
 * @param rawBody 原始体（Buffer 或 string）
 * @param cfg { login, transKey, secret, mock, realReady }
 * @returns { ok: boolean, reason?: string } reason 供诊断日志（不含密钥）
 */
function verifyNotification(headers, rawBody, cfg) {
  const login = String(headers['x-login'] || '');
  const date = String(headers['x-date'] || '');
  const signature = String(headers['signature'] || '');
  const legacyHash = String(headers['x-hash'] || '');

  // 1) MOCK 态（无真实凭证；端到端夹具）：保留旧 dev 形状（与 e2e/测试夹具一致）
  if (cfg.mock && !cfg.realReady) {
    if (!date || !legacyHash) return { ok: false, reason: 'MOCK notification missing x-date/x-hash' };
    const expected = crypto.createHmac('sha256', 'dev-dlocal-secret').update('||' + date).digest('hex');
    if (safeEqual(expected, legacyHash)) return { ok: true };
    return { ok: false, reason: 'MOCK signature mismatch' };
  }

  // 2) 真实态：官方 V2 形状——三头齐备 + 原文签名
  if (!login || !date || !signature) {
    // 旧 x-hash 头出现 → 明确拒绝 + 诊断（不是成功分支）
    if (legacyHash) return { ok: false, reason: 'legacy x-hash header: dLocal V2 uses Signature header (x-login+x-date+rawBody)' };
    return { ok: false, reason: 'missing x-login/x-date/Signature headers' };
  }
  if (cfg.login && login !== cfg.login) return { ok: false, reason: 'x-login mismatch' };
  const expected = notificationSignatureOf(login, date, cfg.secret, rawBody);
  if (!safeEqual(expected, signature)) {
    if (legacyHash) return { ok: false, reason: 'signature mismatch (legacy x-hash present and ignored)' };
    return { ok: false, reason: 'signature mismatch' };
  }
  return { ok: true };
}

/**
 * 通知事件解析（官方通知 JSON 形状）：
 *   PAYIN:      { event: 'PAYMENT...', ... } 或既有 { order_id, payment_id, status, currency, amount }
 *   REFUND:     含 refund 数据（refund_id / refunded amount）
 *   CHARGEBACK: dispute 形状
 * 返回同构事件 { type, pay_id, provider_txn_id, status, currency, amount, event_id }。
 * event_id 取 provider 的唯一事件标识（payment_id/refund_id/dispute_id + status 组合）用于去重。
 */
function parseNotification(raw) {
  let j = null;
  try { j = JSON.parse(String(raw)); } catch { /* 非法体 */ }
  if (!j) return { type: 'INVALID', pay_id: null, provider_txn_id: null, status: null, currency: null, amount: null, event_id: null };

  const type = String(j.event_type || j.event || '').toUpperCase();
  // 金额：refund/chargeback 可能给不同字段；主金额字段 amount
  const amount = j.amount != null ? Number(j.amount) : (j.refund_amount != null ? Number(j.refund_amount) : (j.dispute_amount != null ? Number(j.dispute_amount) : null));
  // 事件唯一标识：显式 event_id > refund_id > dispute_id > payment_id+status
  const eventId = j.event_id || j.refund_id || j.dispute_id || (j.payment_id != null ? `${j.payment_id}:${j.status || ''}` : null);
  const out = {
    type: type || 'PAYMENT',
    pay_id: j.order_id || null,
    provider_txn_id: j.payment_id != null ? String(j.payment_id) : null,
    status: j.status || null,
    currency: j.currency ? String(j.currency).toUpperCase() : null,
    amount: Number.isFinite(amount) ? amount : null,
    event_id: eventId ? String(eventId) : null,
  };
  if (type.includes('REFUND')) out.type = 'REFUND';
  else if (type.includes('CHARGEBACK') || type.includes('DISPUTE')) out.type = 'CHARGEBACK';
  else if (type.includes('PAYMENT') || out.status) out.type = 'PAYIN';
  return out;
}

module.exports = { notificationSignatureOf, verifyNotification, parseNotification, safeEqual };
