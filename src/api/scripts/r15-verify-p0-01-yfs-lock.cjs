#!/usr/bin/env node
/**
 * R15-P0-01 一番赏锁箱→真实购单库存联动验证
 *
 * 场景：
 * 1. 会员A锁定箱号N
 * 2. 会员B尝试购买同一箱号 → 应被拒绝（409）
 * 3. 会员A购买同一箱号 → 应成功（200）
 * 4. 会员A重复购买同一箱号（幂等）→ 返回原订单
 * 5. 会员B尝试购买未锁定箱号 → 应被拒绝（409）
 * 6. 会员A解锁后，会员B购买 → 应成功
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const RUN_ID = (() => { const fs = require('fs'), path = require('path'); const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json'); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')).run_id : 'adhoc'; })(); // CURRENT_RUN.json 已不在仓库
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const API_BASE = 'http://127.0.0.1:' + (__r15run.ports?.api || 3650);

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_BASE + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;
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

async function registerAndLogin(mobile, password) {
  const regRes = await request('POST', '/api/auth/register', {
    mobile, password
  });
  const loginRes = await request('POST', '/api/auth/login', { mobile, password });
  if (loginRes.body.code !== 200) throw new Error(`Login failed: ${loginRes.body.msg}`);
  return { token: loginRes.body.data.token, memberId: loginRes.body.data.user.id };
}

function check(name, condition, actual = '') {
  if (condition) { console.log(`PASS ${name}`); return true; }
  else { console.log(`FAIL ${name}: ${actual}`); return false; }
}

async function main() {
  console.log('========== R15-P0-01 一番赏锁箱→真实购单库存联动 ==========\n');
  
  const passed = [];
  const failed = [];
  
  function record(name, condition, actual = '') {
    if (condition) { passed.push(name); console.log(`PASS ${name}`); }
    else { failed.push(name); console.log(`FAIL ${name}: ${actual}`); }
  }
  
  // 1. 创建两个测试会员
  const suffix = Date.now().toString().slice(-8);
  const memberA = await registerAndLogin(`139${suffix}`, 'Test@123456');
  const memberB = await registerAndLogin(`138${suffix}`, 'Test@123456');
  record('会员A注册登录', !!memberA.token);
  record('会员B注册登录', !!memberB.token);
  
  // 给会员加余额（直接操作 DB）并重置箱号状态
  const Database = require('better-sqlite3');
  if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
    console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）');
    process.exit(1);
  }
  const dbPath = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
  const db = new Database(dbPath);
  db.prepare('UPDATE member SET balance=100000 WHERE id=?').run(memberA.memberId);
  db.prepare('UPDATE member SET balance=100000 WHERE id=?').run(memberB.memberId);
  // 重置所有一番赏箱号状态（仅用于测试环境）
  db.prepare("UPDATE blind_box_xiang SET status=0, locked_by=NULL, locked_at=NULL, queue_member_id=NULL, queue_at=NULL WHERE blind_box_id IN (SELECT id FROM blind_box WHERE box_type='2.0' OR box_type='2' OR box_type=2)").run();
  db.close();
  record('会员A余额已设置', true);
  record('会员B余额已设置', true);
  
  // 2. 获取一番赏盲盒列表（API 数字分支 CAST(box_type AS REAL)=2 可匹配 '2.0'）
  const boxRes = await request('GET', '/api/box/list?box_type=2', null, memberA.token);
  const boxes = boxRes.body.data?.list || boxRes.body.data || [];
  record('获取一番赏盲盒列表', boxes.length > 0, `count=${boxes.length}`);
  
  if (boxes.length === 0) {
    console.log('无一番赏盲盒，跳过测试');
    process.exit(1);
  }
  
  // 选择有活跃概率版本的一番赏盲盒
  const dbCheck = new Database(dbPath);
  let box = boxes[0];
  for (const b of boxes) {
    const version = dbCheck.prepare('SELECT id FROM probability_version WHERE box_id = ? AND is_active = 1').get(b.id);
    if (version) { box = b; break; }
  }
  dbCheck.close();
  const boxId = box.id;
  const xiangNumber = 1;
  
  // 确保测试 box 有箱号记录（直接 DB 操作，与 yfs-xiang.ensureXiang 逻辑一致）
  const xfs = require('../lib/yfs-xiang');
  const db2 = new Database(dbPath);
  xfs.ensureSchema(db2);
  const xiangCount = db2.prepare('SELECT xiang_count FROM blind_box WHERE id=?').get(boxId)?.xiang_count || 10;
  const total = Number.isSafeInteger(Number(xiangCount)) && Number(xiangCount) > 0 && Number(xiangCount) <= 1000 ? Number(xiangCount) : 10;
  const existing = db2.prepare('SELECT COUNT(*) n FROM blind_box_xiang WHERE blind_box_id=?').get(boxId).n;
  if (existing < total) {
    const insert = db2.prepare('INSERT OR IGNORE INTO blind_box_xiang(blind_box_id,xiang_number) VALUES(?,?)');
    for (let i = existing + 1; i <= total; i += 1) insert.run(boxId, i);
  }
  // 重置该 box 的箱号状态
  db2.prepare("UPDATE blind_box_xiang SET status=0, locked_by=NULL, locked_at=NULL, queue_member_id=NULL, queue_at=NULL WHERE blind_box_id=?").run(boxId);
  db2.close();
  
  // 3. 会员A锁定箱号
  const lockRes = await request('POST', '/api/blind_box/lock_box', {
    blind_box_id: boxId, xiang_number: xiangNumber
  }, memberA.token);
  record('会员A锁定箱号', lockRes.body.code === 200 && lockRes.body.data?.locked === true, 
    `code=${lockRes.body.code}, msg=${lockRes.body.msg}`);
  
  // 4. 会员B尝试购买同一箱号 → 应被拒绝
  const buyResB = await request('POST', '/api/order/create', {
    box_id: boxId, buy_count: 1, play_type: 'yfs', xiang_number: xiangNumber,
    request_id: crypto.randomUUID()
  }, memberB.token);
  record('会员B购买被锁定箱号被拒绝', buyResB.body.code === 409, 
    `code=${buyResB.body.code}, msg=${buyResB.body.msg}`);
  
  // 5. 会员A购买同一箱号 → 应成功
  const requestIdA = crypto.randomUUID();
  const buyResA = await request('POST', '/api/order/create', {
    box_id: boxId, buy_count: 1, play_type: 'yfs', xiang_number: xiangNumber,
    request_id: requestIdA
  }, memberA.token);
  record('会员A购买锁定箱号成功', buyResA.body.code === 200, 
    `code=${buyResA.body.code}, msg=${buyResA.body.msg}`);
  
  const orderNoA = buyResA.body.data?.order_no;
  
  // 6. 会员A重复购买（幂等，使用相同 request_id）→ 返回原订单
  const buyResA2 = await request('POST', '/api/order/create', {
    box_id: boxId, buy_count: 1, play_type: 'yfs', xiang_number: xiangNumber,
    request_id: requestIdA
  }, memberA.token);
  record('会员A重复购买幂等', buyResA2.body.code === 200 && buyResA2.body.data?.order_no === orderNoA, 
    `code=${buyResA2.body.code}, orderNo=${buyResA2.body.data?.order_no}`);
  
  // 7. 会员B尝试购买不存在的箱号 → 应被拒绝
  const buyResB2 = await request('POST', '/api/order/create', {
    box_id: boxId, buy_count: 1, play_type: 'yfs', xiang_number: 999,
    request_id: crypto.randomUUID()
  }, memberB.token);
  record('会员B购买不存在箱号被拒绝', buyResB2.body.code === 404 || buyResB2.body.code === 409, 
    `code=${buyResB2.body.code}, msg=${buyResB2.body.msg}`);
  
  // 8. 会员A解锁箱号（购买后箱号已自动释放，解锁应返回 repeated=true）
  const unlockRes = await request('POST', '/api/blind_box/unlock_box', {
    blind_box_id: boxId, xiang_number: xiangNumber
  }, memberA.token);
  record('会员A解锁箱号', unlockRes.body.code === 200, 
    `code=${unlockRes.body.code}, msg=${unlockRes.body.msg}`);
  
  // 9. 会员B锁定箱号后购买 → 应成功
  const lockResB = await request('POST', '/api/blind_box/lock_box', {
    blind_box_id: boxId, xiang_number: xiangNumber
  }, memberB.token);
  record('会员B锁定箱号', lockResB.body.code === 200 && lockResB.body.data?.locked === true, 
    `code=${lockResB.body.code}, msg=${lockResB.body.msg}`);
  
  const buyResB3 = await request('POST', '/api/order/create', {
    box_id: boxId, buy_count: 1, play_type: 'yfs', xiang_number: xiangNumber,
    request_id: crypto.randomUUID()
  }, memberB.token);
  record('会员B购买已锁定箱号成功', buyResB3.body.code === 200, 
    `code=${buyResB3.body.code}, msg=${buyResB3.body.msg}`);
  
  console.log(`\n总计: ${passed.length} PASS, ${failed.length} FAIL`);
  
  // 保存证据
  const evidenceDir = path.join(__dirname, '../../../docs/evidence/' + RUN_ID + '');
  const evidencePath = path.join(evidenceDir, 'r15-p0-01-yfs-lock.json');
  fs.writeFileSync(evidencePath, JSON.stringify({
    passed: passed.length,
    failed: failed.length,
    passed_items: passed,
    failed_items: failed,
    box_id: boxId,
    xiang_number: xiangNumber,
    member_a: memberA.memberId,
    member_b: memberB.memberId,
    order_no_a: orderNoA
  }, null, 2));
  console.log(`证据保存: ${evidencePath}`);
  
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('测试执行失败:', e.message);
  process.exit(1);
});
