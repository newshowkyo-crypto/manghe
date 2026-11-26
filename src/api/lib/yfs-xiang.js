// 一番赏（yfs）箱号状态模块。
// 原版契约（docs/evidence/r13-20261109-131855/gameplay-public-call-contracts.json）：
//   pages-home-yfs-index 调用 lock_box/unlock_box/get_yfs_box_detail/join_queue/cancel_queue/get_queue_status，
//   均携带 xiang_number/current_xiang；pages-home-yfs-changeBox 无任何 API 调用（纯前端箱号选择返回）。
// 因此箱号是运行时状态，不是商品属性：每个 blind_box 有若干箱号，箱号可被锁定/解锁/排队。
const crypto = require('node:crypto');

function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }

function ensureSchema(db) {
  const boxColumns = new Set(db.prepare('PRAGMA table_info(blind_box)').all().map((c) => c.name));
  if (!boxColumns.has('xiang_count')) db.exec('ALTER TABLE blind_box ADD COLUMN xiang_count INTEGER DEFAULT 10');
  db.exec(`CREATE TABLE IF NOT EXISTS blind_box_xiang(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    blind_box_id INTEGER NOT NULL,
    xiang_number INTEGER NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    locked_by INTEGER,
    locked_at TEXT,
    queue_member_id INTEGER,
    queue_at TEXT,
    created_at TEXT NOT NULL DEFAULT(datetime('now')),
    UNIQUE(blind_box_id, xiang_number)
  );
  CREATE INDEX IF NOT EXISTS idx_xiang_box ON blind_box_xiang(blind_box_id, status);
  CREATE TABLE IF NOT EXISTS blind_box_xiang_event(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    blind_box_id INTEGER NOT NULL,
    xiang_number INTEGER NOT NULL,
    member_id INTEGER,
    event_type TEXT NOT NULL,
    from_status INTEGER,
    to_status INTEGER,
    created_at TEXT NOT NULL DEFAULT(datetime('now'))
  );`);
}

// 箱号数量来自 box 的 xiang_count（缺省 10）。箱号从 1 开始编号。
function ensureXiang(db, boxId, count) {
  const box = db.prepare('SELECT id FROM blind_box WHERE id=?').get(boxId);
  if (!box) fail(404, 'La caja misteriosa no existe.');
  const columns = new Set(db.prepare('PRAGMA table_info(blind_box)').all().map((c) => c.name));
  const wanted = columns.has('xiang_count') ? Number(db.prepare('SELECT xiang_count FROM blind_box WHERE id=?').get(boxId).xiang_count) : 10;
  const total = Number.isSafeInteger(wanted) && wanted > 0 && wanted <= 1000 ? wanted : 10;
  const existing = db.prepare('SELECT COUNT(*) n FROM blind_box_xiang WHERE blind_box_id=?').get(boxId).n;
  if (existing < total) {
    const insert = db.prepare('INSERT OR IGNORE INTO blind_box_xiang(blind_box_id,xiang_number) VALUES(?,?)');
    for (let i = existing + 1; i <= total; i += 1) insert.run(boxId, i);
  }
  return total;
}

function listXiang(db, boxId) {
  ensureXiang(db, boxId);
  return db.prepare(`SELECT xiang_number,status,locked_by,locked_at,queue_member_id,queue_at
    FROM blind_box_xiang WHERE blind_box_id=? ORDER BY xiang_number`).all(boxId);
}

function getDetail(db, boxId, currentXiang, xiangNumber) {
  const box = db.prepare('SELECT * FROM blind_box WHERE id=?').get(boxId);
  if (!box) fail(404, 'La caja misteriosa no existe.');
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id=? AND status=1').all(boxId);
  const xiangList = listXiang(db, boxId);
  const current = Number(currentXiang);
  const xiang = xiangList.find((x) => x.xiang_number === current) || null;
  return {
    ...box,
    goods,
    xiang_list: xiangList,
    xiang_numbers: xiangList.map((x) => x.xiang_number),
    current_xiang: currentXiang,
    xiang_number: xiangNumber,
    xiang_status: xiang ? xiang.status : null,
  };
}

function lock(db, memberId, boxId, xiangNumber) {
  return db.transaction(() => {
    ensureXiang(db, boxId);
    const row = db.prepare('SELECT * FROM blind_box_xiang WHERE blind_box_id=? AND xiang_number=?').get(boxId, xiangNumber);
    if (!row) fail(404, 'El número de caja no existe.');
    if (row.status === 1 && row.locked_by !== memberId) fail(409, 'La caja ya está reservada por otro usuario.');
    if (row.status === 1 && row.locked_by === memberId) return { xiang_number: xiangNumber, status: 1, locked: true, repeated: true };
    const changed = db.prepare("UPDATE blind_box_xiang SET status=1,locked_by=?,locked_at=datetime('now') WHERE blind_box_id=? AND xiang_number=? AND status=0").run(memberId, boxId, xiangNumber);
    if (changed.changes !== 1) fail(409, 'El estado de la caja cambió.');
    db.prepare('INSERT INTO blind_box_xiang_event(blind_box_id,xiang_number,member_id,event_type,from_status,to_status) VALUES(?,?,?,?,?,?)')
      .run(boxId, xiangNumber, memberId, 'lock', 0, 1);
    return { xiang_number: xiangNumber, status: 1, locked: true };
  }).immediate();
}

