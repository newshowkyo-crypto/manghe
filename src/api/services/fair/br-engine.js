// 大逃杀引擎（任务卡 K15 / M22-A / 红线 15 守恒）
// N 人各购 1 张入场（=真实开指定盒扣款）→ 逐轮开盒结算累计价值 → 每轮淘汰最低 K 人（16→8→4→2→1）
// 幸存者奖池 = 淘汰者物品 value_basis × 85%（折算 prize_cash，source=br_pool）；淘汰者保留自己物品（归属不转移）
// 平值抽签：成员级确定性 roll（同 seed 同结果，无重复淘汰）；15% 抽成走 mx_br_room.commission_cents 平台账
const crypto = require('crypto');
const fair = require('./index');
const wallet = require('../../lib/wallet');
const { ensureActiveSeed, loadMxItems } = require('./open-service');

function loadBrBox(db, boxId, country) {
  const box = db.prepare('SELECT * FROM blind_box WHERE id = ? AND status = 1').get(boxId);
  const items = loadMxItems(db, boxId);
  if (!box || !items.length) { const e = new Error('ERR_BOX_INVALID'); e.businessCode = 422; throw e; }
  // E09：国别定价（MX 原样；CO/CL/PE 盒价表价+品价覆盖，缺行换算兜底保 odds 完整）
  const pricing = require('../../lib/pricing');
  const cc = String(country || 'MX').toUpperCase();
  let priceCents = Math.round((box.price || 0) * 100);
  try { const mx = (JSON.parse(box.extra_config || '{}').mx || {}); if (mx.price_cents) priceCents = mx.price_cents; } catch { /* fallback */ }
  if (cc !== 'MX') {
    const priced = pricing.boxPrice(db, boxId, cc);
    if (priced) priceCents = priced;
    const ov = pricing.goodsOverride(db, boxId, cc);
    for (const i of items) i.value_cents = ov && ov.has(i.bg_id) ? ov.get(i.bg_id) : pricing.convertFromMx(cc, i.value_cents);
  }
  const table = {
    id: 'br-' + boxId, version: 1, createdAt: new Date().toISOString(), note: '',
    items: items.map((i) => ({ id: String(i.bg_id), name: i.goods_name, rarity: i.level || 'SR', weight: i.odds_bps, valueUsd: i.value_cents })),
  };
  const ranges = fair.buildRanges(table.items);
  return { box, items, table, ranges, mx: { price_cents: priceCents } };
}

/** 建房（enrolling；报名费=盒价）。D02：扣款+建房+占号同事务（任一步失败整体回滚，杜绝钱扣号未占） */
function createRoom(db, memberId, boxId, n, country) {
  if (![8, 16, 32, 64].includes(n)) { const e = new Error('N solo admite 8/16/32/64.'); e.businessCode = 422; throw e; }
  const cc = String(country || 'MX').toUpperCase();
  const { mx } = loadBrBox(db, boxId, cc);
  const active = db.prepare(`SELECT count(*) c FROM mx_br_room r JOIN mx_br_entry e ON e.room_id = r.room_id
    WHERE e.member_id = ? AND r.status IN ('enrolling','running')`).get(memberId).c;
  if (active >= 2) { const e = new Error('ERR_BR_LIMIT: máximo 2 partidas simultáneas'); e.businessCode = 422; throw e; }
  let lastResult = null;
  const tx = db.transaction(() => {
    const seed = ensureActiveSeed(db);
    const roomId = 'BR' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    wallet.debit(db, memberId, mx.price_cents, 'balance', 'fair_open', 'br:' + roomId);
    db.prepare(`INSERT INTO mx_br_room (room_id, box_id, n_players, entry_fee_cents, server_seed_id, pool_cents, commission_cents, status, country, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'enrolling', ?, datetime('now'))`)
      .run(roomId, boxId, n, mx.price_cents, seed.id, mx.price_cents, Math.floor(mx.price_cents * 0.15), cc);
    db.prepare("INSERT INTO mx_br_entry (room_id, member_id, client_seed, alive) VALUES (?, ?, ?, 1)")
      .run(roomId, memberId, crypto.randomBytes(8).toString('hex'));
    lastResult = { room_id: roomId, entry_fee_cents: mx.price_cents, n, need: n - 1 };
  });
  tx();
  return lastResult;
}

