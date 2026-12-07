/**
 * R15-P1-02: 签名回调/通知/归因 outbox 产品实现
 * 
 * 1. 签名回调：接收本地 HTTP fixture 的签名回调，验证签名，更新支付状态
 * 2. 通知发送：由真实事件同事务触发，发送到本地 HTTP fixture
 * 3. 归因 outbox：由真实订单事件同事务触发，发送到本地 HTTP fixture
 * 
 * 红线：仅 127.0.0.1，不真实外联
 */
const crypto = require('crypto');
const http = require('http');
const { getDB } = require('./db');
const idem = require('./idempotency');
const credentials = require('./credential-resolver');

// H3: 不再硬编码默认密钥。必须通过环境变量提供。
// R22-P1-03: 加强校验——长度过短或模板占位符一律拒绝，避免部署时随手填弱值。
// The secret is resolved lazily for each callback so vault rotation applies
// without restarting the process. The exported legacy marker stays null and
// never contains a secret value.
const DEFAULT_CALLBACK_SECRET = null;
function callbackSecret() { return credentials.readRuntime('CALLBACK_SECRET'); }
const DEFAULT_FIXTURE_PORT = Number(process.env.FIXTURE_PORT || 3651);
const DEFAULT_TIMEOUT_MS = Number(process.env.FIXTURE_TIMEOUT_MS || 5000);
const DEFAULT_MAX_RETRIES = 5;

const CALLBACK_WEAK_SECRETS = ['your-callback-secret', 'change-this', 'changeme', 'secret'];

// R22-P1-03: 允许显式传入 IP 白名单（逗号分隔），默认仅回环地址。
const CALLBACK_ALLOWED_IPS = (process.env.CALLBACK_ALLOWED_IPS || '127.0.0.1,::1')
  .split(',').map(s => s.trim()).filter(Boolean);

if (!DEFAULT_CALLBACK_SECRET) {
  console.warn('[callback-handler] CALLBACK_SECRET no está definida; los endpoints de callback rechazarán todas las solicitudes');
}

function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }

// H3: 校验密钥存在
function requireSecret(secret) {
  if (!secret) fail(500, 'Clave de callback sin configurar (variable CALLBACK_SECRET)');
  const value = String(secret);
  if (value.length < 16 || CALLBACK_WEAK_SECRETS.includes(value.toLowerCase())) {
    fail(500, 'La clave de callback es corta o débil; configura una fuerte en CALLBACK_SECRET');
  }
  return value;
}

// R22-P1-03: 来源 IP 白名单。回调是无需登录的端点，仅靠签名不足以限制探测面，
// 叠加 IP 限制可避免暴露给非预期来源。默认只允许本机回环。
function assertAllowedClient(req) {
  const raw = req?.ip
    || req?.connection?.remoteAddress
    || req?.socket?.remoteAddress
    || '';
  // 归一化 IPv6 映射地址：::ffff:127.0.0.1 → 127.0.0.1
  const ip = String(raw).replace(/^::ffff:/i, '').replace(/^\[|\]$/g, '');
  if (!CALLBACK_ALLOWED_IPS.includes(ip)) {
    fail(403, 'El origen no está en la lista blanca de callbacks.');
  }
  return ip;
}

