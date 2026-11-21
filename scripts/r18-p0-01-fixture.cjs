#!/usr/bin/env node
// Create isolated deterministic tower fixtures for R17-P0-01 in this run's DB only.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('../src/api/node_modules/better-sqlite3');
const bcrypt = require('../src/api/node_modules/bcryptjs');

const evidenceDir = process.argv[2];
if (!evidenceDir) throw new Error('Usage: r18-p0-01-fixture.cjs EVIDENCE_DIR');
const dbPath = path.join(evidenceDir, 'runtime.db');
const db = new Database(dbPath);
const suffix = crypto.randomBytes(5).toString('hex');
const runTag = `R18-${suffix}`;
const password = 'R18test!' + suffix;

function insertMember(mobile, nickname) {
  const info = db.prepare(`INSERT INTO member(mobile,password,nickname,status,balance,integral,currency_code,created_at,updated_at)
    VALUES(?,?,?,1,1000000,0,'CNY',datetime('now'),datetime('now'))`).run(mobile, bcrypt.hashSync(password, 10), nickname);
  return { id: Number(info.lastInsertRowid), mobile, password, nickname };
}
function insertBox(name) {
  return Number(db.prepare(`INSERT INTO blind_box(name,price,status,box_type,tower_play_mode,total_box_count,created_at,updated_at)
    VALUES(?,0,1,'pt',1,3,datetime('now'),datetime('now'))`).run(name).lastInsertRowid);
}
function insertGoods(boxId, name, stock) {
  return Number(db.prepare(`INSERT INTO blind_box_goods(box_id,goods_name,goods_image,image,goods_level,rate,probability,stock,prize_value,row_type,status,created_at)
    VALUES(?,?,?,?, 'R18', 100, 100, ?, 1000, 'prize', 1, datetime('now'))`).run(boxId, name, '', '', stock).lastInsertRowid);
}
function insertLevels(boxId, goodsId, qty, threshold = 1) {
  const insert = db.prepare(`INSERT INTO tower_level(box_id,blind_box_id,level_no,prob_up,prob_same,prob_down,reward_type,reward_id,reward_qty,consecutive_up_bonus,consecutive_up_threshold,drop_safety_enabled,drop_safety_count,hidden_prize_goods_id,created_at)
    VALUES(?,?,?,100,0,0,'goods',?,?,0,?,0,0,0,datetime('now'))`);
  for (const levelNo of [1, 2, 3]) insert.run(boxId, boxId, levelNo, goodsId, qty, threshold);
}
function initProgress(memberId, boxId, level = 1) {
  db.prepare(`INSERT INTO tower_member_progress(member_id,box_id,current_level,best_level,challenge_count,consecutive_up,consecutive_down,total_wins,total_losses,last_result,updated_at)
    VALUES(?,?,?,?,0,0,0,0,0,NULL,datetime('now'))`).run(memberId, boxId, level, level);
}

const actors = [
  insertMember(`18${suffix.slice(0, 9)}`, `${runTag} owner`),
  insertMember(`19${suffix.slice(0, 9)}`, `${runTag} receiver`),
];
const boxes = {
  qty3: { id: insertBox(`${runTag} qty3`), goods: 0, stock: 5, qty: 3 },
  qty1: { id: insertBox(`${runTag} qty1`), goods: 0, stock: 5, qty: 1 },
  infinite: { id: insertBox(`${runTag} infinite`), goods: 0, stock: -1, qty: 3 },
  insufficient: { id: insertBox(`${runTag} insufficient`), goods: 0, stock: 2, qty: 3 },
  missing: { id: insertBox(`${runTag} missing`), goods: 0, stock: 5, qty: 3 },
  invalid: { id: insertBox(`${runTag} invalid`), goods: 0, stock: 5, qty: 0 },
  top: { id: insertBox(`${runTag} top`), goods: 0, stock: 5, qty: 3 },
};
for (const [key, box] of Object.entries(boxes)) {
  if (key === 'missing') {
    insertLevels(box.id, 999999, box.qty);
  } else if (key === 'invalid') {
    insertLevels(box.id, 0, box.qty);
  } else {
    box.goods = insertGoods(box.id, `${runTag} ${key}`, box.stock);
    insertLevels(box.id, box.goods, box.qty);
  }
}
initProgress(actors[0].id, boxes.top.id, 3);
initProgress(actors[0].id, boxes.qty3.id);
initProgress(actors[0].id, boxes.qty1.id);
initProgress(actors[0].id, boxes.infinite.id);
initProgress(actors[0].id, boxes.insufficient.id);
initProgress(actors[0].id, boxes.missing.id);
initProgress(actors[0].id, boxes.invalid.id);

const fixture = { run_tag: runTag, boxes, actors, created_at: new Date().toISOString() };
fs.writeFileSync(path.join(evidenceDir, 'p0-01-fixture.json'), JSON.stringify(fixture, null, 2));
console.log(JSON.stringify(fixture, null, 2));
