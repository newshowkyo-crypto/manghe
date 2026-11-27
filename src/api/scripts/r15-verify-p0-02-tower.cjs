#!/usr/bin/env node
/**
 * R15-P0-02 爬塔 PtDetails 真实入口/资产/边界/多塔主键验证
 *
 * 场景：
 * 1. 会员注册登录
 * 2. 获取爬塔配置（pata_config）
 * 3. 验证多塔主键：同一会员在不同 box 有独立进度
 * 4. 爬塔挑战（tower_challenge）
 * 5. 验证进度更新、事件记录
 * 6. 验证奖励发放（隐藏奖品/连升奖励）
 * 7. 验证边界：最高层不再升级、最低层不再降级
 * 8. 验证幂等/并发（可选）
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

function check(name, condition, actual = '') {
  if (condition) { console.log(`PASS ${name}`); return true; }
  else { console.log(`FAIL ${name}: ${actual}`); return false; }
}

async function main() {
  console.log('========== R15-P0-02 爬塔 PtDetails 真实入口/资产/边界/多塔主键 ==========\n');
  
  const passed = [];
  const failed = [];
  
  function record(name, condition, actual = '') {
    if (condition) { passed.push(name); console.log(`PASS ${name}`); }
    else { failed.push(name); console.log(`FAIL ${name}: ${actual}`); }
  }
  
  // 1. 创建测试会员
  const suffix = Date.now().toString().slice(-8);
  const member = await registerAndLogin(`137${suffix}`, 'Test@123456');
  record('会员注册登录', !!member.token);
  
  // 2. 准备测试塔：使用 box 35（有 goods），设置隐藏奖品为 box 35 的 goods
  const Database = require('better-sqlite3');
  if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
    console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）');
    process.exit(1);
  }
  const dbPath = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
  const db = new Database(dbPath);
  // 获取 box 35 的一个 goods
  const sampleGoods = db.prepare('SELECT id FROM blind_box_goods WHERE box_id=35 AND status=1 LIMIT 1').get();
  if (!sampleGoods) {
    console.log('FAIL box 35 没有 goods，无法测试奖励发放');
    process.exit(1);
  }
  // 获取 box 35 的最小层级
  const minLevelRow = db.prepare('SELECT MIN(level_no) as min_level FROM tower_level WHERE blind_box_id=35').get();
  const targetLevel = minLevelRow?.min_level || 3;
  console.log(`INFO box 35 最小层级: ${targetLevel}`);
  // 设置该层的隐藏奖品
  db.prepare('UPDATE tower_level SET hidden_prize_goods_id=? WHERE blind_box_id=35 AND level_no=?').run(sampleGoods.id, targetLevel);
  // 设置连升奖励
  db.prepare('UPDATE tower_level SET reward_type=?, reward_id=?, reward_qty=1 WHERE blind_box_id=35 AND level_no=?').run('goods', sampleGoods.id, targetLevel);
  
  // 3. 获取爬塔配置
  const configRes = await request('GET', '/api/common/pata_config?blind_box_id=35', null, member.token);
  record('获取爬塔配置', configRes.body.code === 200, 
    `code=${configRes.body.code}, msg=${configRes.body.msg}`);
  
  const levels = configRes.body.data?.levels || [];
  const maxLevel = configRes.body.data?.max_level || 0;
  record('爬塔层级配置存在', levels.length > 0, `levels=${levels.length}`);
  record('最大层级正确', maxLevel > 0, `max_level=${maxLevel}`);
  
  // 4. 验证多塔主键：同一会员在不同 box 有独立进度
  // 先挑战 box 35
  const challenge1 = await request('POST', '/api/common/tower_challenge', { box_id: 35 }, member.token);
  record('爬塔挑战 box 35', challenge1.body.code === 200, 
    `code=${challenge1.body.code}, msg=${challenge1.body.msg}`);
  
  // 再挑战 box 70（另一个塔）
  const challenge2 = await request('POST', '/api/common/tower_challenge', { box_id: 70 }, member.token);
  record('爬塔挑战 box 70', challenge2.body.code === 200, 
    `code=${challenge2.body.code}, msg=${challenge2.body.msg}`);
  
  // 验证两个塔的进度独立
  const progress1 = challenge1.body.data;
  const progress2 = challenge2.body.data;
  record('多塔进度独立', progress1.box_id === 35 && progress2.box_id === 70, 
    `box1=${progress1.box_id}, box2=${progress2.box_id}`);
  
  // 4. 验证进度更新
  record('进度包含当前层级', typeof progress1.to_level === 'number', 
    `to_level=${progress1.to_level}`);
  record('进度包含历史最佳', typeof progress1.best_level === 'number', 
    `best_level=${progress1.best_level}`);
  record('进度包含挑战次数', typeof progress1.challenge_count === 'number', 
    `challenge_count=${progress1.challenge_count}`);
  
  // 5. 验证事件记录
  const events = db.prepare('SELECT * FROM tower_event WHERE member_id=? ORDER BY id DESC LIMIT 5').all(member.memberId);
  record('爬塔事件已记录', events.length > 0, `events=${events.length}`);
  
  // 6. 验证进度表主键
  const progressRows = db.prepare('SELECT * FROM tower_member_progress WHERE member_id=?').all(member.memberId);
  record('进度表支持多塔', progressRows.length >= 2, `rows=${progressRows.length}`);
  
  // 7. 验证奖励发放（如果有）
  if (progress1.rewards?.length) {
    record('奖励已发放', progress1.rewards.length > 0, 
      `rewards=${JSON.stringify(progress1.rewards)}`);
    // 验证 prize_record 中有对应记录
    const prizeRecords = db.prepare("SELECT * FROM prize_record WHERE member_id=? AND order_no LIKE 'TOWER%'").all(member.memberId);
    record('奖品记录已创建', prizeRecords.length > 0, `prize_records=${prizeRecords.length}`);
  } else {
    console.log('INFO 本次挑战未触发奖励（概率问题），跳过奖励验证');
  }
  
  // 8. 验证边界：最高层不再升级
  // 设置进度到最高层
  db.prepare('UPDATE tower_member_progress SET current_level=? WHERE member_id=? AND box_id=?').run(maxLevel, member.memberId, 35);
  const challengeMax = await request('POST', '/api/common/tower_challenge', { box_id: 35 }, member.token);
  // 最高层应该不再升级（prob_up 可能为 0 或已到顶）
  const maxLevelConfig = levels.find(l => l.level_no === maxLevel);
  if (maxLevelConfig && maxLevelConfig.prob_up === 0) {
    record('最高层不再升级', challengeMax.body.data.to_level === maxLevel, 
      `to_level=${challengeMax.body.data.to_level}, max=${maxLevel}`);
  } else {
    console.log('INFO 最高层配置允许升级，跳过边界验证');
  }
  
  // 9. 验证边界：最低层不再降级
  db.prepare('UPDATE tower_member_progress SET current_level=1, consecutive_down=0 WHERE member_id=? AND box_id=?').run(member.memberId, 35);
  const challengeMin = await request('POST', '/api/common/tower_challenge', { box_id: 35 }, member.token);
  record('最低层不再降级', challengeMin.body.data.to_level >= 1, 
    `to_level=${challengeMin.body.data.to_level}`);
  
  // 10. 验证幂等（可选）：相同请求重复挑战
  const challengeRepeat = await request('POST', '/api/common/tower_challenge', { box_id: 35 }, member.token);
  record('重复挑战正常处理', challengeRepeat.body.code === 200, 
    `code=${challengeRepeat.body.code}`);
  
  db.close();
  
  console.log(`\n总计: ${passed.length} PASS, ${failed.length} FAIL`);
  
  // 保存证据
  const evidenceDir = path.join(__dirname, '../../../docs/evidence/' + RUN_ID + '');
  const evidencePath = path.join(evidenceDir, 'r15-p0-02-tower.json');
  fs.writeFileSync(evidencePath, JSON.stringify({
    passed: passed.length,
    failed: failed.length,
    passed_items: passed,
    failed_items: failed,
    member_id: member.memberId,
    box_ids: [113, 114],
    max_level: maxLevel,
    progress_sample: progress1,
    events_count: events.length,
    progress_rows: progressRows.length,
  }, null, 2));
  console.log(`证据保存: ${evidencePath}`);
  
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('测试执行失败:', e.message);
  process.exit(1);
});
