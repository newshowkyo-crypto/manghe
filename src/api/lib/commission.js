// Commission ledger: independent accrual/settlement records.
// The wallet balance is never debited or credited by commission logic; only the
// settlement step moves already-frozen commission into the withdrawable balance.
const { getDB } = require('./db');
const idem = require('./idempotency');

const ACTION = 'commission_settle';
function reject(code, message) { throw Object.assign(new Error(message), { businessCode: code }); }

function ensureSchema(db) {
  idem.ensureTable(db);
  db.exec(`CREATE TABLE IF NOT EXISTS commission_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    currency TEXT NOT NULL,
    amount_minor INTEGER NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    settled_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(member_id, source_type, source_id)
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_commission_member ON commission_ledger(member_id, status)`);
}

function accrue(db, memberId, sourceType, sourceId, currency, amountMinor) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) reject(400, '佣金金额不合法');
  if (!Number.isSafeInteger(memberId) || memberId <= 0) reject(400, '会员不合法');
  const exists = db.prepare('SELECT id FROM commission_ledger WHERE member_id=? AND source_type=? AND source_id=?').get(memberId, sourceType, sourceId);
  if (exists) return { id: exists.id, duplicate: true };
  const id = Number(db.prepare(`INSERT INTO commission_ledger(member_id,source_type,source_id,currency,amount_minor,status)
    VALUES(?,?,?,?,?,0)`).run(memberId, sourceType, sourceId, currency, amountMinor).lastInsertRowid);
  return { id, duplicate: false };
}

function list(db, memberId, page, limit) {
  const safePage = Number(page || 1), safeLimit = Number(limit || 20);
  if (!Number.isSafeInteger(safePage) || safePage < 1 || !Number.isSafeInteger(safeLimit) || safeLimit < 1 || safeLimit > 100) reject(400, '分页不合法');
  const rows = db.prepare('SELECT * FROM commission_ledger WHERE member_id=? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(memberId, safeLimit, (safePage - 1) * safeLimit);
  const totals = db.prepare(`SELECT
    COALESCE(SUM(CASE WHEN status=0 THEN amount_minor END),0) pending_minor,
    COALESCE(SUM(CASE WHEN status=1 THEN amount_minor END),0) settled_minor,
    COUNT(*) total FROM commission_ledger WHERE member_id=?`).get(memberId);
  return { list: rows, totals };
}

// Settle pending commission into the withdrawable balance. The amount is credited
// once; settlement is idempotent per request and per source record.
function settle(db, memberId, amountMinor, requestId) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) reject(400, '结算金额不合法');
  const request = requestId && String(requestId).trim();
  if (!request) reject(400, '请提供有效request_id');
  const hash = idem.bodyHash(ACTION, { member_id: memberId, amount_minor: amountMinor });
  return db.transaction(() => {
    const old = idem.findExisting(db, memberId, ACTION, request);
    if (old) {
      if (old.body_hash !== hash) reject(409, 'request_id已存在但请求内容不同');
      return JSON.parse(old.result_json);
    }
    const pending = db.prepare('SELECT COALESCE(SUM(amount_minor),0) n FROM commission_ledger WHERE member_id=? AND status=0').get(memberId).n;
    if (amountMinor > pending) reject(400, '结算金额超过待结算佣金');
    const member = db.prepare('SELECT id,balance FROM member WHERE id=? AND status=1').get(memberId);
    if (!member) reject(404, '用户不存在或已禁用');
    db.prepare('UPDATE member SET balance=balance+? WHERE id=?').run(amountMinor, memberId);
    db.prepare(`INSERT INTO money_log(member_id,type,amount,before_bal,after_bal,remark,ref_no)
      VALUES(?,'commission',?,?,?,'佣金结算',?)`).run(memberId, amountMinor, member.balance, member.balance + amountMinor, request);
    let remaining = amountMinor;
    for (const row of db.prepare('SELECT id,amount_minor FROM commission_ledger WHERE member_id=? AND status=0 ORDER BY id').all(memberId)) {
      if (remaining <= 0) break;
      if (row.amount_minor > remaining) reject(400, '结算金额必须为待结算佣金的整额组合');
      db.prepare(`UPDATE commission_ledger SET status=1, settled_at=datetime('now') WHERE id=?`).run(row.id);
      remaining -= row.amount_minor;
    }
    const result = { settled_minor: amountMinor, request_id: request, remaining_pending_minor: pending - amountMinor };
    idem.saveResult(db, memberId, ACTION, request, hash, result);
    return result;
  }).immediate();
}

function handler(getDb) {
  return {
    accrue: (req, res) => {
      try {
        const db = getDb();
        const { source_type, source_id, currency, amount_minor } = req.body || {};
        const out = accrue(db, req.user.id, String(source_type || ''), String(source_id || ''), String(currency || 'CNY'), Number(amount_minor));
        res.json({ code: 200, msg: 'success', data: out });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    list: (req, res) => {
      try {
        const db = getDb();
        res.json({ code: 200, msg: 'success', data: list(db, req.user.id, req.query.page, req.query.limit) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    },
    settle: (req, res) => {
      try {
        const db = getDb();
        const { amount_minor, request_id } = req.body || {};
        res.json({ code: 200, msg: 'success', data: settle(db, req.user.id, Number(amount_minor), request_id) });
      } catch (e) {
        res.json({ code: e.businessCode || 500, msg: e.message, data: null });
      }
    }
  };
}

module.exports = { ensureSchema, accrue, list, settle, handler };
