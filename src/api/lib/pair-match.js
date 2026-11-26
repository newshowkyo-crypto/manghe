// 对对碰（ddp）愿望/碰撞/累积保底模块。
// 原版契约（gameplay-public-call-contracts.json）：
//   pages-home-ddp-index 调用 choose_wish_goods / pair_box_collision / open_wish_card /
//   get_pair_match_accumulate_info / get_pair_match_box_goods / box_match_guarantee_goods。
// 表：ddp_probability(box_id,win_rate) / ddp_record(member_id,box_id,is_win,prize_id) /
//     ddp_guarantee_goods(goods_name,goods_image,sort)。
// 累积保底语义：碰撞按 win_rate 概率命中；未命中累积，达到保底阈值后 open_wish_card 必中愿望。
function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }
const random = require('./random');

const DEFAULT_WIN_RATE = 0.3;
const DEFAULT_GUARANTEE_THRESHOLD = 10;

function ensureSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS ddp_member_state(
    member_id INTEGER NOT NULL,
    box_id INTEGER NOT NULL,
    wish_goods_id INTEGER,
    accumulate_count INTEGER NOT NULL DEFAULT 0,
    guarantee_threshold INTEGER NOT NULL DEFAULT ${DEFAULT_GUARANTEE_THRESHOLD},
    updated_at TEXT NOT NULL DEFAULT(datetime('now')),
    PRIMARY KEY(member_id, box_id)
  );
  CREATE TABLE IF NOT EXISTS ddp_event(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    box_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    goods_id INTEGER,
    is_win INTEGER,
    accumulate_count INTEGER,
    created_at TEXT NOT NULL DEFAULT(datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_ddp_state ON ddp_member_state(member_id, box_id);`);
}

function boxRow(db, boxId) {
  const box = db.prepare('SELECT * FROM blind_box WHERE id=?').get(boxId);
  if (!box) fail(404, 'La caja misteriosa no existe.');
  return box;
}

function probability(db, boxId) {
  const row = db.prepare('SELECT win_rate FROM ddp_probability WHERE box_id=?').get(boxId);
  const rate = row ? Number(row.win_rate) : DEFAULT_WIN_RATE;
  return Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : DEFAULT_WIN_RATE;
}

function state(db, memberId, boxId) {
  boxRow(db, boxId);
  let row = db.prepare('SELECT * FROM ddp_member_state WHERE member_id=? AND box_id=?').get(memberId, boxId);
  if (!row) {
    db.prepare('INSERT INTO ddp_member_state(member_id,box_id,guarantee_threshold) VALUES(?,?,?)').run(memberId, boxId, DEFAULT_GUARANTEE_THRESHOLD);
    row = db.prepare('SELECT * FROM ddp_member_state WHERE member_id=? AND box_id=?').get(memberId, boxId);
  }
  return row;
}

function accumulateInfo(db, memberId, boxId) {
  const s = state(db, memberId, boxId);
  const winRate = probability(db, boxId);
  const guarantee = db.prepare('SELECT * FROM ddp_guarantee_goods ORDER BY sort').all();
  const records = db.prepare('SELECT COUNT(*) n, SUM(is_win) wins FROM ddp_record WHERE member_id=? AND box_id=?').get(memberId, boxId);
  return {
    box_id: Number(boxId),
    win_rate: winRate,
    accumulate_count: s.accumulate_count,
    guarantee_threshold: s.guarantee_threshold,
    remain_to_guarantee: Math.max(0, s.guarantee_threshold - s.accumulate_count),
    guarantee_reached: s.accumulate_count >= s.guarantee_threshold,
    wish_goods_id: s.wish_goods_id,
    total_collisions: records.n || 0,
    total_wins: records.wins || 0,
    guarantee_goods: guarantee,
  };
}

function chooseWishGoods(db, memberId, boxId, goodsId) {
  const goods = db.prepare('SELECT id FROM blind_box_goods WHERE id=? AND box_id=? AND status=1').get(goodsId, boxId);
  if (!goods) fail(404, 'El producto deseado no existe o no pertenece a esta caja.');
  const s = state(db, memberId, boxId);
  db.prepare("UPDATE ddp_member_state SET wish_goods_id=?,updated_at=datetime('now') WHERE member_id=? AND box_id=?").run(goodsId, memberId, boxId);
  db.prepare('INSERT INTO ddp_event(member_id,box_id,event_type,goods_id) VALUES(?,?,?,?)').run(memberId, boxId, 'choose_wish', goodsId);
  return { box_id: Number(boxId), wish_goods_id: goodsId, accumulate_count: s.accumulate_count };
}

function pairBoxCollision(db, memberId, boxId, goodsId, startIdx, endIdx) {
  return db.transaction(() => {
    const s = state(db, memberId, boxId);
    const winRate = probability(db, boxId);
    // Collision only makes sense with a chosen wish and a valid index window.
    if (!s.wish_goods_id) fail(400, 'Primero elige el producto deseado.');
    if (goodsId !== undefined && goodsId !== null && Number(goodsId) !== Number(s.wish_goods_id)) {
      fail(400, 'El producto de choque no coincide con el deseado.');
    }
    const start = Number(startIdx), end = Number(endIdx);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end - start > 100) {
      fail(400, 'Intervalo de choque no válido.');
    }
    const win = random.randomFloat() < winRate;
    const prizeId = win ? s.wish_goods_id : null;
    db.prepare('INSERT INTO ddp_record(member_id,box_id,is_win,prize_id) VALUES(?,?,?,?)').run(memberId, boxId, win ? 1 : 0, prizeId);
    const newCount = win ? 0 : s.accumulate_count + 1;
    db.prepare("UPDATE ddp_member_state SET accumulate_count=?,updated_at=datetime('now') WHERE member_id=? AND box_id=?").run(newCount, memberId, boxId);
    db.prepare('INSERT INTO ddp_event(member_id,box_id,event_type,goods_id,is_win,accumulate_count) VALUES(?,?,?,?,?,?)')
      .run(memberId, boxId, 'collision', s.wish_goods_id, win ? 1 : 0, newCount);
    return {
      box_id: Number(boxId),
      is_win: win,
      prize_id: prizeId,
      accumulate_count: newCount,
      guarantee_threshold: s.guarantee_threshold,
      start_idx: start,
      end_idx: end,
    };
  }).immediate();
}

function openWishCard(db, memberId, boxId) {
  return db.transaction(() => {
    const s = state(db, memberId, boxId);
    if (!s.wish_goods_id) fail(400, 'Primero elige el producto deseado.');
    if (s.accumulate_count < s.guarantee_threshold) fail(400, 'Aún no alcanzas las tiradas de la garantía.');
    db.prepare("UPDATE ddp_member_state SET accumulate_count=0,updated_at=datetime('now') WHERE member_id=? AND box_id=?").run(memberId, boxId);
    db.prepare('INSERT INTO ddp_record(member_id,box_id,is_win,prize_id) VALUES(?,?,1,?)').run(memberId, boxId, s.wish_goods_id);
    db.prepare('INSERT INTO ddp_event(member_id,box_id,event_type,goods_id,is_win,accumulate_count) VALUES(?,?,?,?,?,0)')
      .run(memberId, boxId, 'open_wish_card', s.wish_goods_id, 1);
    return { box_id: Number(boxId), is_win: true, prize_id: s.wish_goods_id, accumulate_count: 0 };
  }).immediate();
}

module.exports = {
  ensureSchema, accumulateInfo, chooseWishGoods, pairBoxCollision, openWishCard,
  DEFAULT_WIN_RATE, DEFAULT_GUARANTEE_THRESHOLD,
};
