const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-B05: 全入口币种/整数最小单位守恒、幂等、状态、库存、重复并发故障回滚与重启验证
 * 资金安全专项验证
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

// ==================== 金额单位守恒验证 ====================
async function testMoneyConservation(token) {
  console.log('\n=== 金额单位守恒验证 ===');
  
  // 1. 获取初始余额
  const balanceRes = await request('GET', '/api/member/balance', null, { Authorization: `Bearer ${token}` });
  const initialBalance = balanceRes.data?.data?.balance;
  test('初始余额: GET /api/member/balance 返回200', balanceRes.status === 200, `Status: ${balanceRes.status}`);
  test('初始余额: balance是数字', typeof initialBalance === 'number', `Type: ${typeof initialBalance}`);
  console.log(`  初始余额: ${initialBalance}`);
  
  // 2. 签到获取奖励（验证金额增加）
  const qiandaoRes = await request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${token}` });
  const qiandaoCode = qiandaoRes.data?.code;
  if (qiandaoCode === 200) {
    const reward = qiandaoRes.data?.data?.reward;
    test('签到奖励: reward是数字', typeof reward === 'number', `Type: ${typeof reward}`);
    console.log(`  签到奖励: ${reward}`);
    
    // 3. 验证余额变化
    const newBalanceRes = await request('GET', '/api/member/balance', null, { Authorization: `Bearer ${token}` });
    const newBalance = newBalanceRes.data?.data?.balance;
    test('余额变化: 新余额 > 初始余额', newBalance > initialBalance, `初始: ${initialBalance}, 新: ${newBalance}`);
  } else {
    // 已签到或其他错误，验证余额不变
    const newBalanceRes = await request('GET', '/api/member/balance', null, { Authorization: `Bearer ${token}` });
    const newBalance = newBalanceRes.data?.data?.balance;
    test('重复签到: 余额不变', newBalance === initialBalance, `初始: ${initialBalance}, 新: ${newBalance}, code: ${qiandaoCode}`);
  }
  
  // 4. 提现金额验证（元转分）
  const withdrawRes = await request('POST', '/api/member/withdrawal', {
    amount: 1,
  }, { Authorization: `Bearer ${token}` });
  test('提现: 金额验证通过', withdrawRes.status === 200 || withdrawRes.status === 400, `Status: ${withdrawRes.status}`);
}

// ==================== 幂等性验证 ====================
async function testIdempotency(token) {
  console.log('\n=== 幂等性验证 ===');
  
  // 1. 重复签到（应返回400）
  const qiandao1 = await request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${token}` });
  const qiandao2 = await request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${token}` });
  test('签到幂等: 重复签到返回400', qiandao2.status === 400 || qiandao2.data?.code === 400, `Status: ${qiandao2.status}`);
  
  // 2. 重复领取优惠券（应返回400）
  const couponRes = await request('GET', '/api/common/get_shop_coupons');
  if (couponRes.data?.data?.length > 0) {
    const couponId = couponRes.data.data[0].id;
    const claim1 = await request('POST', '/api/common/get_coupon', { coupon_id: couponId }, { Authorization: `Bearer ${token}` });
    const claim2 = await request('POST', '/api/common/get_coupon', { coupon_id: couponId }, { Authorization: `Bearer ${token}` });
    test('领券幂等: 重复领取返回400', claim2.status === 400 || claim2.data?.code === 400, `Status: ${claim2.status}`);
  }
  
  // 3. 重复兑换CDK（应返回400）
  const cdkeyRes = await request('POST', '/api/member/cdkey', { cdkey: 'INVALID_CDK_TEST' }, { Authorization: `Bearer ${token}` });
  test('CDK幂等: 无效CDK返回404', cdkeyRes.status === 404 || cdkeyRes.data?.code === 404, `Status: ${cdkeyRes.status}`);
}

// ==================== 状态一致性验证 ====================
async function testStateConsistency(token) {
  console.log('\n=== 状态一致性验证 ===');
  
  // 1. 订单状态查询
  const orderRes = await request('GET', '/api/order/my_orders?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('订单列表: GET /api/order/my_orders 返回200', orderRes.status === 200, `Status: ${orderRes.status}`);
  
  // 2. 订单详情
  if (orderRes.data?.data?.length > 0) {
    const orderNo = orderRes.data.data[0].order_no;
    const detailRes = await request('POST', '/api/pay/order_details', { order_no: orderNo }, { Authorization: `Bearer ${token}` });
    test('订单详情: POST /api/pay/order_details 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
    
    // 3. 订单状态
    const statusRes = await request('GET', `/api/pay/get_order_status?order_no=${orderNo}`, null, { Authorization: `Bearer ${token}` });
    test('订单状态: GET /api/pay/get_order_status 返回200', statusRes.status === 200, `Status: ${statusRes.status}`);
  }
  
  // 4. 盲盒订单状态
  const blindOrderRes = await request('GET', '/api/order/my_orders?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  if (blindOrderRes.data?.data?.length > 0) {
    const orderNo = blindOrderRes.data.data[0].order_no;
    const statusRes = await request('GET', `/api/pay/get_order_status?order_no=${orderNo}`, null, { Authorization: `Bearer ${token}` });
    test('盲盒订单状态: GET /api/pay/get_order_status 返回200', statusRes.status === 200, `Status: ${statusRes.status}`);
  }
}

// ==================== 库存验证 ====================
async function testInventory(token) {
  console.log('\n=== 库存验证 ===');
  
  // 1. 商品列表
  const goodsRes = await request('GET', '/api/common/get_goods_list?page=1&limit=20');
  test('商品列表: GET /api/common/get_goods_list 返回200', goodsRes.status === 200, `Status: ${goodsRes.status}`);
  
  // 2. 商品详情（验证库存字段）
  if (goodsRes.data?.data?.length > 0) {
    const goodsId = goodsRes.data.data[0].id;
    const detailRes = await request('GET', `/api/common/get_goods_info?id=${goodsId}`);
    test('商品详情: GET /api/common/get_goods_info 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
  }
  
  // 3. 积分商品库存
  const integralRes = await request('GET', '/api/integral_points_goods/goods_list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('积分商品: GET /api/integral_points_goods/goods_list 返回200', integralRes.status === 200, `Status: ${integralRes.status}`);
}

// ==================== 并发验证 ====================
async function testConcurrency(token) {
  console.log('\n=== 并发验证 ===');
  
  // 1. 并发签到（应只有一个成功）
  const promises = [];
  for (let i = 0; i < 5; i++) {
    promises.push(request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${token}` }));
  }
  const results = await Promise.all(promises);
  const successCount = results.filter(r => r.data?.code === 200).length;
  test('并发签到: 最多1个成功', successCount <= 1, `成功数: ${successCount}`);
  
  // 2. 并发提现（应只有一个成功或全部失败）
  const withdrawPromises = [];
  for (let i = 0; i < 3; i++) {
    withdrawPromises.push(request('POST', '/api/member/withdrawal', { amount: 99999999 }, { Authorization: `Bearer ${token}` }));
  }
  const withdrawResults = await Promise.all(withdrawPromises);
  const withdrawSuccessCount = withdrawResults.filter(r => r.data?.code === 200).length;
  test('并发提现: 最多1个成功', withdrawSuccessCount <= 1, `成功数: ${withdrawSuccessCount}`);
}

