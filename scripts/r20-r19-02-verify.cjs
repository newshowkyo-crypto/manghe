#!/usr/bin/env node
// R20 R19-02: goods 守恒与十玩法规则验证
// 验证 goods 3发3扣、旧配置 consecutive_up_bonus 拒绝
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = 'E:/逆向/1/docs/evidence/r15-20261110T130257Z-9be28d';
const API_BASE = 'http://127.0.0.1:3670';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'r19-02-results.json');

function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function getDB() {
  const Database = require('E:/逆向/1/src/api/node_modules/better-sqlite3');
  return new Database(path.join(EVIDENCE_DIR, 'runtime.db'));
}

async function main() {
  const results = { timestamp: new Date().toISOString(), assertions: [] };
  let pass = 0, fail = 0;

  const db = getDB();

  // 1. 创建测试会员
  const mobile = '139' + Date.now().toString().slice(-8);
  const password = 'test123456';
  await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/auth/register', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile, password });

  const loginRes = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile, password });
  const token = loginRes.body?.data?.token;
  const tokenPayload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
  const memberId = tokenPayload.id;

  // 2. 创建测试盲盒和商品（库存5，配置 reward_type=goods, reward_qty=3）
  const boxInfo = db.prepare(`
    INSERT INTO blind_box (name, price, status, tower_play_mode, total_box_count, created_at)
    VALUES ('R19-02测试盲盒', 10.0, 1, 1, 10, datetime('now'))
  `).run();
  const boxId = Number(boxInfo.lastInsertRowid);

  const goodsInfo = db.prepare(`
    INSERT INTO blind_box_goods (box_id, goods_name, goods_image, goods_level, rate, prize_value, stock, created_at)
    VALUES (?, '测试商品A', null, 'A', 1.0, 100, 5, datetime('now'))
  `).run(boxId);
  const goodsId = Number(goodsInfo.lastInsertRowid);

  // 创建爬塔层级配置：prob_up=1.0 确保升层，consecutive_up_threshold=1 确保首次触发连升
  db.prepare(`
    INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down,
      consecutive_up_bonus, consecutive_up_threshold, drop_safety_enabled, drop_safety_count,
      hidden_prize_goods_id, reward_type, reward_id, reward_qty)
    VALUES (?, 1, 1.0, 0.0, 0.0, 1, 1, 0, 3, NULL, 'goods', ?, 3)
  `).run(boxId, goodsId);

  db.prepare(`
    INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down,
      consecutive_up_bonus, consecutive_up_threshold, drop_safety_enabled, drop_safety_count,
      hidden_prize_goods_id, reward_type, reward_id, reward_qty)
    VALUES (?, 2, 0.0, 1.0, 0.0, 0, 3, 0, 3, NULL, NULL, NULL, NULL)
  `).run(boxId);

  const stockBefore = db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(goodsId).stock;
  const prizeCountBefore = db.prepare('SELECT COUNT(*) as c FROM prize_record WHERE member_id=?').get(memberId).c;

  // 3. 执行爬塔挑战（应升层并触发连升奖励）
  const challengeRes = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/common/tower_challenge', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
  }, { box_id: boxId });

  const stockAfter = db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(goodsId).stock;
  const prizeCountAfter = db.prepare('SELECT COUNT(*) as c FROM prize_record WHERE member_id=?').get(memberId).c;
  const prizeRows = db.prepare('SELECT * FROM prize_record WHERE member_id=? AND box_id=? ORDER BY id DESC LIMIT 5').all(memberId, boxId);

  results.goodsTest = {
    stockBefore,
    stockAfter,
    stockConsumed: stockBefore - stockAfter,
    prizeCountBefore,
    prizeCountAfter,
    prizeCreated: prizeCountAfter - prizeCountBefore,
    challengeResult: challengeRes.body?.data?.result,
    rewardType: challengeRes.body?.data?.reward_type,
    rewards: challengeRes.body?.data?.rewards,
    passed: stockBefore - stockAfter === 3 && prizeCountAfter - prizeCountBefore === 3,
  };

  if (results.goodsTest.passed) pass++; else fail++;

  // 4. 测试旧配置 consecutive_up_bonus 应被拒绝
  // 创建第二个盲盒，配置 reward_type=consecutive_up_bonus（旧枚举）
  const box2Info = db.prepare(`
    INSERT INTO blind_box (name, price, status, tower_play_mode, total_box_count, created_at)
    VALUES ('R19-02旧配置测试', 10.0, 1, 1, 10, datetime('now'))
  `).run();
  const box2Id = Number(box2Info.lastInsertRowid);

  const goods2Info = db.prepare(`
    INSERT INTO blind_box_goods (box_id, goods_name, goods_image, goods_level, rate, prize_value, stock, created_at)
    VALUES (?, '测试商品B', null, 'A', 1.0, 100, 5, datetime('now'))
  `).run(box2Id);
  const goods2Id = Number(goods2Info.lastInsertRowid);

  db.prepare(`
    INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down,
      consecutive_up_bonus, consecutive_up_threshold, drop_safety_enabled, drop_safety_count,
      hidden_prize_goods_id, reward_type, reward_id, reward_qty)
    VALUES (?, 1, 1.0, 0.0, 0.0, 1, 1, 0, 3, NULL, 'consecutive_up_bonus', ?, 3)
  `).run(box2Id, goods2Id);

  db.prepare(`
    INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down,
      consecutive_up_bonus, consecutive_up_threshold, drop_safety_enabled, drop_safety_count,
      hidden_prize_goods_id, reward_type, reward_id, reward_qty)
    VALUES (?, 2, 0.0, 1.0, 0.0, 0, 3, 0, 3, NULL, NULL, NULL, NULL)
  `).run(box2Id);

  const stock2Before = db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(goods2Id).stock;
  const prize2CountBefore = db.prepare('SELECT COUNT(*) as c FROM prize_record WHERE member_id=?').get(memberId).c;

  const challenge2Res = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/common/tower_challenge', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
  }, { box_id: box2Id });

  const stock2After = db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(goods2Id).stock;
  const prize2CountAfter = db.prepare('SELECT COUNT(*) as c FROM prize_record WHERE member_id=?').get(memberId).c;

  results.oldConfigTest = {
    stockBefore: stock2Before,
    stockAfter: stock2After,
    prizeCountBefore: prize2CountBefore,
    prizeCountAfter: prize2CountAfter,
    challengeCode: challenge2Res.body?.code,
    challengeMsg: challenge2Res.body?.msg,
    passed: challenge2Res.body?.code !== 200 && stock2Before === stock2After && prize2CountBefore === prize2CountAfter,
  };

  if (results.oldConfigTest.passed) pass++; else fail++;

  // 5. 验证未识别 reward_type 被拒绝
  const box3Info = db.prepare(`
    INSERT INTO blind_box (name, price, status, tower_play_mode, total_box_count, created_at)
    VALUES ('R19-02未知类型测试', 10.0, 1, 1, 10, datetime('now'))
  `).run();
  const box3Id = Number(box3Info.lastInsertRowid);

  const goods3Info = db.prepare(`
    INSERT INTO blind_box_goods (box_id, goods_name, goods_image, goods_level, rate, prize_value, stock, created_at)
    VALUES (?, '测试商品C', null, 'A', 1.0, 100, 5, datetime('now'))
  `).run(box3Id);
  const goods3Id = Number(goods3Info.lastInsertRowid);

  db.prepare(`
    INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down,
      consecutive_up_bonus, consecutive_up_threshold, drop_safety_enabled, drop_safety_count,
      hidden_prize_goods_id, reward_type, reward_id, reward_qty)
    VALUES (?, 1, 1.0, 0.0, 0.0, 1, 1, 0, 3, NULL, 'unknown_type', ?, 3)
  `).run(box3Id, goods3Id);

  db.prepare(`
    INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down,
      consecutive_up_bonus, consecutive_up_threshold, drop_safety_enabled, drop_safety_count,
      hidden_prize_goods_id, reward_type, reward_id, reward_qty)
    VALUES (?, 2, 0.0, 1.0, 0.0, 0, 3, 0, 3, NULL, NULL, NULL, NULL)
  `).run(box3Id);

  const stock3Before = db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(goods3Id).stock;

  const challenge3Res = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/common/tower_challenge', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
  }, { box_id: box3Id });

  const stock3After = db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(goods3Id).stock;

  results.unknownTypeTest = {
    stockBefore: stock3Before,
    stockAfter: stock3After,
    challengeCode: challenge3Res.body?.code,
    challengeMsg: challenge3Res.body?.msg,
    passed: challenge3Res.body?.code !== 200 && stock3Before === stock3After,
  };

  if (results.unknownTypeTest.passed) pass++; else fail++;

  // 清理
  db.close();

  results.summary = { pass, fail, total: pass + fail };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
  console.log(`\n=== R19-02 结果: ${pass} PASS, ${fail} FAIL ===`);
  console.log(`Evidence: ${RESULT_FILE}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
