// 数字品发码状态机（任务卡 J20 / M6 / 红线 A7 防重发）
// available → issued → claimed；issue 用原子条件 UPDATE（码池耗尽 503；并发安全）
const ALLOWED = { available: ['issued'], issued: ['claimed'], claimed: [] };

function transition(db, codeId, action, extra = {}) {
  const code = db.prepare('SELECT * FROM digital_code WHERE id = ?').get(codeId);
  if (!code) { const e = new Error('码不存在'); e.businessCode = 404; throw e; }
  if (!ALLOWED[code.status].includes(action)) {
    const e = new Error(`ERR_BAD_CODE_TRANSITION: ${code.status} → ${action} 不允许`);
    e.code = 'ERR_BAD_CODE_TRANSITION';
    e.businessCode = 422;
    throw e;
  }
  db.prepare(`UPDATE digital_code SET status = ?, issued_to = COALESCE(?, issued_to), issued_at = datetime('now') WHERE id = ?`)
    .run(action, extra.issued_to || null, codeId);
  return db.prepare('SELECT * FROM digital_code WHERE id = ?').get(codeId);
}

/**
 * 从码池原子领码（红线 A7：唯一约束 + 状态机防重发）
 * @returns 码行；池空抛 503
 */
function issue(db, goodsId, memberId, prizeId) {
  const claimed = db.prepare(`UPDATE digital_code SET status = 'issued', issued_to = ?, issued_at = datetime('now')
    WHERE id = (SELECT id FROM digital_code WHERE goods_id = ? AND status = 'available' LIMIT 1) AND status = 'available'`)
    .run(prizeId, goodsId);
  if (!claimed.changes) {
    const e = new Error('ERR_CODE_POOL_EMPTY: 发码池耗尽，请联系客服补码');
    e.code = 'ERR_CODE_POOL_EMPTY';
    e.businessCode = 503;
    throw e;
  }
  return db.prepare('SELECT * FROM digital_code WHERE goods_id = ? AND issued_to = ? ORDER BY id DESC LIMIT 1').get(goodsId, prizeId);
}

module.exports = { transition, issue, ALLOWED };