function ensureSchema(db) {
  idem.ensureTable(db);
  // 归因 outbox（R15-P1-02: order_id/order_no 允许 NULL 用于非订单事件）
  db.exec(`CREATE TABLE IF NOT EXISTS attribution_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    order_id INTEGER,
    order_no TEXT,
    member_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    retry_count INTEGER NOT NULL DEFAULT 0,
    max_retries INTEGER NOT NULL DEFAULT 5,
    next_retry_at TEXT,
    dead_letter_reason TEXT,
    ack_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_attr_outbox_status ON attribution_outbox(status, next_retry_at)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_attr_outbox_order ON attribution_outbox(order_id)`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_attr_outbox_event ON attribution_outbox(event_id)`);
  
  // 通知 outbox
  db.exec(`CREATE TABLE IF NOT EXISTS notification_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_key TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    channel TEXT NOT NULL DEFAULT 'inapp',
    payload TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    retry_count INTEGER NOT NULL DEFAULT 0,
    next_retry_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_notif_outbox_status ON notification_outbox(status, next_retry_at)`);
}

// ==================== 签名验证 ====================
function signPayload(payload, secret) {
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  return crypto.createHmac('sha256', secret).update(canonical).digest('hex');
}

function verifySignature(payload, signature, secret) {
  const expected = signPayload(payload, secret);
  const sigBuf = Buffer.from(signature, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

// ==================== 本地 HTTP fixture 发送 ====================
function sendToFixture(path, payload, timeoutMs = DEFAULT_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const options = {
      hostname: '127.0.0.1',
      port: DEFAULT_FIXTURE_PORT,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
      timeout: timeoutMs,
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ success: true, statusCode: res.statusCode, body: data });
        } else {
          reject(new Error(`Fixture returned ${res.statusCode}: ${data}`));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Fixture timeout'));
    });
    req.write(body);
    req.end();
  });
}

// ==================== 归因 outbox ====================
function createAttributionEvent(db, eventType, orderId, orderNo, memberId, payload) {
  const eventId = `ATTR_${Date.now()}_${require('./random').randomToken(8)}`;
  const payloadStr = JSON.stringify(payload);
  const id = Number(db.prepare(`INSERT INTO attribution_outbox (event_id, order_id, order_no, member_id, event_type, payload, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')`).run(eventId, orderId, orderNo, memberId, eventType, payloadStr).lastInsertRowid);
  return { id, event_id: eventId };
}

function getPendingAttribution(db, limit = 50) {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  return db.prepare(`SELECT * FROM attribution_outbox 
    WHERE status IN ('pending', 'retrying', 'rejected') 
    AND (next_retry_at IS NULL OR next_retry_at <= ?) 
    ORDER BY id LIMIT ?`).all(now, limit);
}

function markAttributionAcked(db, eventId) {
  db.prepare(`UPDATE attribution_outbox SET status='acked', ack_at=datetime('now'), updated_at=datetime('now') WHERE event_id=?`).run(eventId);
}

function markAttributionRetry(db, eventId, retryCount, reason) {
  const nextRetry = new Date(Date.now() + 60000 * (retryCount + 1)).toISOString().slice(0, 19).replace('T', ' ');
  const maxRetries = db.prepare('SELECT max_retries FROM attribution_outbox WHERE event_id=?').get(eventId)?.max_retries || DEFAULT_MAX_RETRIES;
  if (retryCount >= maxRetries) {
    db.prepare(`UPDATE attribution_outbox SET status='dead_letter', dead_letter_reason=?, retry_count=?, updated_at=datetime('now') WHERE event_id=?`)
      .run(reason || 'max retries exceeded', retryCount, eventId);
  } else {
    db.prepare(`UPDATE attribution_outbox SET status='retrying', retry_count=?, next_retry_at=?, updated_at=datetime('now') WHERE event_id=?`)
      .run(retryCount, nextRetry, eventId);
  }
}

// 处理归因 outbox（发送到本地 fixture）
async function processAttributionOutbox(db, limit = 50) {
  const pending = getPendingAttribution(db, limit);
  const results = [];
  for (const evt of pending) {
    try {
      await sendToFixture('/fixture/attribution', {
        event_id: evt.event_id,
        event_type: evt.event_type,
        order_no: evt.order_no,
        member_id: evt.member_id,
        payload: JSON.parse(evt.payload),
      });
      markAttributionAcked(db, evt.event_id);
      results.push({ event_id: evt.event_id, status: 'acked' });
    } catch (e) {
      markAttributionRetry(db, evt.event_id, evt.retry_count + 1, e.message);
      results.push({ event_id: evt.event_id, status: 'retry', error: e.message });
    }
  }
  return results;
}

// ==================== 通知 outbox ====================
function createNotificationEvent(db, eventType, memberId, payload, channel = 'inapp') {
  const eventKey = `NOTIF_${eventType}_${memberId}_${Date.now()}_${require('./random').randomToken(8)}`;
  const payloadStr = JSON.stringify(payload);
  const id = Number(db.prepare(`INSERT INTO notification_outbox (event_key, event_type, member_id, channel, payload, status)
    VALUES (?, ?, ?, ?, ?, 0)`).run(eventKey, eventType, memberId, channel, payloadStr).lastInsertRowid);
  return { id, event_key: eventKey };
}

function getPendingNotifications(db, limit = 50) {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  return db.prepare(`SELECT * FROM notification_outbox WHERE status=0 AND (next_retry_at IS NULL OR next_retry_at <= ?) ORDER BY id LIMIT ?`).all(now, limit);
}

function markNotificationSent(db, eventId) {
  db.prepare(`UPDATE notification_outbox SET status=1, updated_at=datetime('now') WHERE id=?`).run(eventId);
}

function markNotificationRetry(db, eventId, retryCount) {
  const nextRetry = new Date(Date.now() + 60000 * (retryCount + 1)).toISOString().slice(0, 19).replace('T', ' ');
  db.prepare(`UPDATE notification_outbox SET retry_count=?, next_retry_at=?, updated_at=datetime('now') WHERE id=?`).run(retryCount, nextRetry, eventId);
}

// 处理通知 outbox（发送到本地 fixture）
async function processNotificationOutbox(db, limit = 50) {
  const pending = getPendingNotifications(db, limit);
  const results = [];
  for (const evt of pending) {
    try {
      await sendToFixture('/fixture/notification', {
        event_key: evt.event_key,
        event_type: evt.event_type,
        member_id: evt.member_id,
        channel: evt.channel,
        payload: JSON.parse(evt.payload),
      });
      markNotificationSent(db, evt.id);
      results.push({ event_key: evt.event_key, status: 'sent' });
    } catch (e) {
      markNotificationRetry(db, evt.id, evt.retry_count + 1);
      results.push({ event_key: evt.event_key, status: 'retry', error: e.message });
    }
  }
  return results;
}

// ==================== 签名回调处理 ====================
function handlePaymentCallback(db, payload, signature, secret = callbackSecret()) {
  const paymentNo = String(payload.payment_no || '').trim();
  const amountMinor = Number(payload.amount_minor);
  const currency = String(payload.currency || 'MXN').trim().toUpperCase(); // U25：白名单兜底
  const status = String(payload.status || '').trim();
  const eventId = String(payload.event_id || '').trim();
  
  if (!paymentNo || !Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !status || !eventId) {
    fail(400, 'Parámetros de callback no válidos.');
  }
  
  // H3: 校验密钥存在
  const effectiveSecret = requireSecret(secret);
  
  if (!signature || !verifySignature(payload, signature, effectiveSecret)) {
    fail(401, 'Error de verificación de firma.');
  }
  
  const hash = idem.bodyHash('payment_callback', { event_id: eventId, payment_no: paymentNo, amount_minor: amountMinor, status });
  
  return db.transaction(() => {
    const payment = db.prepare('SELECT * FROM payment_log WHERE payment_no=?').get(paymentNo);
    if (!payment) fail(404, 'El pago no existe.');
    
    // H2: 金额匹配校验——回调金额必须与支付单金额一致
    if (amountMinor !== payment.amount_cents) {
      fail(400, `Monto del callback no coincide: esperado ${payment.amount_cents}, recibido ${amountMinor}`);
    }
    
    // M7: 币种校验——回调币种必须与支付单币种一致
    const paymentCurrency = String(payment.currency || 'MXN').trim().toUpperCase(); // U25
    if (currency && currency !== paymentCurrency) {
      fail(400, `Moneda del callback no coincide: esperado ${paymentCurrency}, recibido ${currency}`);
    }
    
    const old = idem.findExisting(db, payment.member_id, 'payment_callback', eventId);
    if (old) {
      if (old.body_hash !== hash) fail(409, 'El evento de callback ya existe con contenido distinto.');
      return JSON.parse(old.result_json);
    }
    
    // 更新支付状态
    if (status === 'succeeded') {
      db.prepare(`UPDATE payment_log SET payment_status='succeeded', signed_at=datetime('now'), verified_at=datetime('now'), third_party_no=?, third_party_response=? WHERE payment_no=?`)
        .run(eventId, JSON.stringify(payload), paymentNo);
    } else if (status === 'failed') {
      db.prepare(`UPDATE payment_log SET payment_status='failed', third_party_no=?, third_party_response=? WHERE payment_no=?`)
        .run(eventId, JSON.stringify(payload), paymentNo);
    }
    
    // 同事务写通知 outbox
    const notifResult = createNotificationEvent(db, 'payment_status_changed', payment.member_id, {
      payment_no: paymentNo,
      status,
      amount_minor: amountMinor,
      currency: paymentCurrency,
    });
    
    const result = { payment_no: paymentNo, status, notification_event_key: notifResult.event_key };
    idem.saveResult(db, payment.member_id, 'payment_callback', eventId, hash, result);
    return result;
  }).immediate();
}

// ==================== 导出 ====================
module.exports = {
  ensureSchema,
  signPayload,
  verifySignature,
  sendToFixture,
  createAttributionEvent,
  getPendingAttribution,
  markAttributionAcked,
  markAttributionRetry,
  processAttributionOutbox,
  createNotificationEvent,
  getPendingNotifications,
  markNotificationSent,
  markNotificationRetry,
  processNotificationOutbox,
  handlePaymentCallback,
  assertAllowedClient,
  DEFAULT_CALLBACK_SECRET,
  DEFAULT_FIXTURE_PORT,
};
