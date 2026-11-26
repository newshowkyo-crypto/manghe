// 周末生存赛（任务卡 K17 / M22-E）：周六 20:00–23:00（America/Mexico_City），复用 br-engine N=16
// 冠军独享英雄品 + Campeón de la Semana 首页置顶一周
const br = require('../services/fair/br-engine');

const TZ_OFFSET_H = -6; // America/Mexico_City CST（无夏令时，2022 起取消）

/** 当前墨西哥城时间字符串 */
function mxNow(now = new Date()) {
  return new Date(now.getTime() + TZ_OFFSET_H * 3600000).toISOString();
}

function isTournamentWindow(now = new Date(), db) {
  void db;
  if (db) {
    try {
      const row = db.prepare("SELECT value FROM track_settings WHERE key = 'tournament'").get();
      if (row && JSON.parse(row.value).window_override === 'on') return true;
    } catch { /* fallback 真时钟 */ }
  }
  const mx = mxNow(now);
  const day = new Date(mx).getUTCDay(); // 0=日 6=六
  const hh = mx.slice(11, 16);
  return day === 6 && hh >= '20:00' && hh <= '23:00';
}

/** 排期信息（H5 倒计时） */
function info(db, now = new Date()) {
  const mx = mxNow(now);
  const day = new Date(mx).getUTCDay();
  let startsIn = null;
  if (day < 6) startsIn = (6 - day) * 86400 - hourSec(mx);
  else if (day === 6 && hhmm(mx) < '20:00') startsIn = 20 * 3600 - hourSec(mx);
  void startsIn;
  const champ = db.prepare(`SELECT winner_member_id, settled_at FROM mx_br_room
    WHERE status = 'settled' AND room_id LIKE 'TRN-%' ORDER BY settled_at DESC LIMIT 1`).get();
  return {
    window_active: isTournamentWindow(now),
    champion: champ ? { member_id: champ.winner_member_id, at: champ.settled_at } : null,
    next: day === 6 && hhmm(mx) < '20:00' ? 'today 20:00' : 'sábado 20:00',
  };
}
function hourSec(mx) { const h = Number(mx.slice(11, 13)); const m = Number(mx.slice(14, 16)); return h * 3600 + m * 60; }
function hhmm(mx) { return mx.slice(11, 16); }

/** 报名/开赛：复用 br-engine（room_id 前缀 TRN-，16 人档，免费入场配置） */
function enroll(db, memberId, boxId) {
  const cfgRow = db.prepare("SELECT value FROM track_settings WHERE key = 'tournament'").get();
  let entryFree = true;
  if (cfgRow) { try { entryFree = JSON.parse(cfgRow.value).entry_free !== false; } catch { /* default */ } }
  if (!isTournamentWindow(new Date(), db)) { const e = new Error('ERR_NOT_TOURNAMENT_WINDOW: sábado 20:00-23:00'); e.businessCode = 422; throw e; }
  // 每周末 1 次（本周六以来已参赛）
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const dup = db.prepare(`SELECT count(*) c FROM mx_br_entry e JOIN mx_br_room r ON r.room_id = e.room_id
    WHERE e.member_id = ? AND r.room_id LIKE 'TRN-%' AND r.created_at >= ?`).get(memberId, weekAgo).c;
  if (dup > 0) { const e = new Error('ERR_ALREADY_ENROLLED_WEEK'); e.businessCode = 409; throw e; }
  const r = br.createRoom(db, memberId, boxId, 16);
  // 改前缀 TRN-（br-engine 生成 BR 前缀——改名一次性 UPDATE）
  db.prepare('UPDATE mx_br_room SET room_id = ? WHERE room_id = ?').run('TRN-' + r.room_id.slice(2), r.room_id);
  db.prepare('UPDATE mx_br_entry SET room_id = ? WHERE room_id = ?').run('TRN-' + r.room_id.slice(2), r.room_id);
  void entryFree;
  return { room_id: 'TRN-' + r.room_id.slice(2), n: 16 };
}

/** 冠军英雄品发放（结算后由 K15 settle 之外追加；幂等 by order_no） */
function grantChampionPrize(db, roomId, heroGoodsBgId) {
  const room = db.prepare('SELECT * FROM mx_br_room WHERE room_id = ?').get(roomId);
  if (!room || room.status !== 'settled' || !room.winner_member_id) return null;
  const dup = db.prepare(`SELECT count(*) c FROM prize_record WHERE order_no = ?`).get('TRN-CHAMP-' + roomId).c;
  if (dup > 0) return null;
  const bg = db.prepare('SELECT id, goods_name, goods_level, mx_meta FROM blind_box_goods WHERE id = ?').get(heroGoodsBgId);
  if (!bg) return null;
  let mx = null; try { mx = JSON.parse(bg.mx_meta); } catch { mx = null; }
  const vc = mx ? mx.value_cents : 0;
  const info = db.prepare(`INSERT INTO prize_record
    (order_no, member_id, box_id, goods_id, goods_name, goods_level, prize_value, status, value_basis, created_at, updated_at)
    VALUES (?, ?, 0, ?, ?, 'CHAMPION', ?, 0, ?, datetime('now'), datetime('now'))`)
    .run('TRN-CHAMP-' + roomId, room.winner_member_id, bg.id, bg.goods_name, vc / 100, vc);
  return info.lastInsertRowid;
}

module.exports = { info, enroll, grantChampionPrize, isTournamentWindow, TZ_OFFSET_H };
