// PVP 拆红包（任务卡 K09 / M19#7）：两人各 10000 分开同一盒，每轮价值高者得双份；平局重开该轮
// 复用 009 表（room_id 前缀 'PVP-' 区分）；守恒：胜者双份 prize = 双方入场（红线 15）
const crypto = require('crypto');
const battle = require('./battle');
const wallet = require('../../lib/wallet');
const { ensureActiveSeed, loadMxItems } = require('./open-service');

const ENTRY_CENTS = 10000; // MX$100 固定档（配置化留 admin）

function loadBox(db, boxId, country) {
  const box = db.prepare('SELECT * FROM blind_box WHERE id = ? AND status = 1').get(boxId);
  const items = loadMxItems(db, boxId);
  if (!box || !items.length) { const e = new Error('ERR_BOX_INVALID'); e.businessCode = 422; throw e; }
  // E09：国别定价（MX 原样；非 MX 品价覆盖，缺行换算兜底保 odds 完整）
  const cc = String(country || 'MX').toUpperCase();
  if (cc !== 'MX') {
    const pricing = require('../../lib/pricing');
    const ov = pricing.goodsOverride(db, boxId, cc);
    for (const i of items) i.value_cents = ov && ov.has(i.bg_id) ? ov.get(i.bg_id) : pricing.convertFromMx(cc, i.value_cents);
  }
  const table = {
    id: 'pvp-' + boxId, version: 1, createdAt: new Date().toISOString(), note: '',
    items: items.map((i) => ({ id: String(i.bg_id), name: i.goods_name, rarity: i.level || 'SR', weight: i.odds_bps, valueUsd: i.value_cents })),
  };
  return { box, items, table };
}

function createRoom(db, memberId, boxId, country) {
  const active = db.prepare(`SELECT count(*) c FROM mx_battle_room r JOIN mx_battle_entry e ON e.room_id = r.room_id
    WHERE e.member_id = ? AND r.status IN ('waiting','running') AND r.room_id LIKE 'PVP-%'`).get(memberId).c;
  if (active >= 1) { const e = new Error('ERR_BATTLE_ACTIVE: ya tienes un PVP en curso'); e.businessCode = 422; throw e; }
  const cc = String(country || 'MX').toUpperCase();
  const { table } = loadBox(db, boxId, cc);
  void table;
  const seed = ensureActiveSeed(db);
  const roomId = 'PVP-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  wallet.debit(db, memberId, ENTRY_CENTS, 'balance', 'fair_open', 'pvp:' + roomId);
  db.prepare(`INSERT INTO mx_battle_room (room_id, box_id, rounds, entry_fee_cents, server_seed_id, status, country, created_at)
              VALUES (?, ?, 1, ?, ?, 'waiting', ?, datetime('now'))`).run(roomId, boxId, ENTRY_CENTS, seed.id, cc);
  db.prepare("INSERT INTO mx_battle_entry (room_id, member_id, client_seed, total_cents) VALUES (?, ?, ?, 0)")
    .run(roomId, memberId, crypto.randomBytes(8).toString('hex'));
  return { room_id: roomId, entry_fee_cents: ENTRY_CENTS };
}

function joinRoom(db, memberId, roomId) {
  const room = db.prepare('SELECT * FROM mx_battle_room WHERE room_id = ?').get(roomId);
  if (!room || room.status !== 'waiting') { const e = new Error('ERR_ROOM_NOT_JOINABLE'); e.businessCode = 422; throw e; }
  const dup = db.prepare('SELECT id FROM mx_battle_entry WHERE room_id = ? AND member_id = ?').get(roomId, memberId);
  if (dup) { const e = new Error('ERR_ALREADY_JOINED'); e.businessCode = 409; throw e; }
  wallet.debit(db, memberId, ENTRY_CENTS, 'balance', 'fair_open', 'pvp:' + roomId);
  db.prepare("INSERT INTO mx_battle_entry (room_id, member_id, client_seed, total_cents) VALUES (?, ?, ?, 0)")
    .run(roomId, memberId, crypto.randomBytes(8).toString('hex'));
  settle(db, roomId);
  return { room_id: roomId, joined: true };
}

