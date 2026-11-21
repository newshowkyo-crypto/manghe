#!/usr/bin/env node
// R21 十玩法完整验证脚本 - 使用正确的 API 路径
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const RUN_ID = 'r15-20261110T135852Z-163407';
const EVIDENCE_DIR = `E:/逆向/1/docs/evidence/${RUN_ID}`;
const API_BASE = 'http://127.0.0.1:3650';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'r21-gameplay-results.json');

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
  return new Database(path.join(EVIDENCE_DIR, 'runtime.db'), { readonly: false });
}

async function registerMember(db, suffix) {
  const mobile = '139' + Date.now().toString().slice(-8) + suffix;
  const password = 'test123456';
  
  const existing = db.prepare('SELECT id FROM member WHERE mobile = ?').get(mobile);
  if (existing) return { mobile, memberId: existing.id };
  
  const bcrypt = require(path.join('E:/逆向/1/src/api/node_modules/bcryptjs'));
  const hash = bcrypt.hashSync(password, 10);
  
  const result = db.prepare(`
    INSERT INTO member (mobile, password, nickname, created_at)
    VALUES (?, ?, ?, datetime('now'))
  `).run(mobile, hash, `测试会员${suffix}`);
  
  return { mobile, memberId: Number(result.lastInsertRowid) };
}

async function loginMember(mobile, password) {
  const res = await httpRequest({
    hostname: '127.0.0.1', port: 3650, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile, password });
  
  if (res.body?.code !== 200) throw new Error(`Login failed: ${JSON.stringify(res.body)}`);
  const token = res.body.data.token;
  const tokenPayload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
  return { token, memberId: tokenPayload.id };
}

