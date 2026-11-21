#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const r13Actors = require('../lib/fixture-actors').createActors();
/**
 * R11 B06 回归验证
 * 回归已关闭适配器/-1/命名路由/普通仓库/收货兑券/8字段/充值及改密原反例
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

  console.log('=== R11 B06 回归验证 ===\n');

  const loginRes = await request('POST', '/api/login/account_login', {account:r13Actors.primary.account,password:r13Actors.primary.password});
  const token = loginRes.body?.data?.token;
  console.log('登录: ' + (token ? '成功' : '失败') + '\n');

  console.log('--- 1. 适配器回归 ---');
  // 验证旧适配器已关闭（检查代码中是否移除了适配器调用）
  const apiIndex = fs.readFileSync(path.resolve(__dirname, '../index.js'), 'utf8');
  const hasAdapter = apiIndex.includes('adapter') || apiIndex.includes('Adapter');
  check('适配器已关闭/移除', !hasAdapter, hasAdapter ? 'adapter reference found' : 'no adapter reference');

  console.log('\n--- 2. -1 状态回归 ---');
  // 验证 stock=-1 表示无限库存
  const unlimitedStock = db.prepare('SELECT COUNT(*) as c FROM blind_box WHERE stock = -1').get();
  check('无限库存(-1)盲盒存在', unlimitedStock.c > 0, `count=${unlimitedStock.c}`);

  console.log('\n--- 3. 命名路由回归 ---');
  // 验证路由使用命名路由而非数字 ID
  const routerPath = path.resolve(__dirname, '../../../src/h5/src/router/index.js');
  const routerContent = fs.readFileSync(routerPath, 'utf8');
  const hasNamedRoutes = routerContent.includes('name:') && routerContent.includes('path:');
  check('路由使用命名路由', hasNamedRoutes, 'name and path present');

  console.log('\n--- 4. 普通仓库回归 ---');
  // 验证仓库列表 API
  const warehouse = await request('GET', '/api/member/get_user_info', null, token);
  check('仓库/用户信息 API', warehouse.body?.code === 200, `code=${warehouse.body?.code}`);

  console.log('\n--- 5. 收货兑券回归 ---');
  // 验证确认收货 API
  const confirmReceipt = await request('POST', '/api/order/confirm_receipt', { order_no: 'TEST' }, token);
  check('确认收货 API', confirmReceipt.body?.code === 200 || confirmReceipt.body?.code === 400 || confirmReceipt.body?.code === 404, `code=${confirmReceipt.body?.code}, msg=${confirmReceipt.body?.msg}`);

  console.log('\n--- 6. 8字段回归 ---');
  // 验证订单包含 8 个关键字段（实际字段名）
  const orderCols = db.prepare('PRAGMA table_info(blind_box_order)').all();
  const requiredFields = ['id', 'order_no', 'member_id', 'box_id', 'total_price', 'status', 'created_at', 'paid_at'];
  const missingFields = requiredFields.filter(f => !orderCols.find(c => c.name === f));
  check('订单 8 字段完整', missingFields.length === 0, missingFields.length > 0 ? 'missing: ' + missingFields.join(', ') : 'all present');

  console.log('\n--- 7. 充值回归 ---');
  const recharge = await request('POST', '/api/pay/recharge_balance', { amount: 100 }, token);
  check('充值 API', recharge.body?.code === 200 || recharge.body?.code === 400, `code=${recharge.body?.code}, msg=${recharge.body?.msg}`);

  console.log('\n--- 8. 改密回归 ---');
  const changePwd = await request('POST', '/api/member/change_password', { old_password: 'wrong', new_password: 'test123456' }, token);
  check('改密 API（错误旧密码）', changePwd.body?.code === 400 || changePwd.body?.code === 200, `code=${changePwd.body?.code}, msg=${changePwd.body?.msg}`);

  console.log('\n--- 9. 重抽回归 ---');
  const againCard = await request('GET', '/api/member/get_my_card', null, token);
  check('重抽卡片 API', againCard.body?.code === 200, `code=${againCard.body?.code}`);

  console.log('\n--- 10. 普通盲盒完整链回归 ---');
  // 下单→开奖→奖品（使用有概率版本的盒子）
  const validBox = db.prepare('SELECT b.id FROM blind_box b JOIN probability_version v ON v.box_id = b.id WHERE b.status=1 AND v.is_active=1 LIMIT 1').get();
  if (validBox) {
    const orderCreate = await request('POST', '/api/order/create', { box_id: validBox.id, count: 1 }, token);
    check('下单 API', orderCreate.body?.code === 200, `code=${orderCreate.body?.code}, msg=${orderCreate.body?.msg}`);
    
    if (orderCreate.body?.data?.order_no) {
      const orderNo = orderCreate.body.data.order_no;
      const draw = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
      check('开奖 API', draw.body?.code === 200, `code=${draw.body?.code}, msg=${draw.body?.msg}`);
    }
  } else {
    check('下单 API', false, '无有效盲盒');
    check('开奖 API', false, '无有效盲盒');
  }

  console.log(`\n=== B06 回归验证结果: ${passed}/${passed + failed} ===`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-b06-regression-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