/** 加入（D02：dup 检查+扣款+占号+池累计+满员开赛同事务） */
function joinRoom(db, memberId, roomId) {
  const room = db.prepare('SELECT * FROM mx_br_room WHERE room_id = ?').get(roomId);
  if (!room || room.status !== 'enrolling') { const e = new Error('ERR_ROOM_NOT_JOINABLE'); e.businessCode = 422; throw e; }
  // E09：房间币种锁——入场费按房间 entry_fee_cents（创建者币种），跨币参战同额扣款
  let lastResult = null;
  const tx = db.transaction(() => {
    const dup = db.prepare('SELECT id FROM mx_br_entry WHERE room_id = ? AND member_id = ?').get(roomId, memberId);
    if (dup) { const e = new Error('ERR_ALREADY_JOINED'); e.code = 'ERR_ALREADY_JOINED'; e.businessCode = 409; throw e; }
    const fee = room.entry_fee_cents;
    wallet.debit(db, memberId, fee, 'balance', 'fair_open', 'br:' + roomId);
    db.prepare("INSERT INTO mx_br_entry (room_id, member_id, client_seed, alive) VALUES (?, ?, ?, 1)")
      .run(roomId, memberId, crypto.randomBytes(8).toString('hex'));
    db.prepare("UPDATE mx_br_room SET pool_cents = pool_cents + ?, commission_cents = commission_cents + ? WHERE room_id = ?")
      .run(fee, Math.floor(fee * 0.15), roomId);
    const count = db.prepare('SELECT count(*) c FROM mx_br_entry WHERE room_id = ?').get(roomId).c;
    if (count === room.n_players) {
      db.prepare("UPDATE mx_br_room SET status = 'running' WHERE room_id = ?").run(roomId);
    }
    lastResult = { room_id: roomId, joined: true, started: count === room.n_players };
  });
  tx();
  return lastResult;
}

/** 单轮执行：存活者各开一盒（deterministic drops）→ 淘汰累计最低 K 人（确定性平值抽签）*/
function playRound(db, roomId) {
  const room = db.prepare('SELECT * FROM mx_br_room WHERE room_id = ?').get(roomId);
  if (room.status !== 'running') { const e = new Error('ERR_NOT_RUNNING'); e.businessCode = 422; throw e; }
  const alive = db.prepare('SELECT * FROM mx_br_entry WHERE room_id = ? AND alive = 1 ORDER BY id').all(roomId);
  if (alive.length <= 1) { const e = new Error('ERR_ALREADY_ENDED'); e.businessCode = 422; throw e; }
  const { table, ranges, items } = loadBrBox(db, room.box_id, room.country);
  const seedRow = db.prepare('SELECT * FROM fair_seed WHERE id = ?').get(room.server_seed_id);
  const roundNo = room.round + 1;
  const nonceBase = db.prepare('SELECT count(*) c FROM mx_br_round WHERE room_id = ?').get(roomId).c * alive.length;
  const drops = alive.map((e, i) => {
    const ticket = fair.computeTicket({ serverSeed: seedRow.server_seed, clientSeed: e.client_seed, nonce: nonceBase + i + 1 });
    const itemId = fair.resolveItem(ticket, ranges);
    const value = items.find((it) => String(it.bg_id) === itemId).value_cents;
    return { member_id: e.member_id, round: roundNo, ticket, item_id: itemId, value_cents: value };
  });
  for (const d of drops) {
    db.prepare('UPDATE mx_br_entry SET cum_cents = cum_cents + ? WHERE room_id = ? AND member_id = ?')
      .run(d.value_cents, roomId, d.member_id);
  }
  // 淘汰数：存活 → 下一个 2 的幂（16→8→4→2→1）
  const nextPow = (n) => { let p = 1; while (p * 2 < n) p *= 2; return p; };
  const killCount = alive.length - nextPow(alive.length);
  // 淘汰：累计最低 killCount 人；平值→成员级确定性抽签（seeded roll，同 seed 同结果，无重复）
  const standings = db.prepare('SELECT member_id, cum_cents FROM mx_br_entry WHERE room_id = ? AND alive = 1').all(roomId);
  const withTb = standings.map((s) => ({
    member_id: s.member_id,
    cum_cents: s.cum_cents,
    tb: fair.computeTicket({ serverSeed: seedRow.server_seed, clientSeed: 'br-tie-' + s.member_id, nonce: room.round + 1 }),
  }));
  withTb.sort((a, b) => a.cum_cents - b.cum_cents || a.tb - b.tb);
  const eliminated = withTb.slice(0, killCount).map((s) => s.member_id);
  for (const m of eliminated) {
    db.prepare('UPDATE mx_br_entry SET alive = 0 WHERE room_id = ? AND member_id = ?').run(roomId, m);
  }
  db.prepare(`INSERT INTO mx_br_round (room_id, round_no, eliminated_json, seed_hash, created_at)
              VALUES (?, ?, ?, (SELECT seed_hash FROM fair_seed WHERE id = ?), datetime('now'))`)
    .run(roomId, roundNo, JSON.stringify(eliminated), room.server_seed_id);
  db.prepare('UPDATE mx_br_room SET round = ? WHERE room_id = ?').run(roundNo, roomId);
  const aliveLeft = db.prepare('SELECT member_id FROM mx_br_entry WHERE room_id = ? AND alive = 1').all(roomId);
  if (aliveLeft.length === 1) {
    settle(db, roomId, aliveLeft[0].member_id);
  }
  return { round: roundNo, eliminated, drops, alive_left: aliveLeft.length, finished: aliveLeft.length === 1 };
}

