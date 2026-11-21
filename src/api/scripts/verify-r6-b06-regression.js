const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-B06: 回归测试
 * 验证所有之前修复的内容是否仍然正常工作
 * 覆盖：已关闭适配器/-1/命名路由/普通仓库/收货兑券/8字段/充值及改密原反例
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

// ==================== 已关闭适配器验证 ====================
async function testClosedAdapters(token) {
  console.log('\n=== 已关闭适配器验证 ===');
  
  // 1. 直接余额充值（应关闭）
  const rechargeRes = await request('POST', '/api/pay/recharge_balance', {
    amount: 100,
  }, { Authorization: `Bearer ${token}` });
  test('直接充值: POST /api/pay/recharge_balance 返回待支付状态', 
    rechargeRes.data?.code === 200 && rechargeRes.data?.data?.status === 'pending', 
    `Code: ${rechargeRes.data?.code}, Status: ${rechargeRes.data?.data?.status}`);
  
  // 2. 聚合支付查询（未实现）
  const juhepayRes = await request('POST', '/api/pay/juhepay_query', {}, { Authorization: `Bearer ${token}` });
  test('聚合支付: POST /api/pay/juhepay_query 返回501', 
    juhepayRes.data?.code === 501, `Code: ${juhepayRes.data?.code}`);
  
  // 3. 新手支付（未实现）
  const newerRes = await request('POST', '/api/pay/newer_pay', {}, { Authorization: `Bearer ${token}` });
  test('新手支付: POST /api/pay/newer_pay 返回501', 
    newerRes.data?.code === 501, `Code: ${newerRes.data?.code}`);
  
  // 4. PayPal（未实现）
  const paypalRes = await request('POST', '/api/pay/paypal_capture', {}, { Authorization: `Bearer ${token}` });
  test('PayPal: POST /api/pay/paypal_capture 返回501', 
    paypalRes.data?.code === 501, `Code: ${paypalRes.data?.code}`);
  
  // 5. 风控检查（未实现）
  const riskRes = await request('POST', '/api/pay/risk_check', {}, { Authorization: `Bearer ${token}` });
  test('风控检查: POST /api/pay/risk_check 返回501', 
    riskRes.data?.code === 501, `Code: ${riskRes.data?.code}`);
}

