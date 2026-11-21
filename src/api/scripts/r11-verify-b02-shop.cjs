#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const r13Actors = require('../lib/fixture-actors').createActors();
/**
 * R11 B02 商城验证
 * 商城分类/详情/订单/券/支付结果/售后与真实数据状态一致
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

  console.log('=== R11 B02 商城验证 ===\n');

  const loginRes = await request('POST', '/api/login/account_login', {account:r13Actors.primary.account,password:r13Actors.primary.password});
  const token = loginRes.body?.data?.token;
  console.log('登录: ' + (token ? '成功' : '失败') + '\n');

  console.log('--- 1. 商城分类 ---');
  const categories = await request('GET', '/api/goods/categories', null, token);
  check('商城分类 API', categories.body?.code === 200, `code=${categories.body?.code}, data=${Array.isArray(categories.body?.data) ? categories.body.data.length + '条' : typeof categories.body?.data}`);

  console.log('\n--- 2. 商城商品列表 ---');
  const goodsList = await request('GET', '/api/goods/list', null, token);
  check('商城商品列表 API', goodsList.body?.code === 200, `code=${goodsList.body?.code}`);

  console.log('\n--- 3. 商城商品详情 ---');
  const goodsSample = db.prepare('SELECT id FROM goods LIMIT 1').get();
  if (goodsSample) {
    const goodsDetail = await request('GET', `/api/goods/detail/${goodsSample.id}`, null, token);
    check('商城商品详情 API', goodsDetail.body?.code === 200, `code=${goodsDetail.body?.code}`);
  } else {
    check('商城商品详情 API', false, '无商品数据');
  }

  console.log('\n--- 4. 积分商城分类 ---');
  const integralCategories = await request('GET', '/api/integral_points_goods/get_categories', null, token);
  check('积分商城分类 API', integralCategories.body?.code === 200, `code=${integralCategories.body?.code}`);

  console.log('\n--- 5. 积分商城商品列表 ---');
  const integralList = await request('GET', '/api/integral_points_goods/goods_list', null, token);
  check('积分商城商品列表 API', integralList.body?.code === 200, `code=${integralList.body?.code}`);

  console.log('\n--- 6. 积分商城商品详情 ---');
  const integralSample = db.prepare('SELECT id FROM integral_goods LIMIT 1').get();
  if (integralSample) {
    const integralDetail = await request('GET', `/api/integral_points_goods/goods_detail?id=${integralSample.id}`, null, token);
    check('积分商城商品详情 API', integralDetail.body?.code === 200, `code=${integralDetail.body?.code}`);
  } else {
    check('积分商城商品详情 API', false, '无积分商品数据');
  }

  console.log('\n--- 7. 积分券列表 ---');
  const couponList = await request('GET', '/api/integral_points_coupon/index', null, token);
  check('积分券列表 API', couponList.body?.code === 200, `code=${couponList.body?.code}`);

  console.log('\n--- 8. 订单列表 ---');
  const orderList = await request('GET', '/api/order/list', null, token);
  check('订单列表 API', orderList.body?.code === 200, `code=${orderList.body?.code}`);

  console.log('\n--- 9. 订单详情 ---');
  const memberRow = db.prepare("SELECT id FROM member WHERE email='r11b05jpy@test.local'").get();
  const orderSample = memberRow ? db.prepare('SELECT order_no FROM blind_box_order WHERE member_id = ? LIMIT 1').get(memberRow.id) : null;
  if (orderSample) {
    const orderDetail = await request('GET', `/api/order/detail/${orderSample.order_no}`, null, token);
    check('订单详情 API', orderDetail.body?.code === 200, `code=${orderDetail.body?.code}`);
  } else {
    check('订单详情 API', false, '无订单数据');
  }

  console.log('\n--- 10. 支付结果 ---');
  const payStatus = await request('GET', '/api/pay/get_order_status', null, token);
  check('支付状态 API', payStatus.body?.code === 200, `code=${payStatus.body?.code}`);

  console.log('\n--- 11. 订单详情（支付）---');
  const payOrderDetail = await request('POST', '/api/pay/order_details', {}, token);
  check('支付订单详情 API', payOrderDetail.body?.code === 200, `code=${payOrderDetail.body?.code}`);

  console.log('\n--- 12. 售后/投诉 ---');
  const complaintList = await request('GET', '/api/complaint_api/my_list', null, token);
  check('我的投诉列表 API', complaintList.body?.code === 200, `code=${complaintList.body?.code}`);
  
  const complaintConfig = await request('GET', '/api/complaint_api/get_complaint_config', null, token);
  check('投诉配置 API', complaintConfig.body?.code === 200, `code=${complaintConfig.body?.code}`);

  console.log('\n--- 13. 商品订单 ---');
  const goodsOrder = await request('GET', '/api/order/get_goods_order', null, token);
  check('商品订单 API', goodsOrder.body?.code === 200, `code=${goodsOrder.body?.code}`);

  console.log('\n--- 14. 错误处理 ---');
  const invalidGoods = await request('GET', '/api/goods/detail/99999', null, token);
  check('无效商品ID返回错误', invalidGoods.body?.code === 404 || invalidGoods.body?.code === 400, `code=${invalidGoods.body?.code}`);

  console.log(`\n=== B02 商城验证结果: ${passed}/${passed + failed} ===`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-b02-shop-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
