-- R3-P2-04: 支付验签/退款/事件幂等表
-- 支持支付全链路证据

-- 支付日志表
CREATE TABLE IF NOT EXISTS payment_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_no TEXT UNIQUE NOT NULL,
  member_id INTEGER NOT NULL,
  order_no TEXT,
  amount REAL NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  third_party_no TEXT,
  third_party_response TEXT,
  signed_at TEXT,
  verified_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_payment_member ON payment_log(member_id);
CREATE INDEX IF NOT EXISTS idx_payment_order ON payment_log(order_no);
CREATE INDEX IF NOT EXISTS idx_payment_status ON payment_log(payment_status);

-- 支付退款表
CREATE TABLE IF NOT EXISTS payment_refund (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  refund_no TEXT UNIQUE NOT NULL,
  payment_no TEXT NOT NULL,
  member_id INTEGER NOT NULL,
  order_no TEXT,
  refund_amount REAL NOT NULL,
  refund_amount_cents INTEGER NOT NULL,
  refund_reason TEXT,
  refund_status TEXT NOT NULL DEFAULT 'pending',
  third_party_no TEXT,
  third_party_response TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_refund_payment ON payment_refund(payment_no);
CREATE INDEX IF NOT EXISTS idx_refund_member ON payment_refund(member_id);
CREATE INDEX IF NOT EXISTS idx_refund_status ON payment_refund(refund_status);

-- 支付事件表（用于事件幂等）
CREATE TABLE IF NOT EXISTS payment_event (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  payment_no TEXT,
  member_id INTEGER,
  payload TEXT,
  processed INTEGER DEFAULT 0,
  processed_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_event_type ON payment_event(event_type);
CREATE INDEX IF NOT EXISTS idx_event_payment ON payment_event(payment_no);
CREATE INDEX IF NOT EXISTS idx_event_processed ON payment_event(processed);

-- 支付幂等键表（已有 idempotency_log，这里扩展支付专用）
CREATE TABLE IF NOT EXISTS payment_idempotency (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_key TEXT UNIQUE NOT NULL,
  member_id INTEGER NOT NULL,
  payment_no TEXT,
  request_hash TEXT NOT NULL,
  response_data TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_payment_idem_member ON payment_idempotency(member_id);
CREATE INDEX IF NOT EXISTS idx_payment_idem_key ON payment_idempotency(request_key);
