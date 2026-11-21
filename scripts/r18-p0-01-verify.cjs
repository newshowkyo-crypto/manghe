#!/usr/bin/env node
// Verify R17-P0-01 through real HTTP against this run's isolated DB.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('../src/api/node_modules/better-sqlite3');

const evidenceDir = process.argv[2];
const apiBase = process.argv[3] || 'http://127.0.0.1:3950';
const fixture = JSON.parse(fs.readFileSync(path.join(evidenceDir, 'p0-01-fixture.json'), 'utf8'));
const owner = fixture.actors[0];
const dbPath = path.join(evidenceDir, 'runtime.db');

function open(readonly = true) { return new Database(dbPath, { readonly }); }
function snapshot(db, box, goodsId) {
  const row = db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(goodsId);
  return {
    stock: row ? row.stock : null,
    prizes: db.prepare('SELECT COUNT(*) c FROM prize_record WHERE member_id=? AND box_id=?').get(owner.id, box.id).c,
    rewardEvents: db.prepare('SELECT COUNT(*) c FROM tower_reward_record WHERE member_id=? AND box_id=?').get(owner.id, box.id).c,
    rewardQtySum: db.prepare('SELECT COALESCE(SUM(reward_qty),0) s FROM tower_reward_record WHERE member_id=? AND box_id=?').get(owner.id, box.id).s,
    progress: db.prepare('SELECT current_level,consecutive_up,challenge_count FROM tower_member_progress WHERE member_id=? AND box_id=?').get(owner.id, box.id),
  };
}
async function request(method, url, body, token) {
  const res = await fetch(apiBase + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, body: json };
}
function assert(name, condition, detail) {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` :: ${JSON.stringify(detail)}` : ''}`);
  if (!condition) process.exitCode = 1;
}
function checkReplay(db, box, goodsId, token, requestId, first, label) {
  return request('POST', '/api/common/tower_challenge', { box_id: box.id, request_id: requestId }, token).then(replay => {
    const after = snapshot(db, box, goodsId);
    assert(`${label} replay returns first result`, replay.body?.code === 200 && replay.body?.data?.result === first.body?.data?.result, replay.body);
    assert(`${label} replay writes nothing`, after.prizes === snapshot(db, box, goodsId).prizes && after.rewardEvents === first.rewardEvents && after.stock === first.stock, after);
    return after;
  });
}
(async () => {
  const db = open(true);
  const login = await request('POST', '/api/login/account_login', { account: owner.mobile, password: owner.password });
  assert('owner login', login.body?.code === 200 && !!login.body?.data?.token, login.body);
  const token = login.body?.data?.token;

  // qty3: stock 5->2, 3 prize rows, one reward event with qty 3
  const qty3 = fixture.boxes.qty3;
  const before3 = snapshot(db, qty3, qty3.goods);
  const req3 = `r18-p0-01-qty3-${crypto.randomUUID()}`;
  const r3 = await request('POST', '/api/common/tower_challenge', { box_id: qty3.id, request_id: req3 }, token);
  const after3 = snapshot(db, qty3, qty3.goods);
  assert('qty3 challenge', r3.body?.code === 200 && r3.body?.data?.reward_qty === 3, r3.body);
  assert('qty3 stock 5->2', before3.stock === 5 && after3.stock === 2, { before3, after3 });
  assert('qty3 prize rows +3', after3.prizes - before3.prizes === 3, { before3, after3 });
  assert('qty3 reward event qty 3', after3.rewardEvents - before3.rewardEvents === 1 && after3.rewardQtySum - before3.rewardQtySum === 3, { before3, after3 });
  await checkReplay(db, qty3, qty3.goods, token, req3, { ...r3, ...after3 }, 'qty3');

  // qty1: one unit, stock 5->4
  const qty1 = fixture.boxes.qty1;
  const before1 = snapshot(db, qty1, qty1.goods);
  const r1 = await request('POST', '/api/common/tower_challenge', { box_id: qty1.id, request_id: `r18-p0-01-qty1-${crypto.randomUUID()}` }, token);
  const after1 = snapshot(db, qty1, qty1.goods);
  assert('qty1 challenge', r1.body?.code === 200 && r1.body?.data?.reward_qty === 1, r1.body);
  assert('qty1 stock 5->4', before1.stock === 5 && after1.stock === 4, { before1, after1 });
  assert('qty1 prize rows +1', after1.prizes - before1.prizes === 1, { before1, after1 });

  // infinite stock stays -1 and still issues 3
  const inf = fixture.boxes.infinite;
  const beforeInf = snapshot(db, inf, inf.goods);
  const rInf = await request('POST', '/api/common/tower_challenge', { box_id: inf.id, request_id: `r18-p0-01-inf-${crypto.randomUUID()}` }, token);
  const afterInf = snapshot(db, inf, inf.goods);
  assert('infinite stock stays -1', beforeInf.stock === -1 && afterInf.stock === -1, { beforeInf, afterInf });
  assert('infinite prize rows +3', afterInf.prizes - beforeInf.prizes === 3, { beforeInf, afterInf });

  // insufficient stock rolls back everything
  const insuff = fixture.boxes.insufficient;
  const beforeIns = snapshot(db, insuff, insuff.goods);
  const rIns = await request('POST', '/api/common/tower_challenge', { box_id: insuff.id, request_id: `r18-p0-01-ins-${crypto.randomUUID()}` }, token);
  const afterIns = snapshot(db, insuff, insuff.goods);
  assert('insufficient stock rejected', rIns.body?.code !== 200, rIns.body);
  assert('insufficient stock rollback', afterIns.stock === beforeIns.stock && afterIns.prizes === beforeIns.prizes && afterIns.rewardEvents === beforeIns.rewardEvents && afterIns.progress.challenge_count === beforeIns.progress.challenge_count, { beforeIns, afterIns });

  // missing goods rolls back
  const missing = fixture.boxes.missing;
  const beforeMiss = snapshot(db, missing, 0);
  const rMiss = await request('POST', '/api/common/tower_challenge', { box_id: missing.id, request_id: `r18-p0-01-miss-${crypto.randomUUID()}` }, token);
  const afterMiss = snapshot(db, missing, 0);
  assert('missing goods rejected', rMiss.body?.code !== 200, rMiss.body);
  assert('missing goods rollback', afterMiss.rewardEvents === beforeMiss.rewardEvents && afterMiss.progress.challenge_count === beforeMiss.progress.challenge_count, { beforeMiss, afterMiss });

  // invalid qty rejected
  const invalid = fixture.boxes.invalid;
  const beforeInv = snapshot(db, invalid, 0);
  const rInv = await request('POST', '/api/common/tower_challenge', { box_id: invalid.id, request_id: `r18-p0-01-inv-${crypto.randomUUID()}` }, token);
  const afterInv = snapshot(db, invalid, 0);
  assert('invalid qty rejected', rInv.body?.code !== 200, rInv.body);
  assert('invalid qty rollback', afterInv.rewardEvents === beforeInv.rewardEvents && afterInv.progress.challenge_count === beforeInv.progress.challenge_count, { beforeInv, afterInv });

  // changed request id semantics: same id different box -> 409
  const changed = await request('POST', '/api/common/tower_challenge', { box_id: qty1.id, request_id: req3 }, token);
  assert('same request_id different body rejected', changed.body?.code === 409, changed.body);

  // top level: dedicated fixture at level 3 must not reissue
  const topBox = fixture.boxes.top;
  const topBefore = snapshot(db, topBox, topBox.goods);
  const top = await request('POST', '/api/common/tower_challenge', { box_id: topBox.id, request_id: `r18-p0-01-top-${crypto.randomUUID()}` }, token);
  const topAfter = snapshot(db, topBox, topBox.goods);
  assert('top level no bonus reissue', top.body?.code === 200 && top.body?.data?.consecutive_bonus_triggered === false && topAfter.rewardEvents === topBefore.rewardEvents && topAfter.prizes === topBefore.prizes, { top: top.body, topBefore, topAfter });

  db.close();
  console.log(JSON.stringify({ fixture: { boxes: fixture.boxes, owner_id: owner.id }, qty3: { before3, after3 }, qty1: { before1, after1 }, infinite: { beforeInf, afterInf }, insufficient: { beforeIns, afterIns }, missing: { beforeMiss, afterMiss }, invalid: { beforeInv, afterInv }, top }, null, 2));
})();
