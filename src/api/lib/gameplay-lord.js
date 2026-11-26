/**
 * 领主赏（lord）专用玩法本地实现。
 *
 * 原依据：blind_box.lord_reward / last_goods_id / total_box_count；
 * lord_record 表 (box_id, member_id, prize_id, created_at)；
 * H5 pages-home-lord-index 的调用契约（get_challengers_count / lord_record/list）。
 *
 * 服务端规则：每个领主盲盒有 total_box_count 个箱号，会员购买后成为箱号持有者；
 * 当箱号被全部持有后，按 lord_reward 规则从持有者中选出领主（最后持有者或
 * 按 reward 规则），领主获得 lord_reward 奖励。所有状态变更在 IMMEDIATE
 * 事务内完成并写审计。
 */
function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }

function ensureSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS lord_box_status (
      box_id INTEGER PRIMARY KEY,
      total_count INTEGER NOT NULL DEFAULT 0,
      held_count INTEGER NOT NULL DEFAULT 0,
      current_lord_member_id INTEGER,
      current_lord_prize_id INTEGER,
      pool_value REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      last_assigned_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS lord_holding (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL,
      xiang_number INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      prize_id INTEGER,
      acquired_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(box_id, xiang_number)
    );
    CREATE TABLE IF NOT EXISTS lord_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL,
      member_id INTEGER,
      event_type TEXT NOT NULL,
      xiang_number INTEGER,
      prize_id INTEGER,
      from_lord_member_id INTEGER,
      to_lord_member_id INTEGER,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_lord_holding_box ON lord_holding(box_id);
    CREATE INDEX IF NOT EXISTS idx_lord_holding_member ON lord_holding(member_id);
    CREATE INDEX IF NOT EXISTS idx_lord_event_box ON lord_event(box_id);
  `);
}

function getBoxStatus(db, boxId) {
  return db.prepare('SELECT * FROM lord_box_status WHERE box_id=?').get(boxId);
}

function ensureBoxStatus(db, boxId) {
  const box = db.prepare('SELECT * FROM blind_box WHERE id=?').get(boxId);
  if (!box) fail(404, 'La caja misteriosa no existe.');
  let status = getBoxStatus(db, boxId);
  if (!status) {
    const totalCount = Number(box.total_box_count ?? 0);
    const id = Number(db.prepare('INSERT INTO lord_box_status(box_id,total_count,held_count) VALUES(?,?,0)').run(boxId, totalCount).lastInsertRowid);
    status = getBoxStatus(db, boxId);
  }
  return { box, status };
}

/**
 * 获取领主信息（lord detail）。
 * 返回当前领主、奖池、持有情况。
 */
function getLordDetail(db, boxId) {
  const { box, status } = ensureBoxStatus(db, boxId);
  const holdings = db.prepare(`
    SELECT lh.*, m.nickname, m.avatar
    FROM lord_holding lh
    LEFT JOIN member m ON m.id = lh.member_id
    WHERE lh.box_id=?
    ORDER BY lh.xiang_number ASC
  `).all(boxId);
  const currentLord = status.current_lord_member_id
    ? db.prepare('SELECT id, nickname, avatar FROM member WHERE id=?').get(status.current_lord_member_id)
    : null;
  return {
    box: {
      id: box.id,
      name: box.name,
      cover_image: box.cover_image,
      price: box.price,
      lord_reward: box.lord_reward,
      last_goods_id: box.last_goods_id,
      total_box_count: box.total_box_count,
    },
    status: {
      total_count: status.total_count,
      held_count: status.held_count,
      pool_value: status.pool_value,
      status: status.status,
      current_lord: currentLord ? {
        member_id: currentLord.id,
        nickname: currentLord.nickname,
        avatar: currentLord.avatar,
      } : null,
    },
    holdings,
  };
}

/**
 * 获取挑战者数量（get_challengers_count 端点）。
 * 返回指定盲盒的持有者数量。
 */
function getChallengersCount(db, boxId) {
  const { status } = ensureBoxStatus(db, boxId);
  const uniqueHolders = db.prepare('SELECT COUNT(DISTINCT member_id) as cnt FROM lord_holding WHERE box_id=?').get(boxId);
  return {
    box_id: Number(boxId),
    challengers_count: uniqueHolders?.cnt ?? 0,
    held_count: status.held_count,
    total_count: status.total_count,
  };
}

/**
 * 领取箱号（lord acquire）。
 * 会员购买领主盲盒后领取箱号；箱号全部领完后选出领主。
 * IMMEDIATE 事务：箱号唯一约束防并发重复领取。
 */
function acquireXiang(db, memberId, boxId, xiangNumber) {
  return db.transaction(() => {
    const { box, status } = ensureBoxStatus(db, boxId);
    const xiang = Number(xiangNumber);
    if (!Number.isInteger(xiang) || xiang < 1) fail(400, 'Número de caja no válido.');
    if (status.total_count > 0 && xiang > status.total_count) fail(400, 'Número de caja fuera de rango.');

    // 检查箱号是否已被持有
    const existing = db.prepare('SELECT * FROM lord_holding WHERE box_id=? AND xiang_number=?').get(boxId, xiang);
    if (existing) {
      if (existing.member_id === memberId) return { box_id: Number(boxId), xiang_number: xiang, already_held: true };
      fail(409, 'La caja ya pertenece a otro usuario.');
    }

    // 领取箱号
    db.prepare('INSERT INTO lord_holding(box_id,xiang_number,member_id) VALUES(?,?,?)').run(boxId, xiang, memberId);
    const newHeld = status.held_count + 1;

    // 奖池累计（按盲盒价格的百分比或固定值）
    const poolValue = Number(status.pool_value) + Number(box.price) * 0.1;

    // 检查是否全部领完
    let newLordMemberId = status.current_lord_member_id;
    let newStatus = status.status;
    if (status.total_count > 0 && newHeld >= status.total_count) {
      // 全部领完，选出领主（最后持有者）
      const lastHolder = db.prepare('SELECT member_id FROM lord_holding WHERE box_id=? ORDER BY acquired_at DESC LIMIT 1').get(boxId);
      newLordMemberId = lastHolder.member_id;
      newStatus = 'completed';
      db.prepare(`
        INSERT INTO lord_event(box_id,member_id,event_type,xiang_number,from_lord_member_id,to_lord_member_id,detail)
        VALUES(?,?,?,?,?,?,?)
      `).run(boxId, memberId, 'lord_assigned', xiang, status.current_lord_member_id, newLordMemberId, JSON.stringify({ pool_value: poolValue, total_held: newHeld }));
    }

    db.prepare(`
      UPDATE lord_box_status SET
        held_count=?, pool_value=?, current_lord_member_id=?, status=?, last_assigned_at=datetime('now'), updated_at=datetime('now')
      WHERE box_id=?
    `).run(newHeld, poolValue, newLordMemberId, newStatus, boxId);

    db.prepare(`
      INSERT INTO lord_event(box_id,member_id,event_type,xiang_number,prize_id,detail)
      VALUES(?,?,?,?,?,?)
    `).run(boxId, memberId, 'acquire', xiang, null, JSON.stringify({ held_count: newHeld, total_count: status.total_count }));

    return {
      box_id: Number(boxId),
      xiang_number: xiang,
      already_held: false,
      held_count: newHeld,
      total_count: status.total_count,
      pool_value: poolValue,
      is_lord_assigned: newStatus === 'completed',
    };
  }).immediate();
}

/**
 * 领主记录列表（lord_record/list 端点）。
 */
function getRecordList(db, page = 1, limit = 20) {
  const offset = (Math.max(1, Number(page)) - 1) * Math.max(1, Number(limit));
  const rows = db.prepare(`
    SELECT lr.*, m.nickname, m.avatar, b.name as box_name
    FROM lord_record lr
    LEFT JOIN member m ON m.id = lr.member_id
    LEFT JOIN blind_box b ON b.id = lr.box_id
    ORDER BY lr.id DESC LIMIT ? OFFSET ?
  `).all(Math.max(1, Number(limit)), offset);
  const total = db.prepare('SELECT COUNT(*) as cnt FROM lord_record').get().cnt;
  return { list: rows, total, page: Number(page), limit: Number(limit) };
}

module.exports = {
  ensureSchema,
  getLordDetail,
  getChallengersCount,
  acquireXiang,
  getRecordList,
  getBoxStatus,
};
