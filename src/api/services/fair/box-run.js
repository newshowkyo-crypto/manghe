// 清仓限定盒服务（任务卡 K10 / M22-B）：占号即锁 + Last One 额外奖 + 卖完即止
const wallet = require('../../lib/wallet');

function runState(db, boxId) {
  const b = db.prepare('SELECT run_total, run_left, last_one_goods_id FROM blind_box WHERE id = ?').get(boxId);
  if (!b || b.run_total === null || b.run_total === undefined) return null;
  return { run_total: b.run_total, run_left: b.run_left || 0, last_one_goods_id: b.last_one_goods_id, sold_out: (b.run_left || 0) <= 0 };
}

/** 开盒事务内调用：run 盒占号；返回 {last_one:boolean}；售罄抛 422 */
function occupyRun(db, boxId, memberId) {
  const st = runState(db, boxId);
  if (!st) return { last_one: false }; // 普通盒
  const claimed = db.prepare('UPDATE blind_box SET run_left = run_left - 1 WHERE id = ? AND run_left > 0').run(boxId);
  if (!claimed.changes) { const e = new Error('ERR_SOLD_OUT: la caja limitada está agotada'); e.code = 'ERR_SOLD_OUT'; e.businessCode = 422; throw e; }
  const left = st.run_left - 1;
  return { last_one: left === 0, last_one_goods_id: st.last_one_goods_id, member_id: memberId };
}

/** Last One 特别奖（正常奖品之外的双条入账）：goods_level='LASTONE' 标记（开发记忆 H.3） */
function grantLastOne(db, memberId, boxId, orderId) {
  const st = runState(db, boxId);
  if (!st || !st.last_one_goods_id) return null;
  const bg = db.prepare('SELECT id, goods_name, goods_level, mx_meta FROM blind_box_goods WHERE id = ?').get(st.last_one_goods_id);
  if (!bg) return null;
  let mx = null;
  try { mx = JSON.parse(bg.mx_meta); } catch { mx = null; }
  const vc = mx ? mx.value_cents : 0;
  const info = db.prepare(`INSERT INTO prize_record
    (order_no, member_id, box_id, goods_id, goods_name, goods_level, prize_value, status, value_basis, last_one, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'LASTONE', ?, 0, ?, 1, datetime('now'), datetime('now'))`)
    .run(orderId + '-LASTONE', memberId, boxId, bg.id, bg.goods_name, vc / 100, vc);
  return info.lastInsertRowid;
}

/** 为 12 盒灌首期 run（幂等：已有 run_total 的盒不动） */
function seedRuns(db, def) {
  for (const d of def) {
    const cur = db.prepare('SELECT run_total FROM blind_box WHERE id = ?').get(d.box_id);
    if (cur && cur.run_total !== null && cur.run_total !== undefined) continue;
    db.prepare('UPDATE blind_box SET run_total = ?, run_left = ?, last_one_goods_id = ? WHERE id = ?')
      .run(d.total, d.total, d.last_one_goods_id, d.box_id);
  }
}

module.exports = { runState, occupyRun, grantLastOne, seedRuns };
