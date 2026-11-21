const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-B04: 签到/VIP/积分商城/礼物/团队/任务/奖励运营规则和产物验证
 * 覆盖 member-ext/integral_points_goods/integral_points_coupon/prize_record 等组端点
 */

const http = require('http');
const path = require('path');

const testConfig = require('../lib/test-config');
const API_URL = r13TestContext.apiUrl;

const results = {
  passed: 0,
  failed: 0,
  tests: [],
};

function test(name, condition, details = '') {
  if (condition) {
    results.passed++;
    results.tests.push({ name, status: 'PASS', details });
    console.log(`  ✓ ${name}`);
  } else {
    results.failed++;
    results.tests.push({ name, status: 'FAIL', details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

function request(method, urlPath, data = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_URL);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', reject);
    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

async function login() {
  const res = await request('POST', '/api/login/account_login', {
    account: '18800000001',
    password: 'test123456',
  });
  if (res.data && res.data.data && res.data.data.token) {
    return res.data.data.token;
  }
  throw new Error('登录失败: ' + JSON.stringify(res.data));
}

// ==================== 签到 ====================
async function testQiandao(token) {
  console.log('\n=== 签到 ===');
  
  // 1. 签到设置列表
  const settingsRes = await request('GET', '/api/member/get_qiandao_set_list', null, { Authorization: `Bearer ${token}` });
  test('签到设置: GET /api/member/get_qiandao_set_list 返回200', settingsRes.status === 200, `Status: ${settingsRes.status}`);
  
  // 2. 执行签到
  const qiandaoRes = await request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${token}` });
  test('签到: POST /api/member/qiandao 返回200或400', qiandaoRes.status === 200 || qiandaoRes.status === 400, `Status: ${qiandaoRes.status}`);
  
  // 3. 重复签到（如果第一次成功）
  if (qiandaoRes.status === 200) {
    const repeatRes = await request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${token}` });
    test('重复签到: POST /api/member/qiandao 返回400', repeatRes.status === 400 || repeatRes.data?.code === 400, `Status: ${repeatRes.status}`);
  }
  
  // 4. 每日金额
  const dayMoneyRes = await request('GET', '/api/member/get_day_money', null, { Authorization: `Bearer ${token}` });
  test('每日金额: GET /api/member/get_day_money 返回200', dayMoneyRes.status === 200, `Status: ${dayMoneyRes.status}`);
}

// ==================== VIP/等级 ====================
async function testVIP(token) {
  console.log('\n=== VIP/等级 ===');
  
  // 1. 用户信息（包含等级）
  const infoRes = await request('GET', '/api/member/get_user_info', null, { Authorization: `Bearer ${token}` });
  test('用户信息: GET /api/member/get_user_info 返回200', infoRes.status === 200, `Status: ${infoRes.status}`);
  
  // 2. 会员等级列表
  const levelRes = await request('GET', '/api/common/get_member_level');
  test('会员等级: GET /api/common/get_member_level 返回200', levelRes.status === 200, `Status: ${levelRes.status}`);
  
  // 3. 会员消费等级
  const consumeLevelRes = await request('GET', '/api/common/get_member_consumption_level');
  test('消费等级: GET /api/common/get_member_consumption_level 返回200', consumeLevelRes.status === 200, `Status: ${consumeLevelRes.status}`);
}

// ==================== 积分商城 ====================
async function testIntegralShop(token) {
  console.log('\n=== 积分商城 ===');
  
  // 1. 积分商品分类
  const catRes = await request('GET', '/api/integral_points_goods/get_categories', null, { Authorization: `Bearer ${token}` });
  test('积分分类: GET /api/integral_points_goods/get_categories 返回200', catRes.status === 200, `Status: ${catRes.status}`);
  
  // 2. 积分商品列表
  const listRes = await request('GET', '/api/integral_points_goods/goods_list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('积分列表: GET /api/integral_points_goods/goods_list 返回200', listRes.status === 200, `Status: ${listRes.status}`);
  test('积分列表: 返回数组', Array.isArray(listRes.data?.data), 'data不是数组');
  
  // 3. 积分商品详情
  if (listRes.data?.data?.length > 0) {
    const goodsId = listRes.data.data[0].id;
    const detailRes = await request('GET', `/api/integral_points_goods/goods_detail?id=${goodsId}`, null, { Authorization: `Bearer ${token}` });
    test('积分详情: GET /api/integral_points_goods/goods_detail 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
  }
  
  // 4. 积分商品兑换（积分不足）
  const exchangeRes = await request('POST', '/api/integral_points_goods/exchange_goods', {
    goods_id: 99999,
    address_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('积分兑换(无效): POST /api/integral_points_goods/exchange_goods 返回404', exchangeRes.status === 404 || exchangeRes.data?.code === 404, `Status: ${exchangeRes.status}`);
  
  // 5. 积分优惠券列表
  const couponRes = await request('GET', '/api/integral_points_coupon/index', null, { Authorization: `Bearer ${token}` });
  test('积分券: GET /api/integral_points_coupon/index 返回200', couponRes.status === 200, `Status: ${couponRes.status}`);
  
  // 6. 积分券详情
  const couponDetailRes = await request('GET', '/api/integral_points_coupon/detail?id=1', null, { Authorization: `Bearer ${token}` });
  test('积分券详情: GET /api/integral_points_coupon/detail 返回200', couponDetailRes.status === 200, `Status: ${couponDetailRes.status}`);
}

// ==================== 礼物/奖品 ====================
async function testGifts(token) {
  console.log('\n=== 礼物/奖品 ===');
  
  // 1. 奖品记录列表
  const recordRes = await request('GET', '/api/prize_record/get_prize_records?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('奖品记录: GET /api/prize_record/get_prize_records 返回200', recordRes.status === 200, `Status: ${recordRes.status}`);
  
  // 2. 赠品记录
  const giveLogRes = await request('GET', '/api/prize_record/prize_give_log?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('赠品记录: GET /api/prize_record/prize_give_log 返回200', giveLogRes.status === 200, `Status: ${giveLogRes.status}`);
  
  // 3. 福利房间中奖者
  const winnersRes = await request('GET', '/api/prize_record/get_welfare_room_winners?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('福利中奖: GET /api/prize_record/get_welfare_room_winners 返回200', winnersRes.status === 200, `Status: ${winnersRes.status}`);
}

// ==================== 团队 ====================
async function testTeam(token) {
  console.log('\n=== 团队 ===');
  
  // 1. 我的团队
  const teamRes = await request('GET', '/api/member/get_my_team?type=1&page=1', null, { Authorization: `Bearer ${token}` });
  test('我的团队: GET /api/member/get_my_team 返回200', teamRes.status === 200, `Status: ${teamRes.status}`);
  
  // 2. 团队类型2
  const team2Res = await request('GET', '/api/member/get_my_team?type=2&page=1', null, { Authorization: `Bearer ${token}` });
  test('团队(类型2): GET /api/member/get_my_team?type=2 返回200', team2Res.status === 200, `Status: ${team2Res.status}`);
}

// ==================== 任务 ====================
async function testTasks(token) {
  console.log('\n=== 任务 ===');
  
  // 1. 任务信息
  const taskRes = await request('POST', '/api/member/get_task_info', {}, { Authorization: `Bearer ${token}` });
  test('任务信息: POST /api/member/get_task_info 返回200', taskRes.status === 200, `Status: ${taskRes.status}`);
  
  // 2. 用户任务
  const userTaskRes = await request('GET', '/api/common/get_user_tasks', null, { Authorization: `Bearer ${token}` });
  test('用户任务: GET /api/common/get_user_tasks 返回200', userTaskRes.status === 200, `Status: ${userTaskRes.status}`);
}

// ==================== 奖励 ====================
async function testRewards(token) {
  console.log('\n=== 奖励 ===');
  
  // 1. 我的卡片
  const cardRes = await request('GET', '/api/member/get_my_card', null, { Authorization: `Bearer ${token}` });
  test('我的卡片: GET /api/member/get_my_card 返回200', cardRes.status === 200, `Status: ${cardRes.status}`);
  
  // 2. 我的优惠券
  const couponRes = await request('GET', '/api/member/get_my_coupon', null, { Authorization: `Bearer ${token}` });
  test('我的券: GET /api/member/get_my_coupon 返回200', couponRes.status === 200, `Status: ${couponRes.status}`);
  
  // 3. 查找优惠券
  const findRes = await request('GET', '/api/member/find_coupon', null, { Authorization: `Bearer ${token}` });
  test('查找券: GET /api/member/find_coupon 返回200', findRes.status === 200, `Status: ${findRes.status}`);
}

// ==================== 红包 ====================
async function testRedPacket(token) {
  console.log('\n=== 红包 ===');
  
  // 1. 红包列表
  const listRes = await request('GET', '/api/red_packet/list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('红包列表: GET /api/red_packet/list 返回200', listRes.status === 200, `Status: ${listRes.status}`);
}

// ==================== 主函数 ====================
async function main() {
  console.log('========================================');
  console.log('R6-B04: 签到/VIP/积分商城/礼物/团队/任务/奖励验证');
  console.log('========================================');
  console.log(`API URL: ${API_URL}`);
  console.log(`时间: ${new Date().toISOString()}`);

  let token;
  try {
    token = await login();
    console.log('✓ 登录成功');
  } catch (e) {
    console.error('✗ 登录失败:', e.message);
    process.exit(1);
  }

  try { await testQiandao(token); } catch (e) { console.error('签到错误:', e.message); }
  try { await testVIP(token); } catch (e) { console.error('VIP错误:', e.message); }
  try { await testIntegralShop(token); } catch (e) { console.error('积分商城错误:', e.message); }
  try { await testGifts(token); } catch (e) { console.error('礼物错误:', e.message); }
  try { await testTeam(token); } catch (e) { console.error('团队错误:', e.message); }
  try { await testTasks(token); } catch (e) { console.error('任务错误:', e.message); }
  try { await testRewards(token); } catch (e) { console.error('奖励错误:', e.message); }
  try { await testRedPacket(token); } catch (e) { console.error('红包错误:', e.message); }

  // 汇总
  console.log('\n========================================');
  console.log('测试汇总');
  console.log('========================================');
  console.log(`总计: ${results.passed + results.failed}`);
  console.log(`通过: ${results.passed}`);
  console.log(`失败: ${results.failed}`);
  console.log(`通过率: ${((results.passed / (results.passed + results.failed)) * 100).toFixed(1)}%`);

  // 保存结果
  const fs = require('fs');
  const evidenceDir = r13ScriptEvidenceDir;
  if (!fs.existsSync(evidenceDir)) {
    fs.mkdirSync(evidenceDir, { recursive: true });
  }

  const evidence = {
    timestamp: new Date().toISOString(),
    apiUrl: API_URL,
    summary: {
      total: results.passed + results.failed,
      passed: results.passed,
      failed: results.failed,
      passRate: ((results.passed / (results.passed + results.failed)) * 100).toFixed(1) + '%',
    },
    allTests: results.tests,
  };

  const evidencePath = path.join(evidenceDir, 'R6_B04_OPS_EVIDENCE.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2), 'utf-8');
  console.log(`\n证据已保存: ${evidencePath}`);

  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('验证脚本错误:', e);
  process.exit(1);
});
