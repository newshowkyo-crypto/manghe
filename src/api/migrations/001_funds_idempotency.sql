-- R23-P0-01: 资金操作幂等表
-- 唯一约束：(principal, action, request_id, business_hash)
-- 同号同参重放返回原结果，变参 409

CREATE TABLE IF NOT EXISTS funds_idempotency (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  principal TEXT NOT NULL,           -- 主体标识（如 member_id）
  action TEXT NOT NULL,              -- 动作（arbitrate/batch_compensate）
  business_hash TEXT NOT NULL,       -- 规范化完整业务摘要（SHA-256）
  result_json TEXT NOT NULL,         -- 原结果 JSON
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(principal, action, request_id, business_hash)
);

CREATE INDEX IF NOT EXISTS idx_funds_idem_req ON funds_idempotency(request_id);
CREATE INDEX IF NOT EXISTS idx_funds_idem_principal ON funds_idempotency(principal, action);