/** 终局结算（红线 15 守恒）：幸存者得淘汰者 cum×85% 折算 prize_cash（br_pool）；淘汰者保留物品 */
function settle(db, roomId, winnerId) {
  const eliminatedValue = db.prepare(`SELECT COALESCE(SUM(cum_cents),0) s FROM mx_br_entry
    WHERE room_id = ? AND alive = 0`).get(roomId).s;
  const poolNet = Math.floor(eliminatedValue * 0.85); // 85% 返池（15% 平台抽成=commission_cents 已收）
  const tx = db.transaction(() => {
    wallet.credit(db, winnerId, poolNet, 'prize_cash', 'br_pool', 'br:' + roomId);
    db.prepare("UPDATE mx_br_room SET status = 'settled', winner_member_id = ?, settled_at = datetime('now') WHERE room_id = ?")
      .run(winnerId, roomId);
  });
  tx();
  return { winner_member_id: winnerId, pool_net_cents: poolNet, eliminated_value_cents: eliminatedValue };
}

function state(db, roomId) {
  const room = db.prepare('SELECT * FROM mx_br_room WHERE room_id = ?').get(roomId);
  if (!room) return null;
  const entries = db.prepare('SELECT member_id, cum_cents, alive FROM mx_br_entry WHERE room_id = ? ORDER BY id').all(roomId);
  const rounds = db.prepare('SELECT round_no, eliminated_json FROM mx_br_round WHERE room_id = ? ORDER BY round_no').all(roomId);
  return { ...room, players: entries, eliminated_log: rounds.map((r) => ({ round: r.round_no, eliminated: JSON.parse(r.eliminated_json || '[]') })) };
}

/** 超时解散退款（enrolling >30min 未满） */
function sweepTimeout(db, minutes = 30) {
  const stale = db.prepare(`SELECT * FROM mx_br_room WHERE status = 'enrolling' AND created_at <= datetime('now', '-' || ? || ' minutes')`).all(minutes);
  let n = 0;
  for (const r of stale) {
    const tx = db.transaction(() => {
      const entries = db.prepare('SELECT member_id FROM mx_br_entry WHERE room_id = ?').all(r.room_id);
      for (const e of entries) wallet.credit(db, e.member_id, r.entry_fee_cents, 'balance', 'game_refund', 'br_refund:' + r.room_id);
      db.prepare("UPDATE mx_br_room SET status = 'refunded', settled_at = datetime('now') WHERE room_id = ?").run(r.room_id);
    });
    tx();
    n++;
  }
  return n;
}

module.exports = { createRoom, joinRoom, playRound, settle, state, sweepTimeout, loadBrBox };