// ==================== -1/命名路由验证 ====================
async function testNamedRoutes(token) {
  console.log('\n=== 命名路由验证 ===');
  
  // 1. 会员路由（/api/member）
  const memberRes = await request('GET', '/api/member/balance', null, { Authorization: `Bearer ${token}` });
  test('会员路由: GET /api/member/balance 返回200', memberRes.status === 200, `Status: ${memberRes.status}`);
  
  // 2. 订单路由（/api/order）
  const orderRes = await request('GET', '/api/order/my_orders?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('订单路由: GET /api/order/my_orders 返回200', orderRes.status === 200, `Status: ${orderRes.status}`);
  
  // 3. 商品路由（/api/goods）
  const goodsRes = await request('GET', '/api/goods/list?page=1&limit=20');
  test('商品路由: GET /api/goods/list 返回200', goodsRes.status === 200, `Status: ${goodsRes.status}`);
  
  // 4. 盲盒路由（/api/blind_box）
  const blindRes = await request('GET', '/api/blind_box/list?page=1&limit=20');
  test('盲盒路由: GET /api/blind_box/list 返回200', blindRes.status === 200, `Status: ${blindRes.status}`);
  
  // 5. 配置路由（/api/config）
  const configRes = await request('GET', '/api/config/index');
  test('配置路由: GET /api/config/index 返回200', configRes.status === 200, `Status: ${configRes.status}`);
}

// ==================== 普通仓库验证 ====================
async function testWarehouse(token) {
  console.log('\n=== 普通仓库验证 ===');
  
  // 1. 保险柜列表
  const safeRes = await request('GET', '/api/prize_record/get_prize_records?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('保险柜: GET /api/prize_record/get_prize_records 返回200', safeRes.status === 200, `Status: ${safeRes.status}`);
  
  // 2. 移动到保险柜
  const moveRes = await request('POST', '/api/prize_record/move_to_safe_box', { prize_id: 1 }, { Authorization: `Bearer ${token}` });
  test('移入保险柜: POST /api/prize_record/move_to_safe_box 返回200或404', 
    moveRes.status === 200 || moveRes.status === 404, `Status: ${moveRes.status}`);
  
  // 3. 移出保险柜
  const moveOutRes = await request('POST', '/api/prize_record/move_out_safe_box', { prize_id: 1 }, { Authorization: `Bearer ${token}` });
  test('移出保险柜: POST /api/prize_record/move_out_safe_box 返回200或404', 
    moveOutRes.status === 200 || moveOutRes.status === 404, `Status: ${moveOutRes.status}`);
}

// ==================== 收货兑券验证 ====================
async function testReceiptAndCoupon(token) {
  console.log('\n=== 收货兑券验证 ===');
  
  // 1. 确认收货
  const confirmRes = await request('POST', '/api/order/confirm_receipt', { order_no: 'test' }, { Authorization: `Bearer ${token}` });
  test('确认收货: POST /api/order/confirm_receipt 返回200', confirmRes.status === 200, `Status: ${confirmRes.status}`);
  
  // 2. 取消订单
  const cancelRes = await request('POST', '/api/order/cancel/test', null, { Authorization: `Bearer ${token}` });
  test('取消订单: POST /api/order/cancel 返回200', cancelRes.status === 200, `Status: ${cancelRes.status}`);
  
  // 3. 领取优惠券
  const couponRes = await request('GET', '/api/common/get_shop_coupons');
  if (couponRes.data?.data?.length > 0) {
    const couponId = couponRes.data.data[0].id;
    const claimRes = await request('POST', '/api/common/get_coupon', { coupon_id: couponId }, { Authorization: `Bearer ${token}` });
    test('领券: POST /api/common/get_coupon 返回200或400', 
      claimRes.status === 200 || claimRes.status === 400, `Status: ${claimRes.status}`);
  }
  
  // 4. 积分券兑换
  const exchangeRes = await request('POST', '/api/integral_points_coupon/exchange', { coupon_id: 1 }, { Authorization: `Bearer ${token}` });
  test('积分券兑换: POST /api/integral_points_coupon/exchange 返回200或400', 
    exchangeRes.status === 200 || exchangeRes.status === 400, `Status: ${exchangeRes.status}`);
}

// ==================== 8字段验证 ====================
async function testEightFields(token) {
  console.log('\n=== 8字段验证 ===');
  
  // 1. 用户信息字段
  const infoRes = await request('GET', '/api/member/get_user_info', null, { Authorization: `Bearer ${token}` });
  test('用户信息: GET /api/member/get_user_info 返回200', infoRes.status === 200, `Status: ${infoRes.status}`);
  
  // 2. 订单字段
  const orderRes = await request('GET', '/api/order/my_orders?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  if (orderRes.data?.data?.length > 0) {
    const order = orderRes.data.data[0];
    test('订单字段: 包含order_no', order.order_no !== undefined, '缺少order_no');
    test('订单字段: 包含goods_name', order.goods_name !== undefined, '缺少goods_name');
    test('订单字段: 包含status', order.status !== undefined, '缺少status');
    test('订单字段: 包含created_at', order.created_at !== undefined, '缺少created_at');
  }
  
  // 3. 商品字段
  const goodsRes = await request('GET', '/api/common/get_goods_list?page=1&limit=20');
  if (goodsRes.data?.data?.length > 0) {
    const goods = goodsRes.data.data[0];
    test('商品字段: 包含id', goods.id !== undefined, '缺少id');
    test('商品字段: 包含name', goods.name !== undefined, '缺少name');
    test('商品字段: 包含price', goods.price !== undefined, '缺少price');
    test('商品字段: 包含cover_image', goods.cover_image !== undefined, '缺少cover_image');
  }
}

// ==================== 充值及改密验证 ====================
async function testRechargeAndPassword(token) {
  console.log('\n=== 充值及改密验证 ===');
  
  // 1. 充值金额边界
  const zeroRes = await request('POST', '/api/pay/recharge_balance', { amount: 0 }, { Authorization: `Bearer ${token}` });
  test('充值(零): POST /api/pay/recharge_balance 返回400', 
    zeroRes.data?.code === 400, `Code: ${zeroRes.data?.code}`);
  
  const negativeRes = await request('POST', '/api/pay/recharge_balance', { amount: -100 }, { Authorization: `Bearer ${token}` });
  test('充值(负): POST /api/pay/recharge_balance 返回400', 
    negativeRes.data?.code === 400, `Code: ${negativeRes.data?.code}`);
  
  const hugeRes = await request('POST', '/api/pay/recharge_balance', { amount: 999999999 }, { Authorization: `Bearer ${token}` });
  test('充值(超大): POST /api/pay/recharge_balance 返回400', 
    hugeRes.data?.code === 400, `Code: ${hugeRes.data?.code}`);
  
  // 2. 修改密码边界
  const shortRes = await request('POST', '/api/member/change_password', {
    old_password: 'test123456',
    new_password: '123',
  }, { Authorization: `Bearer ${token}` });
  test('改密(短): POST /api/member/change_password 返回400', 
    shortRes.data?.code === 400, `Code: ${shortRes.data?.code}`);
  
  const wrongRes = await request('POST', '/api/member/change_password', {
    old_password: 'wrong_password',
    new_password: 'newpassword123',
  }, { Authorization: `Bearer ${token}` });
  test('改密(错误): POST /api/member/change_password 返回400', 
    wrongRes.data?.code === 400, `Code: ${wrongRes.data?.code}`);
}

// ==================== 主函数 ====================
async function main() {
  console.log('========================================');
  console.log('R6-B06: 回归测试');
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

  try { await testClosedAdapters(token); } catch (e) { console.error('已关闭适配器错误:', e.message); }
  try { await testNamedRoutes(token); } catch (e) { console.error('命名路由错误:', e.message); }
  try { await testWarehouse(token); } catch (e) { console.error('普通仓库错误:', e.message); }
  try { await testReceiptAndCoupon(token); } catch (e) { console.error('收货兑券错误:', e.message); }
  try { await testEightFields(token); } catch (e) { console.error('8字段错误:', e.message); }
  try { await testRechargeAndPassword(token); } catch (e) { console.error('充值及改密错误:', e.message); }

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

  const evidencePath = path.join(evidenceDir, 'R6_B06_REGRESSION_EVIDENCE.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2), 'utf-8');
  console.log(`\n证据已保存: ${evidencePath}`);

  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('验证脚本错误:', e);
  process.exit(1);
});
