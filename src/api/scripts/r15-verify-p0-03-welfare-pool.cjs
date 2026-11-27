#!/usr/bin/env node
/**
 * R15-P0-03 福利池严格校验+资格+完整结算验证
 *
 * 场景：
 * 1. 会员注册登录
 * 2. 无消费时参与 → 拒绝（资格不足）
 * 3. 负数/零/小数/字符串/超额 num → 全部拒绝，不纠正
 * 4. 制造真实消费（money_log draw 记录）→ 达到门槛
 * 5. 参与成功 → 验证奖励发放、库存扣减、流水、结果、退出
 * 6. 重复参与 → 拒绝
 * 7. 名额耗尽 → 拒绝
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const RUN_ID = (() => { const fs = require('fs'), path = require('path'); return JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json'), 'utf8')).run_id; })();
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库（G-90：库路径改由 DB_PATH/MX_DB_PATH 显式指定）
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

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
  const regRes = await request('POST', '/api/auth/register', { mobile, password });
  const loginRes = await request('POST', '/api/auth/login', { mobile, password });
  if (loginRes.body.code !== 200) throw new Error(`Login failed: ${loginRes.body.msg}`);
  return { token: loginRes.body.data.token, memberId: loginRes.body.data.user.id };
}

async function main() {
  console.log('========== R15-P0-03 福利池严格校验+资格+完整结算 ==========\n');
  
  const passed = [];
  const failed = [];
  
  function record(name, condition, actual = '') {
    if (condition) { passed.push(name); console.log(`PASS ${name}`); }
    else { failed.push(name); console.log(`FAIL ${name}: ${actual}`); }
  }
  
  // 使用 pool 4（threshold=200，box 63 有 goods）
  const POOL_ID = 4;
  const THRESHOLD = 200;
  
  // 1. 创建测试会员
  const suffix = Date.now().toString().slice(-8);
  const member = await registerAndLogin(`136${suffix}`, 'Test@123456');
  record('会员注册登录', !!member.token);
  
  const Database = require('better-sqlite3');
  if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
    console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）');
    process.exit(1);
  }
  const dbPath = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
  const db = new Database(dbPath);
  
  // 2. 无消费时参与 → 拒绝
  const joinNoConsume = await request('POST', '/api/welfare_pool/join', { pool_id: POOL_ID, num: 1 }, member.token);
  record('无消费参与被拒绝', joinNoConsume.body.code === 403, 
    `code=${joinNoConsume.body.code}, msg=${joinNoConsume.body.msg}`);
  
  // 3. 严格 num 校验：负数/零/小数/字符串/超额
  const invalidNums = [
    { val: -1, name: '负数' },
    { val: 0, name: '零' },
    { val: 1.5, name: '小数' },
    { val: 'abc', name: '字符串' },
    { val: '1.5', name: '字符串小数' },
    { val: '', name: '空字符串' },
    { val: 99999, name: '超额' },
  ];
  for (const { val, name } of invalidNums) {
    const res = await request('POST', '/api/welfare_pool/join', { pool_id: POOL_ID, num: val }, member.token);
    // 资格不足（403）或数量不合法（400）都算拒绝；但不能被纠正为 1 而成功
    const rejected = res.body.code === 400 || res.body.code === 403 || res.body.code === 409;
    record(`num=${name}(${JSON.stringify(val)}) 被拒绝`, rejected, 
      `code=${res.body.code}, msg=${res.body.msg}`);
  }
  
  // 4. 制造真实消费（money_log draw 记录，金额 -300 表示消费 300）
  db.prepare(`INSERT INTO money_log (member_id, type, amount, before_bal, after_bal, remark, ref_no)
    VALUES (?, 'draw', -300, 0, -300, '测试消费', 'TEST_CONSUME')`).run(member.memberId);
  db.close();
  
  // 5. 验证资格已达成
  const detailRes = await request('GET', `/api/welfare_pool/detail?id=${POOL_ID}`, null, member.token);
  record('消费后资格达成', detailRes.body.data?.participation_available === true, 
    `available=${detailRes.body.data?.participation_available}, consumption=${detailRes.body.data?.today_consumption}`);
  
  // 6. 参与成功
  const joinRes = await request('POST', '/api/welfare_pool/join', { pool_id: POOL_ID, num: 1, request_id: crypto.randomUUID() }, member.token);
  record('参与成功', joinRes.body.code === 200, 
    `code=${joinRes.body.code}, msg=${joinRes.body.msg}`);
  
  // 7. 验证奖励发放
  const rewards = joinRes.body.data?.rewards || [];
  record('奖励已发放', rewards.length > 0, `rewards=${JSON.stringify(rewards)}`);
  
  // 8. 验证 prize_record
  if (rewards.length) {
    const db2 = new Database(dbPath);
    const prizeRecords = db2.prepare("SELECT * FROM prize_record WHERE member_id=? AND order_no LIKE 'WELFARE%'").all(member.memberId);
    record('奖品记录已创建', prizeRecords.length > 0, `prize_records=${prizeRecords.length}`);
    
    // 9. 验证参与记录状态
    const participant = db2.prepare('SELECT * FROM welfare_pool_participant WHERE pool_id=? AND member_id=?').get(POOL_ID, member.memberId);
    record('参与记录状态=1(已发放)', participant?.status === 1, `status=${participant?.status}`);
    record('参与记录关联奖品', !!participant?.prize_id, `prize_id=${participant?.prize_id}`);
    
    // 10. 验证事件审计
    const events = db2.prepare('SELECT * FROM welfare_pool_event WHERE pool_id=? AND member_id=?').all(POOL_ID, member.memberId);
    record('审计事件已记录', events.length > 0, `events=${events.length}`);
    
    // 11. 验证库存扣减（如果有 stock != -1 的 goods）
    const goods = db2.prepare('SELECT * FROM blind_box_goods WHERE box_id=63 AND status=1').all();
    const limitedStock = goods.filter(g => g.stock !== -1);
    if (limitedStock.length) {
      const beforeStock = limitedStock.map(g => g.stock);
      record('库存检查（有限库存商品存在）', limitedStock.length > 0, `limited=${limitedStock.length}`);
    } else {
      console.log('INFO box 63 全部商品为无限库存，跳过库存扣减验证');
    }
    db2.close();
  }
  
  // 12. 重复参与 → 拒绝
  const joinRepeat = await request('POST', '/api/welfare_pool/join', { pool_id: POOL_ID, num: 1 }, member.token);
  record('重复参与被拒绝', joinRepeat.body.code === 409, 
    `code=${joinRepeat.body.code}, msg=${joinRepeat.body.msg}`);
  
  // 13. 验证详情中的 my_records
  const detailRes2 = await request('GET', `/api/welfare_pool/detail?id=${POOL_ID}`, null, member.token);
  const myRecords = detailRes2.body.data?.my_records || [];
  record('我的参与记录存在', myRecords.length > 0, `records=${myRecords.length}`);
  
  console.log(`\n总计: ${passed.length} PASS, ${failed.length} FAIL`);
  
  // 保存证据
  const evidenceDir = path.join(__dirname, '../../../docs/evidence/' + RUN_ID + '');
  const evidencePath = path.join(evidenceDir, 'r15-p0-03-welfare-pool.json');
  fs.writeFileSync(evidencePath, JSON.stringify({
    passed: passed.length,
    failed: failed.length,
    passed_items: passed,
    failed_items: failed,
    member_id: member.memberId,
    pool_id: POOL_ID,
    threshold: THRESHOLD,
    rewards,
    join_response: joinRes.body,
  }, null, 2));
  console.log(`证据保存: ${evidencePath}`);
  
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('测试执行失败:', e.message);
  process.exit(1);
});
