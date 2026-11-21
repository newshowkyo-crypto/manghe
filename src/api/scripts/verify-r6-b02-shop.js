const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-B02: 商城分类详情/订单/券/支付结果/售后验证
 * 验证商城模块的 API 端点是否与真实数据状态一致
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

// ==================== 商品分类 ====================
async function testGoodsCategories(token) {
  console.log('\n=== 商品分类 ===');
  
  // 1. 获取商品分类
  const catRes = await request('GET', '/api/common/get_goods_menu');
  test('分类: GET /api/common/get_goods_menu 返回200', catRes.status === 200, `Status: ${catRes.status}`);
  test('分类: 返回数组', Array.isArray(catRes.data?.data), 'data不是数组');
  
  // 2. 获取商品列表（POST）
  const listRes = await request('POST', '/api/common/get_goods_list', {
    page: 1,
    limit: 20,
  });
  test('列表(POST): POST /api/common/get_goods_list 返回200', listRes.status === 200, `Status: ${listRes.status}`);
  test('列表(POST): 返回数组', Array.isArray(listRes.data?.data), 'data不是数组');
  
  // 3. 获取商品列表（GET）
  const listGetRes = await request('GET', '/api/common/get_goods_list?page=1&limit=20');
  test('列表(GET): GET /api/common/get_goods_list 返回200', listGetRes.status === 200, `Status: ${listGetRes.status}`);
  test('列表(GET): 返回数组', Array.isArray(listGetRes.data?.data), 'data不是数组');
  
  // 4. 按分类获取商品列表
  if (catRes.data?.data?.length > 0) {
    const catId = catRes.data.data[0].id;
    const catListRes = await request('GET', `/api/common/get_goods_list?category_id=${catId}&page=1&limit=20`);
    test('分类列表: GET /api/common/get_goods_list?category_id=X 返回200', catListRes.status === 200, `Status: ${catListRes.status}`);
  }
  
  // 5. 获取商品详情
  const goodsList = listGetRes.data?.data;
  if (goodsList && goodsList.length > 0) {
    const goodsId = goodsList[0].id;
    const detailRes = await request('GET', `/api/common/get_goods_info?id=${goodsId}`);
    test('详情: GET /api/common/get_goods_info 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
    test('详情: 包含name字段', detailRes.data?.data?.name !== undefined, '缺少name字段');
    test('详情: 包含price字段', detailRes.data?.data?.price !== undefined, '缺少price字段');
  }
  
  // 6. 商品路由
  const goodsCatRes = await request('GET', '/api/goods/categories');
  test('商品分类: GET /api/goods/categories 返回200', goodsCatRes.status === 200, `Status: ${goodsCatRes.status}`);
  
  const goodsListRes = await request('GET', '/api/goods/list?page=1&limit=20');
  test('商品列表: GET /api/goods/list 返回200', goodsListRes.status === 200, `Status: ${goodsListRes.status}`);
  
  // 7. 广告
  const advertRes = await request('GET', '/api/common/get_advert?type=3');
  test('广告: GET /api/common/get_advert 返回200', advertRes.status === 200, `Status: ${advertRes.status}`);
}

// ==================== 订单流程 ====================
async function testOrderFlow(token) {
  console.log('\n=== 订单流程 ===');
  
  // 1. 获取商品列表
  const goodsRes = await request('GET', '/api/common/get_goods_list?page=1&limit=20');
  const goods = goodsRes.data?.data || [];
  
  if (goods.length > 0) {
    const goodsItem = goods[0];
    
    // 2. 获取用户地址
    const addressRes = await request('GET', '/api/member/my_address', null, { Authorization: `Bearer ${token}` });
    test('地址: GET /api/member/my_address 返回200', addressRes.status === 200, `Status: ${addressRes.status}`);
    test('地址: 返回数组', Array.isArray(addressRes.data?.data), 'data不是数组');
    
    // 3. 创建商品订单（购买到仓库）
    const buyRes = await request('POST', '/api/pay/buy_goods_to_warehouse', {
      goods_id: goodsItem.id,
      count: 1,
    }, { Authorization: `Bearer ${token}` });
    test('购买: POST /api/pay/buy_goods_to_warehouse 返回200', buyRes.status === 200, `Status: ${buyRes.status}`);
    test('购买: 返回balance', buyRes.data?.data?.balance !== undefined, '缺少balance字段');
    
    // 4. 获取商品订单列表
    const orderListRes = await request('GET', '/api/order/get_goods_order?page=1&status=0', null, { Authorization: `Bearer ${token}` });
    test('订单列表: GET /api/order/get_goods_order 返回200', orderListRes.status === 200, `Status: ${orderListRes.status}`);
    test('订单列表: 返回数组', Array.isArray(orderListRes.data?.data), 'data不是数组');
    
    // 5. 获取商品订单详情
    if (orderListRes.data?.data?.length > 0) {
      const orderId = orderListRes.data.data[0].id;
      const orderDetailRes = await request('GET', `/api/order/get_goods_order_info?order_id=${orderId}`, null, { Authorization: `Bearer ${token}` });
      test('订单详情: GET /api/order/get_goods_order_info 返回200', orderDetailRes.status === 200, `Status: ${orderDetailRes.status}`);
      test('订单详情: 包含goods_name', orderDetailRes.data?.data?.goods_name !== undefined, '缺少goods_name字段');
    }
    
    // 6. 订单列表（order-ext）
    const orderExtListRes = await request('GET', '/api/order/list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
    test('订单列表(扩展): GET /api/order/list 返回200', orderExtListRes.status === 200, `Status: ${orderExtListRes.status}`);
  }
  
  // 7. 盲盒订单
  const blindOrderRes = await request('GET', '/api/order/my_orders?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('盲盒订单: GET /api/order/my_orders 返回200', blindOrderRes.status === 200, `Status: ${blindOrderRes.status}`);
  
  // 8. 支付订单状态
  const statusRes = await request('GET', '/api/pay/get_order_status?order_no=test', null, { Authorization: `Bearer ${token}` });
  test('订单状态: GET /api/pay/get_order_status 返回200', statusRes.status === 200, `Status: ${statusRes.status}`);
}

// ==================== 优惠券 ====================
async function testCoupon(token) {
  console.log('\n=== 优惠券 ===');
  
  // 1. 获取我的优惠券
  const myCouponRes = await request('GET', '/api/member/get_my_coupon', null, { Authorization: `Bearer ${token}` });
  test('我的券: GET /api/member/get_my_coupon 返回200', myCouponRes.status === 200, `Status: ${myCouponRes.status}`);
  
  // 2. 获取商店优惠券列表
  const shopCouponRes = await request('GET', '/api/common/get_shop_coupons');
  test('商店券: GET /api/common/get_shop_coupons 返回200', shopCouponRes.status === 200, `Status: ${shopCouponRes.status}`);
  test('商店券: 返回数组', Array.isArray(shopCouponRes.data?.data), 'data不是数组');
  
  // 3. 获取商店优惠券信息
  if (shopCouponRes.data?.data?.length > 0) {
    const couponId = shopCouponRes.data.data[0].id;
    const couponInfoRes = await request('GET', `/api/common/get_shop_coupon_info?id=${couponId}`);
    test('券详情: GET /api/common/get_shop_coupon_info 返回200', couponInfoRes.status === 200, `Status: ${couponInfoRes.status}`);
  }
  
  // 4. 领取优惠券
  if (shopCouponRes.data?.data?.length > 0) {
    const couponId = shopCouponRes.data.data[0].id;
    const claimRes = await request('POST', '/api/common/get_coupon', {
      coupon_id: couponId,
    }, { Authorization: `Bearer ${token}` });
    test('领券: POST /api/common/get_coupon 返回200', claimRes.status === 200, `Status: ${claimRes.status}`);
  }
  
  // 5. 积分优惠券
  const integralCouponRes = await request('GET', '/api/integral_points_coupon/index', null, { Authorization: `Bearer ${token}` });
  test('积分券: GET /api/integral_points_coupon/index 返回200', integralCouponRes.status === 200, `Status: ${integralCouponRes.status}`);
}

// ==================== 支付结果 ====================
async function testPaymentResult(token) {
  console.log('\n=== 支付结果 ===');
  
  // 1. 投诉配置（支付结果页需要）
  const complaintRes = await request('GET', '/api/complaint_api/get_complaint_config', null, { Authorization: `Bearer ${token}` });
  test('投诉配置: GET /api/complaint_api/get_complaint_config 返回200', complaintRes.status === 200, `Status: ${complaintRes.status}`);
  
  // 2. 前台按钮
  const buttonsRes = await request('GET', '/api/common/get_front_buttons?scene=payment_result');
  test('前台按钮: GET /api/common/get_front_buttons 返回200', buttonsRes.status === 200, `Status: ${buttonsRes.status}`);
  
  // 3. 投诉详情
  const complaintDetailRes = await request('GET', '/api/complaint_api/detail?id=1', null, { Authorization: `Bearer ${token}` });
  test('投诉详情: GET /api/complaint_api/detail 返回200', complaintDetailRes.status === 200, `Status: ${complaintDetailRes.status}`);
  
  // 4. 协议
  const agreementRes = await request('GET', '/api/common/get_agreement?name=delivery_rule');
  test('协议: GET /api/common/get_agreement?name=delivery_rule 返回200', agreementRes.status === 200, `Status: ${agreementRes.status}`);
}

// ==================== 售后 ====================
async function testAfterSale(token) {
  console.log('\n=== 售后 ===');
  
  // 1. 投诉列表
  const complaintListRes = await request('GET', '/api/complaint_api/my_list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('投诉列表: GET /api/complaint_api/my_list 返回200', complaintListRes.status === 200, `Status: ${complaintListRes.status}`);
  
  // 2. 投诉订单列表
  const orderListRes = await request('GET', '/api/complaint_api/order_list?page=1&limit=100', null, { Authorization: `Bearer ${token}` });
  test('投诉订单: GET /api/complaint_api/order_list 返回200', orderListRes.status === 200, `Status: ${orderListRes.status}`);
  
  // 3. 取消订单
  const cancelRes = await request('POST', '/api/order/cancel/test_order', null, { Authorization: `Bearer ${token}` });
  test('取消订单: POST /api/order/cancel 返回200', cancelRes.status === 200, `Status: ${cancelRes.status}`);
  
  // 4. 确认收货
  const confirmRes = await request('POST', '/api/order/confirm_receipt', {
    order_no: 'test_order',
  }, { Authorization: `Bearer ${token}` });
  test('确认收货: POST /api/order/confirm_receipt 返回200', confirmRes.status === 200, `Status: ${confirmRes.status}`);
}

// ==================== 积分商品 ====================
async function testIntegralGoods(token) {
  console.log('\n=== 积分商品 ===');
  
  // 1. 积分商品分类
  const catRes = await request('GET', '/api/integral_points_goods/get_categories', null, { Authorization: `Bearer ${token}` });
  test('积分分类: GET /api/integral_points_goods/get_categories 返回200', catRes.status === 200, `Status: ${catRes.status}`);
  
  // 2. 积分商品列表
  const listRes = await request('GET', '/api/integral_points_goods/goods_list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('积分列表: GET /api/integral_points_goods/goods_list 返回200', listRes.status === 200, `Status: ${listRes.status}`);
  
  // 3. 积分商品详情
  if (listRes.data?.data?.length > 0) {
    const goodsId = listRes.data.data[0].id;
    const detailRes = await request('GET', `/api/integral_points_goods/goods_detail?id=${goodsId}`, null, { Authorization: `Bearer ${token}` });
    test('积分详情: GET /api/integral_points_goods/goods_detail 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
  }
  
  // 4. 积分优惠券详情
  const couponRes = await request('GET', '/api/integral_points_coupon/detail?id=1', null, { Authorization: `Bearer ${token}` });
  test('积分券详情: GET /api/integral_points_coupon/detail 返回200', couponRes.status === 200, `Status: ${couponRes.status}`);
}

// ==================== 主函数 ====================
async function main() {
  console.log('========================================');
  console.log('R6-B02: 商城分类详情/订单/券/支付结果/售后验证');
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

  try { await testGoodsCategories(token); } catch (e) { console.error('商品分类错误:', e.message); }
  try { await testOrderFlow(token); } catch (e) { console.error('订单流程错误:', e.message); }
  try { await testCoupon(token); } catch (e) { console.error('优惠券错误:', e.message); }
  try { await testPaymentResult(token); } catch (e) { console.error('支付结果错误:', e.message); }
  try { await testAfterSale(token); } catch (e) { console.error('售后错误:', e.message); }
  try { await testIntegralGoods(token); } catch (e) { console.error('积分商品错误:', e.message); }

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

  const evidencePath = path.join(evidenceDir, 'R6_B02_SHOP_EVIDENCE.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2), 'utf-8');
  console.log(`\n证据已保存: ${evidencePath}`);

  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('验证脚本错误:', e);
  process.exit(1);
});
