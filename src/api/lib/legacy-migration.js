// Legacy data migration dry-run.
// Historical rows without a versioned amount contract are marked
// legacy_unverified rather than reinterpreted with current wallet currency.
// Never deletes or rewrites ambiguous rows; dry-run is read-only.
const { getDB } = require('./db');

function classifyGoodsOrder(db, row) {
  const payment = db.prepare('SELECT * FROM goods_order_payment WHERE order_id=?').get(row.id);
  if (payment) return { status: 'verified', reason: 'goods_order_payment_v2' };
  return { status: 'legacy_unverified', reason: 'missing_amount_contract' };
}

function classifyBlindBoxOrder(db, row) {
  const contract = db.prepare('SELECT * FROM blind_box_order_contract WHERE order_no=?').get(row.order_no);
  if (contract) return { status: 'verified', reason: 'blind_box_order_contract' };
  return { status: 'legacy_unverified', reason: 'missing_amount_contract' };
}

function classifyWithdrawal(db, row) {
  const contract = db.prepare('SELECT * FROM withdrawal_contract WHERE withdrawal_id=?').get(row.id);
  if (contract) return { status: 'verified', reason: 'withdrawal_contract' };
  return { status: 'legacy_unverified', reason: 'missing_amount_contract' };
}

function dryRun(db) {
  const goods = db.prepare('SELECT id,order_no,member_id,status,currency FROM goods_order ORDER BY id').all();
  const boxes = db.prepare('SELECT id,order_no,member_id,status FROM blind_box_order ORDER BY id').all();
  const withdrawals = db.prepare('SELECT id,member_id,status,money_type FROM withdrawal ORDER BY id').all();
  const result = {
    scanned: goods.length + boxes.length + withdrawals.length,
    goods: { total: goods.length, verified: 0, legacy_unverified: 0, rows: [] },
    blind_box: { total: boxes.length, verified: 0, legacy_unverified: 0, rows: [] },
    withdrawal: { total: withdrawals.length, verified: 0, legacy_unverified: 0, rows: [] },
    marked: 0
  };
  for (const row of goods) {
    const c = classifyGoodsOrder(db, row);
    result.goods[c.status === 'verified' ? 'verified' : 'legacy_unverified']++;
    result.goods.rows.push({ id: row.id, order_no: row.order_no, ...c });
    if (c.status === 'legacy_unverified') result.marked++;
  }
  for (const row of boxes) {
    const c = classifyBlindBoxOrder(db, row);
    result.blind_box[c.status === 'verified' ? 'verified' : 'legacy_unverified']++;
    result.blind_box.rows.push({ id: row.id, order_no: row.order_no, ...c });
    if (c.status === 'legacy_unverified') result.marked++;
  }
  for (const row of withdrawals) {
    const c = classifyWithdrawal(db, row);
    result.withdrawal[c.status === 'verified' ? 'verified' : 'legacy_unverified']++;
    result.withdrawal.rows.push({ id: row.id, ...c });
    if (c.status === 'legacy_unverified') result.marked++;
  }
  return result;
}

// Apply: write the classification into a dedicated audit table. Never mutates the
// historical row itself; the original data stays frozen for rollback.
function apply(db, dry) {
  db.exec(`CREATE TABLE IF NOT EXISTS legacy_migration_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    order_no TEXT,
    classification TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(entity_type, entity_id)
  )`);
  const insert = db.prepare(`INSERT OR IGNORE INTO legacy_migration_audit(entity_type,entity_id,order_no,classification,reason)
    VALUES(?,?,?,?,?)`);
  const tx = db.transaction(() => {
    for (const row of dry.goods.rows) insert.run('goods_order', row.id, row.order_no, row.status, row.reason);
    for (const row of dry.blind_box.rows) insert.run('blind_box_order', row.id, row.order_no, row.status, row.reason);
    for (const row of dry.withdrawal.rows) insert.run('withdrawal', row.id, null, row.status, row.reason);
  });
  tx();
  return db.prepare('SELECT COUNT(*) n FROM legacy_migration_audit').get().n;
}

function rollback(db) {
  db.exec('DELETE FROM legacy_migration_audit');
  return db.prepare('SELECT COUNT(*) n FROM legacy_migration_audit').get().n;
}

module.exports = { dryRun, apply, rollback, classifyGoodsOrder, classifyBlindBoxOrder, classifyWithdrawal };
