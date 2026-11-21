#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const r13Actors = require('../lib/fixture-actors').createActors();
/**
 * R11 B04 运营验证
 * 签到/VIP/积分商城/礼物/团队/任务/奖励运营规则和产物
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const DB_PATH = r13TestContext.dbPath;
const API_URL = r13TestContext.apiUrl;

let passed = 0, failed = 0;
const results = [];

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✓ ${name}`);
    passed++;
    results.push({ name, status: 'PASS', detail });
  } else {
    console.log(`  ✗ ${name}: ${detail}`);
    failed++;
    results.push({ name, status: 'FAIL', detail });
  }
}

function request(method, endpoint, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_URL + endpoint);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json', 'Content-Length': data ? Buffer.byteLength(data) : 0 };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); } catch { resolve({ status: res.statusCode, body: buf }); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  const db = new Database(DB_PATH, { readonly: true });

  console.log('=== R11 B04 运营验证 ===\n');

  const loginRes = await request('POST', '/api/login/account_login', {account:r13Actors.primary.account,password:r13Actors.primary.password});
  const token = loginRes.body?.data?.token;
  console.log('登录: ' + (token ? '成功' : '失败') + '\n');

  console.log('--- 1. 签到 ---');
  const qiandaoSet = await request('GET', '/api/member/get_qiandao_set_list', null, token);
  check('签到设置 API', qiandaoSet.body?.code === 200, `code=${qiandaoSet.body?.code}`);
  
  const qiandao = await request('POST', '/api/member/qiandao', {}, token);
  check('签到操作 API', qiandao.body?.code === 200 || qiandao.body?.code === 400, `code=${qiandao.body?.code}, msg=${qiandao.body?.msg}`);

  console.log('\n--- 2. VIP ---');
  const memberLevel = await request('GET', '/api/common/get_member_level', null, token);
  check('会员等级 API', memberLevel.body?.code === 200, `code=${memberLevel.body?.code}`);

  console.log('\n--- 3. 积分商城 ---');
  const integralGoods = await request('GET', '/api/integral_points_goods/goods_list', null, token);
  check('积分商品列表 API', integralGoods.body?.code === 200, `code=${integralGoods.body?.code}`);

  console.log('\n--- 4. 礼物/奖品 ---');
  const presentList = await request('GET', '/api/common/get_present_list', null, token);
  check('礼物列表 API', presentList.body?.code === 200, `code=${presentList.body?.code}`);

  console.log('\n--- 5. 团队 ---');
  const myTeam = await request('GET', '/api/member/get_my_team', null, token);
  check('我的团队 API', myTeam.body?.code === 200, `code=${myTeam.body?.code}`);

  console.log('\n--- 6. 任务中心 ---');
  const taskCenter = await request('GET', '/api/task/center', null, token);
  check('任务中心 API', taskCenter.body?.code === 200, `code=${taskCenter.body?.code}`);

  console.log('\n--- 7. 奖励/优惠券 ---');
  const myCoupon = await request('GET', '/api/member/get_my_coupon', null, token);
  check('我的优惠券 API', myCoupon.body?.code === 200, `code=${myCoupon.body?.code}`);

  console.log('\n--- 8. 卡片 ---');
  const myCard = await request('GET', '/api/member/get_my_card', null, token);
  check('我的卡片 API', myCard.body?.code === 200, `code=${myCard.body?.code}`);

  console.log('\n--- 9. 每日收益 ---');
  const dayMoney = await request('GET', '/api/member/get_day_money', null, token);
  check('每日收益 API', dayMoney.body?.code === 200, `code=${dayMoney.body?.code}`);

  console.log('\n--- 10. 消息 ---');
  const msgList = await request('GET', '/api/member/message/list', null, token);
  check('消息列表 API', msgList.body?.code === 200, `code=${msgList.body?.code}`);

  console.log('\n--- 11. 错误处理 ---');
  const invalidTask = await request('POST', '/api/task/receive', { task_id: 99999 }, token);
  check('无效任务ID', invalidTask.body?.code === 400 || invalidTask.body?.code === 404, `code=${invalidTask.body?.code}`);

  console.log(`\n=== B04 运营验证结果: ${passed}/${passed + failed} ===`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-b04-ops-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