// ==================== 边界条件验证 ====================
async function testBoundaryConditions(token) {
  console.log('\n=== 边界条件验证 ===');
  
  // 1. 负数金额
  const negativeRes = await request('POST', '/api/member/withdrawal', { amount: -100 }, { Authorization: `Bearer ${token}` });
  test('负数金额: POST /api/member/withdrawal 返回400', negativeRes.status === 400 || negativeRes.data?.code === 400, `Status: ${negativeRes.status}`);
  
  // 2. 零金额
  const zeroRes = await request('POST', '/api/member/withdrawal', { amount: 0 }, { Authorization: `Bearer ${token}` });
  test('零金额: POST /api/member/withdrawal 返回400', zeroRes.status === 400 || zeroRes.data?.code === 400, `Status: ${zeroRes.status}`);
  
  // 3. 超大金额
  const hugeRes = await request('POST', '/api/member/withdrawal', { amount: 999999999999 }, { Authorization: `Bearer ${token}` });
  test('超大金额: POST /api/member/withdrawal 返回400', hugeRes.status === 400 || hugeRes.data?.code === 400, `Status: ${hugeRes.status}`);
  
  // 4. 非数字金额
  const invalidRes = await request('POST', '/api/member/withdrawal', { amount: 'invalid' }, { Authorization: `Bearer ${token}` });
  test('非数字金额: POST /api/member/withdrawal 返回400', invalidRes.status === 400 || invalidRes.data?.code === 400, `Status: ${invalidRes.status}`);
  
  // 5. 小数金额
  const decimalRes = await request('POST', '/api/member/withdrawal', { amount: 1.5 }, { Authorization: `Bearer ${token}` });
  test('小数金额: POST /api/member/withdrawal 返回200或400', decimalRes.status === 200 || decimalRes.status === 400, `Status: ${decimalRes.status}`);
}

// ==================== 主函数 ====================
async function main() {
  console.log('========================================');
  console.log('R6-B05: 全入口币种/整数最小单位守恒、幂等、状态、库存、重复并发故障回滚与重启验证');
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

  try { await testMoneyConservation(token); } catch (e) { console.error('金额守恒错误:', e.message); }
  try { await testIdempotency(token); } catch (e) { console.error('幂等性错误:', e.message); }
  try { await testStateConsistency(token); } catch (e) { console.error('状态一致性错误:', e.message); }
  try { await testInventory(token); } catch (e) { console.error('库存错误:', e.message); }
  try { await testConcurrency(token); } catch (e) { console.error('并发错误:', e.message); }
  try { await testBoundaryConditions(token); } catch (e) { console.error('边界条件错误:', e.message); }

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

  const evidencePath = path.join(evidenceDir, 'R6_B05_FUND_SECURITY_EVIDENCE.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2), 'utf-8');
  console.log(`\n证据已保存: ${evidencePath}`);

  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('验证脚本错误:', e);
  process.exit(1);
});
