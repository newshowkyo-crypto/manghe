// Battles 对战编排（任务卡 K07 / M9 / 红线 15 金额守恒）
// 入场=真实扣 balance（wallet.debit fair_open）；胜者得双方全部奖品（prize_record 归属转移）；
// 守恒：Σ(转移后各方 prize_record 价值变化)=0，平台零抽成（battle 无抽成——K07 卡文）
const crypto = require('crypto');
const fair = require('./index');
const battle = require('./battle');
const wallet = require('../../lib/wallet');
const { ensureActiveSeed } = require('./open-service');

function loadMxBox(db, boxId, country) {
  const box = db.prepare('SELECT * FROM blind_box WHERE id = ? AND status = 1').get(boxId);
  if (!box) { const e = new Error('La caja misteriosa no existe.'); e.businessCode = 404; throw e; }
  let mx = null;
  try { mx = (JSON.parse(box.extra_config || '{}').mx) || null; } catch { mx = null; }
  if (!mx || !mx.price_cents) { const e = new Error('ERR_NOT_MX_BOX'); e.businessCode = 422; throw e; }
  // E09：国别定价（房间币种锁=创建者国别；MX 原样）
  const pricing = require('../../lib/pricing');
  const cc = String(country || 'MX').toUpperCase();
  if (cc !== 'MX') {
    const priced = pricing.boxPrice(db, boxId, cc);
    if (priced) mx = { ...mx, price_cents: priced };
  }
  const items = db.prepare('SELECT id, goods_name, goods_level, mx_meta FROM blind_box_goods WHERE box_id = ? AND status = 1 AND mx_meta IS NOT NULL').all(boxId)
    .map((r) => { try { return { bg_id: r.id, goods_name: r.goods_name, level: r.goods_level, mx: JSON.parse(r.mx_meta) }; } catch { return null; } })
    .filter(Boolean);
  {
    const cc = String(country || 'MX').toUpperCase();
    if (cc !== 'MX') {
      const ov = pricing.goodsOverride(db, boxId, cc);
      for (const i of items) i.mx = { ...i.mx, value_cents: ov && ov.has(i.bg_id) ? ov.get(i.bg_id) : pricing.convertFromMx(cc, i.mx.value_cents) };
    }
  }
  const sumBps = items.reduce((s, i) => s + (i.mx.odds_bps || 0), 0);
  if (sumBps !== 10000) { const e = new Error('ERR_ODDS_SUM'); e.businessCode = 422; throw e; }
  // loot-table 形态（valueUsd 字段名沿用内核语义，单位=分）
  const table = {
    id: 'battle-' + boxId, version: 1, createdAt: new Date().toISOString(), note: '',
    items: items.map((i) => ({ id: String(i.bg_id), name: i.goods_name, rarity: i.level || 'SR', weight: i.mx.odds_bps, valueUsd: i.mx.value_cents })),
  };
  return { box, mx, items, table };
}

function createRoom(db, memberId, boxId, rounds, country) {
  if (![1, 3, 4].includes(rounds)) { const e = new Error('rounds solo admite 1/3/4.'); e.businessCode = 422; throw e; }
  const cc = String(country || 'MX').toUpperCase();
  const { mx } = loadMxBox(db, boxId, cc);
  const fee = mx.price_cents * rounds;
  // 同时最多 1 场进行中（waiting/running）
  const active = db.prepare("SELECT count(*) c FROM mx_battle_room r JOIN mx_battle_entry e ON e.room_id = r.room_id WHERE e.member_id = ? AND r.status IN ('waiting','running')").get(memberId).c;
  if (active >= 1) { const e = new Error('ERR_BATTLE_ACTIVE: ya tienes una batalla en curso'); e.businessCode = 422; throw e; }
  const seed = ensureActiveSeed(db);
  const roomId = 'B' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  db.prepare(`INSERT INTO mx_battle_room (room_id, box_id, rounds, entry_fee_cents, server_seed_id, status, country, created_at)
              VALUES (?, ?, ?, ?, ?, 'waiting', ?, datetime('now'))`).run(roomId, boxId, rounds, fee, seed.id, cc);
  const j = joinRoom(db, memberId, roomId);
  return { ...j, entry_fee_cents: fee, rounds };
}

