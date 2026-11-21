/**
 * 幂等性辅助模块
 *
 * P1-02: request_id 必须绑定 member_id + action + body_hash
 * - 同用户、同操作、同 body 重放返回原结果
 * - 不同用户使用相同 request_id 不得看到或复用他人订单
 * - 同一用户相同 request_id 但 body 不同必须返回冲突
 * - draw 重试不得重复扣款、重复发奖或重复写中奖记录
 */

const crypto = require('crypto');

/**
 * 计算请求体哈希（用于检测同 request_id 不同 body）
 */
function bodyHash(action, body) {
  const normalized = JSON.stringify(body, (key, value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.keys(value).sort().reduce((acc, k) => { acc[k] = value[k]; return acc; }, {});
    }
    return value;
  });
  return crypto.createHash('sha256').update(`${action}:${normalized}`).digest('hex');
}

/**
 * 确保幂等记录表存在
 */
function ensureTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS idempotency_log (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id   INTEGER NOT NULL,
      action      TEXT NOT NULL,
      request_id  TEXT NOT NULL,
      body_hash   TEXT NOT NULL,
      result_json TEXT,
      created_at  TEXT DEFAULT (datetime('now')),
      UNIQUE(member_id, action, request_id)
    );
    CREATE INDEX IF NOT EXISTS idx_idem_member ON idempotency_log(member_id, action);
    CREATE INDEX IF NOT EXISTS idx_idem_request ON idempotency_log(request_id);
  `);
}

/**
 * 查询幂等记录
 * @returns {object|null} 已有记录或 null
 */
function findExisting(db, memberId, action, requestId) {
  return db.prepare(`
    SELECT * FROM idempotency_log
    WHERE member_id = ? AND action = ? AND request_id = ?
  `).get(memberId, action, requestId) || null;
}

/**
 * 写入幂等记录
 */
function saveResult(db, memberId, action, requestId, hash, result) {
  db.prepare(`
    INSERT INTO idempotency_log (member_id, action, request_id, body_hash, result_json)
    VALUES (?, ?, ?, ?, ?)
  `).run(memberId, action, requestId, hash, JSON.stringify(result));
}

module.exports = { bodyHash, ensureTable, findExisting, saveResult };