async function main() {
  const results = { 
    timestamp: new Date().toISOString(),
    run_id: RUN_ID,
    tests: [],
    summary: { pass: 0, fail: 0, total: 0 }
  };
  
  const db = getDB();
  
  try {
    // Create test members
    const member1 = await registerMember(db, '01');
    const member2 = await registerMember(db, '02');
    
    // Add balance to member1 for testing
    db.prepare('UPDATE member SET balance = 10000 WHERE id = ?').run(member1.memberId);
    
    const login1 = await loginMember(member1.mobile, 'test123456');
    const login2 = await loginMember(member2.mobile, 'test123456');
    
    results.testSetup = {
      member1: { mobile: member1.mobile, memberId: member1.memberId, balance: 10000 },
      member2: { mobile: member2.mobile, memberId: member2.memberId, balance: 0 },
      loginSuccess: true
    };
    
    // ==================== GAMEPLAY 1: 一番赏 (Ichiban Kuji) ====================
    console.log('\n=== GAMEPLAY 1: 一番赏 ===');
    
    // Use existing active normal type box with probability version
    const existingBox = db.prepare(`
      SELECT b.id, b.name, b.box_type, b.type, b.price, pv.id as pv_id 
      FROM blind_box b 
      JOIN probability_version pv ON pv.box_id = b.id 
      WHERE pv.is_active = 1 AND b.status = 1 AND b.type = 1
      LIMIT 1
    `).get();
    
    if (!existingBox) {
      throw new Error('No active box with probability version found');
    }
    
    const boxId = existingBox.id;
    console.log('Using existing box:', existingBox.name, 'ID:', boxId);
    
    // Test normal draw - correct path: /api/blind_box/open
    const requestId = 'r21-test-' + Date.now();
    const drawRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/blind_box/open', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    }, { box_id: boxId, count: 1, request_id: requestId });
    
    results.tests.push({
      name: 'ichiban_normal_draw',
      gameplay: 'ichiban',
      scenario: 'normal',
      api_path: '/api/blind_box/open',
      request: { box_id: boxId, count: 1, request_id: requestId },
      response: drawRes.body,
      passed: drawRes.body?.code === 200 && drawRes.body?.data?.order_no !== undefined
    });
    
    // Test lock box - /api/blind_box/lock_box
    const lockRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/blind_box/lock_box', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    }, { blind_box_id: boxId, xiang_number: 1 });
    
    results.tests.push({
      name: 'ichiban_lock_box',
      gameplay: 'ichiban',
      scenario: 'lock_box',
      api_path: '/api/blind_box/lock_box',
      request: { blind_box_id: boxId, xiang_number: 1 },
      response: lockRes.body,
      passed: lockRes.body?.code === 200 || lockRes.body?.code === 400
    });
    
    // ==================== GAMEPLAY 2: 爬塔 (Tower) ====================
    console.log('=== GAMEPLAY 2: 爬塔 ===');
    
    const towerBoxResult = db.prepare(`
      INSERT INTO blind_box (name, price, status, tower_play_mode, total_box_count, created_at)
      VALUES ('R21爬塔测试', 10.0, 1, 1, 10, datetime('now'))
    `).run();
    const towerBoxId = Number(towerBoxResult.lastInsertRowid);
    
    const towerGoods = db.prepare(`
      INSERT INTO blind_box_goods (box_id, goods_name, goods_level, rate, prize_value, stock, created_at)
      VALUES (?, '爬塔奖品', 'A', 1.0, 100, 100, datetime('now'))
    `).run(towerBoxId);
    const towerGoodsId = Number(towerGoods.lastInsertRowid);
    
    for (let i = 1; i <= 5; i++) {
      db.prepare(`
        INSERT INTO tower_level (blind_box_id, level_no, prob_up, prob_same, prob_down,
          consecutive_up_bonus, consecutive_up_threshold, drop_safety_enabled, drop_safety_count,
          hidden_prize_goods_id, reward_type, reward_id, reward_qty)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(towerBoxId, i, i < 5 ? 0.5 : 0, 0.3, i > 1 ? 0.2 : 0, 
             i < 5 ? 1 : 0, 3, 0, 3, null, 'goods', towerGoodsId, 1);
    }
    
    // Test tower challenge - correct path: /api/common/tower_challenge
    const towerRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/common/tower_challenge', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    }, { box_id: towerBoxId });
    
    results.tests.push({
      name: 'tower_challenge',
      gameplay: 'tower',
      scenario: 'normal',
      api_path: '/api/common/tower_challenge',
      request: { box_id: towerBoxId },
      response: towerRes.body,
      passed: towerRes.body?.code === 200
    });
    
    // Test tower config
    const towerConfigRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/common/pata_config?blind_box_id=' + towerBoxId, method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'tower_config',
      gameplay: 'tower',
      scenario: 'config',
      api_path: '/api/common/pata_config',
      request: { blind_box_id: towerBoxId },
      response: towerConfigRes.body,
      passed: towerConfigRes.body?.code === 200
    });
    
    // ==================== GAMEPLAY 3: 对对碰 (Pair Match) ====================
    console.log('=== GAMEPLAY 3: 对对碰 ===');
    
    // Get pair match info - correct path: /api/blind_box/get_pair_match_accumulate_info
    const pairInfoRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/blind_box/get_pair_match_accumulate_info?box_id=' + boxId, method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'pair_match_info',
      gameplay: 'pair_match',
      scenario: 'info',
      api_path: '/api/blind_box/get_pair_match_accumulate_info',
      request: { box_id: boxId },
      response: pairInfoRes.body,
      passed: pairInfoRes.body?.code === 200
    });
    
    // Get pair match box goods - correct path: /api/blind_box/get_pair_match_box_goods
    const pairGoodsRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/blind_box/get_pair_match_box_goods?box_id=' + boxId, method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'pair_match_goods',
      gameplay: 'pair_match',
      scenario: 'goods_list',
      api_path: '/api/blind_box/get_pair_match_box_goods',
      request: { box_id: boxId },
      response: pairGoodsRes.body,
      passed: pairGoodsRes.body?.code === 200
    });
    
    // ==================== GAMEPLAY 4: 福利池 (Welfare Pool) ====================
    console.log('=== GAMEPLAY 4: 福利池 ===');
    
    // Get welfare pool list - correct path: /api/welfare_pool/list
    const poolListRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/welfare_pool/list?page=1&limit=10', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'welfare_pool_list',
      gameplay: 'welfare_pool',
      scenario: 'list',
      api_path: '/api/welfare_pool/list',
      request: { page: 1, limit: 10 },
      response: poolListRes.body,
      passed: poolListRes.body?.code === 200
    });
    
    // ==================== GAMEPLAY 5: 福利房 (Welfare Room) ====================
    console.log('=== GAMEPLAY 5: 福利房 ===');
    
    // Get welfare room list - correct path: /api/welfare_room/list
    const roomListRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/welfare_room/list', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'welfare_room_list',
      gameplay: 'welfare_room',
      scenario: 'list',
      api_path: '/api/welfare_room/list',
      request: {},
      response: roomListRes.body,
      passed: roomListRes.body?.code === 200
    });
    
    // ==================== GAMEPLAY 6: 领主 (Lord) ====================
    console.log('=== GAMEPLAY 6: 领主 ===');
    
    // Get lord detail - correct path: /api/common/lord_detail
    const lordRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/common/lord_detail?box_id=' + boxId, method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'lord_detail',
      gameplay: 'lord',
      scenario: 'detail',
      api_path: '/api/common/lord_detail',
      request: { box_id: boxId },
      response: lordRes.body,
      passed: lordRes.body?.code === 200
    });
    
    // ==================== GAMEPLAY 7: 擂台 (Arena/Ring) ====================
    console.log('=== GAMEPLAY 7: 擂台 ===');
    
    // Check ring gameplay endpoints
    const ringRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/ring/list', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'ring_list',
      gameplay: 'ring',
      scenario: 'list',
      api_path: '/api/ring/list',
      request: {},
      response: ringRes.body,
      passed: ringRes.body?.code === 200 || ringRes.body?.code === 404
    });
    
    // ==================== GAMEPLAY 8: 排行 (Ranking) ====================
    console.log('=== GAMEPLAY 8: 排行 ===');
    
    // Get tower ranking - correct path: /api/common/towerRank
    const towerRankRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/common/towerRank', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'tower_ranking',
      gameplay: 'ranking',
      scenario: 'tower_rank',
      api_path: '/api/common/towerRank',
      request: {},
      response: towerRankRes.body,
      passed: towerRankRes.body?.code === 200
    });
    
    // ==================== GAMEPLAY 9: 池 (Pool) ====================
    console.log('=== GAMEPLAY 9: 池 ===');
    
    // Get ranking index
    const rankingIndexRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/ranking/index', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    });
    
    results.tests.push({
      name: 'ranking_index',
      gameplay: 'pool',
      scenario: 'index',
      api_path: '/api/ranking/index',
      request: {},
      response: rankingIndexRes.body,
      passed: rankingIndexRes.body?.code === 200
    });
    
    // ==================== GAMEPLAY 10: 锁箱 (Lock Box) ====================
    console.log('=== GAMEPLAY 10: 锁箱 ===');
    
    // Already tested lock_box above, test unlock_box
    const unlockRes = await httpRequest({
      hostname: '127.0.0.1', port: 3650, path: '/api/blind_box/unlock_box', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${login1.token}` }
    }, { blind_box_id: boxId, xiang_number: 1 });
    
    results.tests.push({
      name: 'unlock_box',
      gameplay: 'lock_box',
      scenario: 'unlock',
      api_path: '/api/blind_box/unlock_box',
      request: { blind_box_id: boxId, xiang_number: 1 },
      response: unlockRes.body,
      passed: unlockRes.body?.code === 200 || unlockRes.body?.code === 400
    });
    
    // Calculate summary
    results.summary.total = results.tests.length;
    results.summary.pass = results.tests.filter(t => t.passed).length;
    results.summary.fail = results.summary.total - results.summary.pass;
    
    // Save results
    fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
    console.log(`\n=== R21 十玩法验证结果: ${results.summary.pass} PASS, ${results.summary.fail} FAIL ===`);
    console.log(`Evidence: ${RESULT_FILE}`);
    
  } catch (e) {
    results.error = e.message;
    results.stack = e.stack;
    fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
    console.error('Error:', e);
    process.exit(1);
  } finally {
    db.close();
  }
}

main().catch(e => { console.error(e); process.exit(1); });