function unlock(db, memberId, boxId, xiangNumber) {
  return db.transaction(() => {
    const row = db.prepare('SELECT * FROM blind_box_xiang WHERE blind_box_id=? AND xiang_number=?').get(boxId, xiangNumber);
    if (!row) fail(404, 'El número de caja no existe.');
    if (row.status !== 1) return { xiang_number: xiangNumber, status: row.status, unlocked: false, repeated: true };
    if (row.locked_by !== memberId) fail(403, 'Solo puedes liberar la caja que tú reservaste.');
    const changed = db.prepare("UPDATE blind_box_xiang SET status=0,locked_by=NULL,locked_at=NULL WHERE blind_box_id=? AND xiang_number=? AND status=1 AND locked_by=?").run(boxId, xiangNumber, memberId);
    if (changed.changes !== 1) fail(409, 'El estado de la caja cambió.');
    db.prepare('INSERT INTO blind_box_xiang_event(blind_box_id,xiang_number,member_id,event_type,from_status,to_status) VALUES(?,?,?,?,?,?)')
      .run(boxId, xiangNumber, memberId, 'unlock', 1, 0);
    return { xiang_number: xiangNumber, status: 0, unlocked: true };
  }).immediate();
}

function joinQueue(db, memberId, boxId, xiangNumber) {
  return db.transaction(() => {
    const row = db.prepare('SELECT * FROM blind_box_xiang WHERE blind_box_id=? AND xiang_number=?').get(boxId, xiangNumber);
    if (!row) fail(404, 'El número de caja no existe.');
    if (row.queue_member_id === memberId) return { xiang_number: xiangNumber, queued: true, repeated: true };
    if (row.queue_member_id) fail(409, 'La caja ya tiene un usuario en la fila.');
    const changed = db.prepare("UPDATE blind_box_xiang SET queue_member_id=?,queue_at=datetime('now') WHERE blind_box_id=? AND xiang_number=? AND queue_member_id IS NULL").run(memberId, boxId, xiangNumber);
    if (changed.changes !== 1) fail(409, 'El estado de la fila de la caja cambió.');
    db.prepare('INSERT INTO blind_box_xiang_event(blind_box_id,xiang_number,member_id,event_type,from_status,to_status) VALUES(?,?,?,?,?,?)')
      .run(boxId, xiangNumber, memberId, 'join_queue', row.status, row.status);
    return { xiang_number: xiangNumber, queued: true };
  }).immediate();
}

function cancelQueue(db, memberId, boxId, xiangNumber) {
  return db.transaction(() => {
    const row = db.prepare('SELECT * FROM blind_box_xiang WHERE blind_box_id=? AND xiang_number=?').get(boxId, xiangNumber);
    if (!row) fail(404, 'El número de caja no existe.');
    if (row.queue_member_id !== memberId) return { xiang_number: xiangNumber, cancelled: false, repeated: true };
    const changed = db.prepare('UPDATE blind_box_xiang SET queue_member_id=NULL,queue_at=NULL WHERE blind_box_id=? AND xiang_number=? AND queue_member_id=?').run(boxId, xiangNumber, memberId);
    if (changed.changes !== 1) fail(409, 'El estado de la fila de la caja cambió.');
    db.prepare('INSERT INTO blind_box_xiang_event(blind_box_id,xiang_number,member_id,event_type,from_status,to_status) VALUES(?,?,?,?,?,?)')
      .run(boxId, xiangNumber, memberId, 'cancel_queue', row.status, row.status);
    return { xiang_number: xiangNumber, cancelled: true };
  }).immediate();
}

function queueStatus(db, boxId, xiangNumber) {
  const row = db.prepare('SELECT * FROM blind_box_xiang WHERE blind_box_id=? AND xiang_number=?').get(boxId, xiangNumber);
  if (!row) fail(404, 'El número de caja no existe.');
  return {
    xiang_number: xiangNumber,
    status: row.status,
    locked_by: row.locked_by,
    queue_member_id: row.queue_member_id,
    queue_at: row.queue_at,
  };
}

module.exports = { ensureSchema, ensureXiang, listXiang, getDetail, lock, unlock, joinQueue, cancelQueue, queueStatus };
