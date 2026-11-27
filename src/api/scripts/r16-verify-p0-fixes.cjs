#!/usr/bin/env node
/**
 * R16 P0 修复验证：R16-01/02/03/04
 * 在活跃 run 上真实验证四个反例已修复。
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const RUN = { database: require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH), run_id: process.env.RUN_ID || 'adhoc' }; // G-90：CURRENT_RUN.json 已不在仓库，改为显式环境变量
const DB_PATH = RUN.database;
const RUN_ID = RUN.run_id;
const API_PORT = RUN.ports.api;
const IDENTITY = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../docs/evidence', RUN_ID, 'r16-run-identity.json'), 'utf8'));

const Database = require('better-sqlite3');

let pass = 0, fail = 0;
const results = [];
function check(name, cond, detail = '') {
  const ok = !!cond;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`);
  results.push({ name, status: ok ? 'PASS' : 'FAIL', detail });
  if (ok) pass++; else fail++;
}

function req(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({
      hostname: '127.0.0.1', port: API_PORT, path: urlPath, method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    }, (res) => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); }
        catch { resolve({ status: res.statusCode, body: buf }); }
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

async function login(mobile, password) {
  const r = await req('POST', '/api/auth/login', { mobile, password });
  return r.body?.data?.token;
}

async function main() {
  console.log('========== R16 P0 修复验证 ==========');
  console.log(`run=${RUN_ID} db=${DB_PATH} api=${API_PORT}`);

  const db = new Database(DB_PATH);

  // 重置测试数据
  const alphaId = IDENTITY.members.r16_alpha;
  const betaId = IDENTITY.members.r16_beta;
  const gammaId = IDENTITY.members.r16_gamma;
  const deltaId = IDENTITY.members.r16_delta;

  // 清空测试会员相关数据
  db.prepare('DELETE FROM blind_box_order WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM money_log WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM idempotency_log WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM prize_record WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM welfare_pool_participant WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM welfare_pool_event WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM tower_member_progress WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM tower_event WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM tower_reward_record WHERE member_id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);
  db.prepare('DELETE FROM blind_box_xiang WHERE blind_box_id=115').run();
  db.prepare('UPDATE member SET balance=10000000 WHERE id IN (?,?,?,?)').run(alphaId, betaId, gammaId, deltaId);

  // 重置 box 115 xiang
  db.prepare('DELETE FROM blind_box_xiang WHERE blind_box_id=115').run();
  for (let i = 1; i <= 10; i++) {
    db.prepare('INSERT INTO blind_box_xiang(blind_box_id,xiang_number,status) VALUES(115,?,0)').run(i);
  }

  // 重置 tower box 113/114 配置（2 层，prob_up=100）
  db.prepare('DELETE FROM tower_level WHERE blind_box_id IN (113,114)').run();
  db.prepare('INSERT INTO tower_level(blind_box_id,level_no,prob_up,prob_same,prob_down,reward_type,reward_id,reward_qty,consecutive_up_threshold,hidden_prize_goods_id) VALUES(113,1,100,0,0,\'integral\',1,50,1,1)').run();
  db.prepare('INSERT INTO tower_level(blind_box_id,level_no,prob_up,prob_same,prob_down,reward_type,reward_id,reward_qty,consecutive_up_threshold,hidden_prize_goods_id) VALUES(113,2,100,0,0,\'integral\',1,50,1,1)').run();
  db.prepare('INSERT INTO tower_level(blind_box_id,level_no,prob_up,prob_same,prob_down,reward_type,reward_id,reward_qty,consecutive_up_threshold,hidden_prize_goods_id) VALUES(114,1,100,0,0,\'integral\',1,50,1,1)').run();
  db.prepare('INSERT INTO tower_level(blind_box_id,level_no,prob_up,prob_same,prob_down,reward_type,reward_id,reward_qty,consecutive_up_threshold,hidden_prize_goods_id) VALUES(114,2,100,0,0,\'integral\',1,50,1,1)').run();

  // 重置 welfare pool 26（box 118 无库存候选）和 27（box 120 有库存）
  db.prepare('DELETE FROM welfare_pool_participant').run();
  db.prepare('DELETE FROM welfare_pool_event').run();
  db.prepare('DELETE FROM welfare_pool WHERE id IN (26,27)').run();
  db.prepare('DELETE FROM blind_box_goods WHERE box_id IN (118,120)').run();
  db.prepare('INSERT INTO blind_box_goods(box_id,goods_name,stock,status,rate) VALUES(118,\'R16 no candidate\',0,1,100)').run();
  db.prepare('INSERT INTO blind_box_goods(box_id,goods_name,stock,status,rate) VALUES(120,\'R16 stocked\',10,1,100)').run();
  db.prepare('INSERT INTO welfare_pool(id,name,threshold,current_val,status,box_id,daily_consumption) VALUES(26,\'R16 no candidate\',0,0,1,118,10)').run();
  db.prepare('INSERT INTO welfare_pool(id,name,threshold,current_val,status,box_id,daily_consumption) VALUES(27,\'R16 stocked\',0,0,1,120,10)').run();
  db.prepare('UPDATE blind_box SET total_box_count=10 WHERE id IN (118,120)').run();

  db.close();

  const alphaToken = await login('1390000e47c', 'R16alpha!');
  const betaToken = await login('1390001e47c', 'R16beta!');
  const gammaToken = await login('1390002e47c', 'R16gamma!');
  const deltaToken = await login('1390003e47c', 'R16delta!');

  check('登录 alpha', !!alphaToken);
  check('登录 beta', !!betaToken);
  check('登录 gamma', !!gammaToken);
  check('登录 delta', !!deltaToken);

  // ==================== R16-01: yfs 锁箱绕过 ====================
  console.log('\n--- R16-01: yfs 锁箱绕过 ---');
  {
    // alpha 锁箱号 1
    const lock = await req('POST', '/api/blind_box/lock_box', { blind_box_id: 115, xiang_number: 1 }, alphaToken);
    check('alpha 锁箱 1', lock.body?.code === 200, `code=${lock.body?.code}`);

    // beta 省略 play_type 尝试购买箱号 1 → 应被拒绝（服务端 box 115 是 yfs）
    const bypass = await req('POST', '/api/blind_box/open', { box_id: 115, count: 1, xiang_number: 1, request_id: 'r16-bypass-' + Date.now() }, betaToken);
    check('beta 省略 play_type 购买被拒绝', bypass.body?.code === 409, `code=${bypass.body?.code} msg=${bypass.body?.msg}`);

    // beta 伪造 play_type=normal → 仍应被拒绝
    const fakeNormal = await req('POST', '/api/blind_box/open', { box_id: 115, count: 1, xiang_number: 1, play_type: 'normal', request_id: 'r16-fake-' + Date.now() }, betaToken);
    check('beta 伪造 play_type=normal 被拒绝', fakeNormal.body?.code === 409, `code=${fakeNormal.body?.code}`);

    // alpha 正确 play_type=yfs 购买 → 应成功
    const ok = await req('POST', '/api/blind_box/open', { box_id: 115, count: 1, xiang_number: 1, play_type: 'yfs', request_id: 'r16-ok-' + Date.now() }, alphaToken);
    check('alpha play_type=yfs 购买成功', ok.body?.code === 200, `code=${ok.body?.code}`);

    // 验证 beta 无扣款
    const db2 = new Database(DB_PATH, { readonly: true });
    const betaBal = db2.prepare('SELECT balance FROM member WHERE id=?').get(betaId).balance;
    const betaOrders = db2.prepare('SELECT COUNT(*) c FROM blind_box_order WHERE member_id=?').get(betaId).c;
    db2.close();
    check('beta 无扣款', betaBal === 10000000, `balance=${betaBal}`);
    check('beta 无订单', betaOrders === 0, `orders=${betaOrders}`);
  }

  // ==================== R16-02: 同 request_id 变 xiang_number ====================
  console.log('\n--- R16-02: 同 request_id 变 xiang_number ---');
  {
    // alpha 解锁箱号 1（已购买释放），锁箱号 2
    await req('POST', '/api/blind_box/unlock_box', { blind_box_id: 115, xiang_number: 1 }, alphaToken);
    const lock2 = await req('POST', '/api/blind_box/lock_box', { blind_box_id: 115, xiang_number: 2 }, alphaToken);
    check('alpha 锁箱 2', lock2.body?.code === 200, `code=${lock2.body?.code}`);

    const rid = 'r16-test-' + Date.now();
    const first = await req('POST', '/api/blind_box/open', { box_id: 115, count: 1, xiang_number: 2, play_type: 'yfs', request_id: rid }, alphaToken);
    check('首次购买箱号 2 成功', first.body?.code === 200, `code=${first.body?.code}`);

    // 同 request_id 变箱号 3 → 应 409
    const changed = await req('POST', '/api/blind_box/open', { box_id: 115, count: 1, xiang_number: 3, play_type: 'yfs', request_id: rid }, alphaToken);
    check('同 request_id 变箱号被拒绝', changed.body?.code === 409, `code=${changed.body?.code} msg=${changed.body?.msg}`);

    // 同 request_id 同参数重试 → 应返回同一订单
    const replay = await req('POST', '/api/blind_box/open', { box_id: 115, count: 1, xiang_number: 2, play_type: 'yfs', request_id: rid }, alphaToken);
    check('同 request_id 同参重试返回 200', replay.body?.code === 200, `code=${replay.body?.code}`);
    const sameOrder = first.body?.data?.order_no === replay.body?.data?.order_no;
    check('重试返回同一订单', sameOrder, `${first.body?.data?.order_no} vs ${replay.body?.data?.order_no}`);
  }

  // ==================== R16-03: tower 最高层边界 ====================
  console.log('\n--- R16-03: tower 最高层边界 ---');
  {
    // gamma 挑战 box 113，prob_up=100，配置最高 2 层
    const c1 = await req('POST', '/api/common/tower_challenge', { box_id: 113, request_id: 'r16-tower-' + Date.now() }, gammaToken);
    check('gamma 第一次挑战升层', c1.body?.code === 200 && c1.body?.data?.result === 'up', `code=${c1.body?.code} result=${c1.body?.data?.result}`);
    check('gamma 第一次到 2 层', c1.body?.data?.to_level === 2, `to_level=${c1.body?.data?.to_level}`);

    // 第二次挑战：已在最高层，应 max_reached，不升层
    const c2 = await req('POST', '/api/common/tower_challenge', { box_id: 113, request_id: 'r16-tower-' + Date.now() }, gammaToken);
    check('gamma 第二次挑战不升层', c2.body?.code === 200 && (c2.body?.data?.result === 'max_reached' || c2.body?.data?.to_level === 2), `code=${c2.body?.code} result=${c2.body?.data?.result} to_level=${c2.body?.data?.to_level}`);
    check('gamma 第二次仍在 2 层', c2.body?.data?.to_level === 2, `to_level=${c2.body?.data?.to_level}`);

    // 验证 DB 进度
    const db2 = new Database(DB_PATH, { readonly: true });
    const prog = db2.prepare('SELECT * FROM tower_member_progress WHERE member_id=? AND box_id=113').get(gammaId);
    db2.close();
    check('DB 进度最高 2 层', prog && prog.current_level === 2, `current_level=${prog?.current_level}`);
    check('DB best_level 2', prog && prog.best_level === 2, `best_level=${prog?.best_level}`);
  }

  // ==================== R16-04: welfare pool 无候选原子拒绝 ====================
  console.log('\n--- R16-04: welfare pool 无候选原子拒绝 ---');
  {
    // delta 参与 pool 26（无库存候选）→ 应 400，不创建参与记录
    const join26 = await req('POST', '/api/welfare_pool/join', { pool_id: 26, num: 1 }, deltaToken);
    check('pool 26 无候选参与被拒绝', join26.body?.code === 400, `code=${join26.body?.code} msg=${join26.body?.msg}`);

    const db2 = new Database(DB_PATH, { readonly: true });
    const part26 = db2.prepare('SELECT * FROM welfare_pool_participant WHERE pool_id=26 AND member_id=?').get(deltaId);
    const pool26 = db2.prepare('SELECT current_val FROM welfare_pool WHERE id=26').get();
    db2.close();
    check('pool 26 无参与记录', !part26, `participant=${JSON.stringify(part26)}`);
    check('pool 26 current_val 未变', pool26 && Number(pool26.current_val) === 0, `current_val=${pool26?.current_val}`);

    // delta 参与 pool 27（有库存候选）→ 应成功，status=1
    const join27 = await req('POST', '/api/welfare_pool/join', { pool_id: 27, num: 1 }, deltaToken);
    check('pool 27 有候选参与成功', join27.body?.code === 200, `code=${join27.body?.code} msg=${join27.body?.msg}`);
    check('pool 27 参与有奖励', join27.body?.data?.rewards?.length > 0, `rewards=${JSON.stringify(join27.body?.data?.rewards)}`);

    const db3 = new Database(DB_PATH, { readonly: true });
    const part27 = db3.prepare('SELECT * FROM welfare_pool_participant WHERE pool_id=27 AND member_id=?').get(deltaId);
    db3.close();
    check('pool 27 参与 status=1', part27 && part27.status === 1, `status=${part27?.status}`);
  }

  // 保存证据
  const evidence = {
    run_id: RUN_ID,
    timestamp: new Date().toISOString(),
    summary: { total: pass + fail, passed: pass, failed: fail },
    results,
  };
  const outPath = path.resolve(__dirname, '../../../docs/evidence', RUN_ID, 'r16-p0-fixes.json');
  fs.writeFileSync(outPath, JSON.stringify(evidence, null, 2));
  console.log(`\n证据: ${outPath}`);
  console.log(`\n总计: ${pass} PASS, ${fail} FAIL`);
  if (fail > 0) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