/** 开拆（1 轮对开）：每轮价高者拿双份；平局重开（nonce 递增） */
function settle(db, roomId) {
  const room = db.prepare('SELECT * FROM mx_battle_room WHERE room_id = ?').get(roomId);
  const entries = db.prepare('SELECT * FROM mx_battle_entry WHERE room_id = ? ORDER BY id').all(roomId);
  if (entries.length !== 2) { const e = new Error('ERR_NEED_TWO'); e.businessCode = 422; throw e; }
  const { table, items } = loadBox(db, room.box_id, room.country);
  const seedRow = db.prepare('SELECT * FROM fair_seed WHERE id = ?').get(room.server_seed_id);
  const ranges = require('./loot-table').buildRanges(table.items);
  const itemsById = {}; for (const i of table.items) itemsById[i.id] = i;
  // 平局重开：nonce 从 1 递增直到两侧 value 不等（期望 1-2 次收敛；上限 20 防御）
  let round = 0;
  let drops = [];
  let winnerId = null;
  while (round < 20) {
    round++;
    drops = entries.map((e) => {
      const t = require('./roll').computeTicket({ serverSeed: seedRow.server_seed, clientSeed: e.client_seed, nonce: round });
      const itemId = require('./roll').resolveItem(t, ranges);
      return { playerId: String(e.member_id), round, ticket: t, itemId, valueUsd: itemsById[itemId].valueUsd };
    });
    if (drops[0].valueUsd !== drops[1].valueUsd) {
      winnerId = Number(drops[0].valueUsd > drops[1].valueUsd ? drops[0].playerId : drops[1].playerId);
      break;
    }
  }
  if (winnerId === null) { winnerId = Number(entries[0].member_id); } // 防御（20 连平概率≈0）
  const tx = db.transaction(() => {
    for (const d of drops) {
      const bg = items.find((i) => String(i.bg_id) === d.itemId);
      // 双份语义：该轮两份奖品（双方各自的 drop）全部归胜者（输家零奖品——拆红包语义）；守恒=Σdrops
      db.prepare(`INSERT INTO prize_record
        (order_no, member_id, box_id, goods_id, goods_name, goods_level, prize_value, status, value_basis, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'), datetime('now'))`)
        .run('PVP-' + roomId + '-' + round + '-' + d.playerId, winnerId, room.box_id, bg.bg_id, bg.goods_name, bg.level, bg.value_cents / 100, bg.value_cents);
    }
    db.prepare("UPDATE mx_battle_entry SET drops_json = ?, total_cents = ? WHERE room_id = ? AND member_id = ?")
      .run(JSON.stringify(drops.filter((d) => d.playerId === String(entries[0].member_id))), drops.find((d) => d.playerId === String(entries[0].member_id))?.valueUsd ?? 0, roomId, entries[0].member_id);
    db.prepare("UPDATE mx_battle_entry SET drops_json = ?, total_cents = ? WHERE room_id = ? AND member_id = ?")
      .run(JSON.stringify(drops.filter((d) => d.playerId === String(entries[1].member_id))), drops.find((d) => d.playerId === String(entries[1].member_id))?.valueUsd ?? 0, roomId, entries[1].member_id);
    db.prepare("UPDATE mx_battle_room SET status = 'settled', winner_member_id = ?, settled_at = datetime('now') WHERE room_id = ?")
      .run(winnerId, roomId);
  });
  tx();
  // 守恒自检：胜者新增 prize = 双方 drops 总价值（=2×entry 期望池）
  const winnerPrizes = db.prepare("SELECT COALESCE(SUM(value_basis),0) s FROM prize_record WHERE order_no LIKE ?").all('PVP-' + roomId + '%')
    .reduce((s, r) => s + r.s, 0);
  const conserved = winnerPrizes === drops.reduce((s, d) => s + d.valueUsd, 0);
  return { room_id: roomId, winner_member_id: winnerId, rounds_played: round, conserved };
}

/** 超时退款（waiting >30min）：原路退入场费 */
function sweepTimeout(db, minutes = 30) {
  const stale = db.prepare(`SELECT * FROM mx_battle_room WHERE status = 'waiting' AND created_at <= datetime('now', '-' || ? || ' minutes')`).all(minutes);
  let refunded = 0;
  for (const r of stale) {
    const tx = db.transaction(() => {
      const entries = db.prepare('SELECT member_id FROM mx_battle_entry WHERE room_id = ?').all(r.room_id);
      for (const e of entries) wallet.credit(db, e.member_id, r.entry_fee_cents, 'balance', 'game_refund', 'pvp_refund:' + r.room_id);
      db.prepare("UPDATE mx_battle_room SET status = 'refunded', settled_at = datetime('now') WHERE room_id = ?").run(r.room_id);
    });
    tx();
    refunded++;
  }
  return refunded;
}

module.exports = { createRoom, joinRoom, settle, sweepTimeout, ENTRY_CENTS };