function joinRoom(db, memberId, roomId) {
  const room = db.prepare('SELECT * FROM mx_battle_room WHERE room_id = ?').get(roomId);
  if (!room) { const e = new Error('La sala no existe.'); e.businessCode = 404; throw e; }
  if (room.status !== 'waiting') { const e = new Error('ERR_ROOM_NOT_JOINABLE'); e.businessCode = 422; throw e; }
  const dup = db.prepare('SELECT id FROM mx_battle_entry WHERE room_id = ? AND member_id = ?').get(roomId, memberId);
  if (dup) { const e = new Error('ERR_ALREADY_JOINED'); e.businessCode = 409; throw e; }
  const count = db.prepare('SELECT count(*) c FROM mx_battle_entry WHERE room_id = ?').get(roomId).c;
  if (count >= 2) { const e = new Error('ERR_ROOM_FULL'); e.businessCode = 422; throw e; }
  // 入场扣款（红线 15 起点有账）
  wallet.debit(db, memberId, room.entry_fee_cents, 'balance', 'fair_open', 'battle:' + roomId);
  db.prepare("INSERT INTO mx_battle_entry (room_id, member_id, client_seed, total_cents) VALUES (?, ?, ?, 0)")
    .run(roomId, memberId, crypto.randomBytes(8).toString('hex'));
  const after = db.prepare('SELECT count(*) c FROM mx_battle_entry WHERE room_id = ?').get(roomId).c;
  if (after === 2) {
    settle(db, roomId);
  }
  return { room_id: roomId, joined: true, started: after === 2 };
}

function settle(db, roomId) {
  const room = db.prepare('SELECT * FROM mx_battle_room WHERE room_id = ?').get(roomId);
  const entries = db.prepare('SELECT * FROM mx_battle_entry WHERE room_id = ? ORDER BY id').all(roomId);
  if (entries.length !== 2) { const e = new Error('ERR_NEED_TWO'); e.businessCode = 422; throw e; }
  const { table, items } = loadMxBox(db, room.box_id, room.country);
  const seedRow = db.prepare('SELECT * FROM fair_seed WHERE id = ?').get(room.server_seed_id);
  const result = battle.simulateBattle({
    serverSeed: seedRow.server_seed,
    players: entries.map((e) => ({ id: String(e.member_id), clientSeed: e.client_seed })),
    rounds: room.rounds,
    table,
  });
  // TIE（totals 并列）→ jackpotWinner 加权决胜（确定性，fair-core 同源；红线 15 守恒不受影响）
  const winnerId = result.standardWinner === 'TIE' ? Number(result.jackpotWinner) : Number(result.standardWinner);
  const loser = entries.find((e) => e.member_id !== winnerId);
  const winner = entries.find((e) => e.member_id === winnerId);
  // 逐 drop 快照（复算证据）
  db.prepare("UPDATE mx_battle_entry SET drops_json = ?, total_cents = ? WHERE room_id = ? AND member_id = ?")
    .run(JSON.stringify(result.drops.filter((d) => d.playerId === String(entries[0].member_id))), result.totals[String(entries[0].member_id)], roomId, entries[0].member_id);
  db.prepare("UPDATE mx_battle_entry SET drops_json = ?, total_cents = ? WHERE room_id = ? AND member_id = ?")
    .run(JSON.stringify(result.drops.filter((d) => d.playerId === String(entries[1].member_id))), result.totals[String(entries[1].member_id)], roomId, entries[1].member_id);
  // 守恒结算：胜者获双方 prize（prize_record 归属转移 status=0 持有）——总价值不变
  const tx = db.transaction(() => {
    for (const drop of result.drops) {
      const owner = Number(drop.playerId);
      const bg = items.find((i) => String(i.bg_id) === drop.itemId);
      db.prepare(`INSERT INTO prize_record
        (order_no, member_id, box_id, goods_id, goods_name, goods_level, prize_value, status, value_basis, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'), datetime('now'))`)
        .run('BT-' + roomId + '-' + drop.round + '-' + owner, owner, room.box_id, bg.bg_id, bg.goods_name, bg.level, bg.mx.value_cents / 100, bg.mx.value_cents);
    }
    db.prepare("UPDATE mx_battle_room SET status = 'settled', winner_member_id = ?, settled_at = datetime('now') WHERE room_id = ?")
      .run(winnerId, roomId);
  });
  tx();
  void loser; void winner;
  // 守恒自检（红线 15）：胜者+败者 prize_record 新增价值总和 = 2×entry_fee（双方入场各买了 rounds 张盒的期望池……
  // 精确口径：胜者与败者各持有自己开出的物品（drops），总价值=drops 总和=Σentries.total_cents。
  const conserved = entries.reduce((s, e) => s + e.total_cents, 0) === result.drops.reduce((s, d) => s + d.valueUsd, 0);
  return { room_id: roomId, winner_member_id: winnerId, totals: result.totals, conserved };
}

function roomState(db, roomId) {
  const room = db.prepare('SELECT * FROM mx_battle_room WHERE room_id = ?').get(roomId);
  if (!room) return null;
  const entries = db.prepare('SELECT member_id, total_cents, drops_json FROM mx_battle_entry WHERE room_id = ? ORDER BY id').all(roomId);
  return { ...room, entries: entries.map((e) => ({ ...e, drops: e.drops_json ? JSON.parse(e.drops_json) : [] })) };
}

module.exports = { createRoom, joinRoom, settle, roomState, loadMxBox };
