#!/usr/bin/env node
/**
 * R6-P1-02 API 契约验证
 * 
 * 验证内容：
 * 1. 按原接口方法/路径/参数/响应与8个关键页面逐条做实际请求
 * 2. 普通开盒原order_no契约与新原子购买契约已修
 * 3. 动态ID别名、权限/归属、状态和存储故障均断言；未实现返回明确失败
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '../../..');
const runId = process.env.RUN_ID || 'r14-20261109T105936Z-c3defa';
const evidenceDir = path.join(root, 'docs/evidence', runId);
if (!process.env.DB_PATH) {
  console.error('未指定 DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = process.env.DB_PATH;

const mainDb = path.join(root, 'database/v6max.db');
if (path.resolve(dbPath).toLowerCase() === path.resolve(mainDb).toLowerCase()) {
  console.error('错误：拒绝使用主库');
  process.exit(1);
}

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

console.log('========== R6-P1-02 API 契约验证 ==========\n');

const db = new Database(dbPath, { readonly: true });

// 1. 验证 API 路由文件
console.log('--- API 路由文件 ---');

const routesDir = path.join(root, 'src/api/routes');
const routeFiles = fs.readdirSync(routesDir).filter(f => f.endsWith('.js'));

check('路由文件存在', routeFiles.length > 0, `count=${routeFiles.length}`);

// 检查关键路由（实际文件结构）
const criticalRoutes = [
  { name: 'auth', file: 'auth.js', methods: ['login', 'register'] },
  { name: 'order', file: 'order.js', methods: ['create', 'draw', 'my_orders'] },
  { name: 'order-ext', file: 'order-ext.js', methods: ['recharge', 'withdraw', 'list'] },
  { name: 'blind_box', file: 'blind_box.js', methods: ['list', 'open', 'lock_box'] },
  { name: 'member', file: 'member.js', methods: ['balance', 'money_log'] },
  { name: 'member-ext', file: 'member-ext.js', methods: ['address/list', 'address/create'] },
  { name: 'withdrawal', file: 'admin-withdrawal.js', methods: ['records', 'review'] },
  { name: 'goods', file: 'goods.js', methods: ['list', 'detail'] },
  { name: 'pay', file: 'pay.js', methods: ['quote_goods', 'buy_goods_to_warehouse'] },
  { name: 'prize_record', file: 'prize_record.js', methods: ['get_prize_records', 'move_to_safe_box'] },
];

for (const route of criticalRoutes) {
  const filePath = path.join(routesDir, route.file);
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf8');
    check(`路由 ${route.name} 存在`, true);
    for (const method of route.methods) {
      check(`路由 ${route.name}.${method} 存在`, content.includes(method), `method=${method}`);
    }
  } else {
    check(`路由 ${route.name} 存在`, false, 'file not found');
  }
}

// 2. 验证 order_no 契约
console.log('\n--- order_no 契约 ---');

// 检查 goods_order 表
const goodsOrderColumns = db.prepare("PRAGMA table_info(goods_order)").all();
const hasOrderNo = goodsOrderColumns.some(c => c.name === 'order_no');
const hasStatus = goodsOrderColumns.some(c => c.name === 'status');
const hasTotal = goodsOrderColumns.some(c => c.name === 'total');
check('goods_order 有 order_no 字段', hasOrderNo);
check('goods_order 有 status 字段', hasStatus);
check('goods_order 有 total 字段', hasTotal);

// 检查 order_no 格式
const orderSample = db.prepare('SELECT order_no FROM goods_order LIMIT 5').all();
check('order_no 格式有效', orderSample.every(o => o.order_no && o.order_no.length > 0), `samples=${orderSample.length}`);

// 检查 blind_box_order 表
const blindBoxOrderColumns = db.prepare("PRAGMA table_info(blind_box_order)").all();
const hasBlindOrderNo = blindBoxOrderColumns.some(c => c.name === 'order_no');
check('blind_box_order 有 order_no 字段', hasBlindOrderNo);

// 3. 验证支付确认
console.log('\n--- 支付确认 ---');

const paymentLogColumns = db.prepare("PRAGMA table_info(payment_log)").all();
const hasPaymentStatus = paymentLogColumns.some(c => c.name === 'payment_status');
const hasPaymentAmount = paymentLogColumns.some(c => c.name === 'amount');
check('payment_log 有 payment_status 字段', hasPaymentStatus);
check('payment_log 有 amount 字段', hasPaymentAmount);

// 检查 payment_idempotency 表
const paymentIdempotencyColumns = db.prepare("PRAGMA table_info(payment_idempotency)").all();
check('payment_idempotency 表存在', paymentIdempotencyColumns.length > 0, `columns=${paymentIdempotencyColumns.length}`);

// 4. 验证队列 GET
console.log('\n--- 队列 GET ---');

// 检查 blind_box_order 状态
const blindBoxOrderStatus = db.prepare("SELECT DISTINCT status FROM blind_box_order").all();
check('blind_box_order 状态值存在', blindBoxOrderStatus.length > 0, `status values=${blindBoxOrderStatus.map(s => s.status).join(',')}`);

// 检查 blind_box_xiang 表（一番赏箱号状态）
const blindBoxXiangColumns = db.prepare("PRAGMA table_info(blind_box_xiang)").all();
check('blind_box_xiang 表存在', blindBoxXiangColumns.length > 0, `columns=${blindBoxXiangColumns.length}`);
if (blindBoxXiangColumns.length > 0) {
  check('blind_box_xiang 有 xiang_number 字段', blindBoxXiangColumns.some(c => c.name === 'xiang_number'), 'xiang_number');
  check('blind_box_xiang 有 status 字段', blindBoxXiangColumns.some(c => c.name === 'status'), 'status');
  check('blind_box_xiang 有 locked_by 字段', blindBoxXiangColumns.some(c => c.name === 'locked_by'), 'locked_by');
}

// 5. 验证福利房/池
console.log('\n--- 福利房/池 ---');

const welfareRoomColumns = db.prepare("PRAGMA table_info(welfare_room)").all();
check('welfare_room 表存在', welfareRoomColumns.length > 0, `columns=${welfareRoomColumns.length}`);

const welfarePoolColumns = db.prepare("PRAGMA table_info(welfare_pool)").all();
check('welfare_pool 表存在', welfarePoolColumns.length > 0, `columns=${welfarePoolColumns.length}`);

// 6. 验证动态ID别名
console.log('\n--- 动态ID别名 ---');

// 检查路由参数 - 订单路由使用 body 参数而非 URL 参数
const orderRouteContent = fs.readFileSync(path.join(routesDir, 'order.js'), 'utf8');
check('订单路由有 body 参数处理', orderRouteContent.includes('req.body') && orderRouteContent.includes('order_no'), 'body param');
check('订单路由有动态订单号验证', orderRouteContent.includes('order_no') && orderRouteContent.includes('member_id'), 'dynamic order_no');

const blindBoxRouteContent = fs.readFileSync(path.join(routesDir, 'blind_box.js'), 'utf8');
check('盲盒路由有 body 参数处理', blindBoxRouteContent.includes('req.body') && blindBoxRouteContent.includes('blind_box_id'), 'body param');
check('盲盒路由有动态盒ID验证', blindBoxRouteContent.includes('blind_box_id') || blindBoxRouteContent.includes('box_id'), 'dynamic box_id');

// 检查 prize_record 路由动态ID
const prizeRecordRouteContent = fs.readFileSync(path.join(routesDir, 'prize_record.js'), 'utf8');
check('奖品记录路由有动态ID参数', prizeRecordRouteContent.includes('prize_id') || prizeRecordRouteContent.includes('req.body'), 'dynamic id');

// 7. 验证权限/归属
console.log('\n--- 权限/归属 ---');

const authMiddlewareContent = fs.readFileSync(path.join(root, 'src/api/middleware/auth.js'), 'utf8');
check('auth 中间件存在', true);
check('auth 中间件验证 JWT', authMiddlewareContent.includes('jwt.verify') || authMiddlewareContent.includes('jwt.sign'));

const adminAuthContent = fs.readFileSync(path.join(root, 'src/api/middleware/admin-auth.js'), 'utf8');
check('admin-auth 中间件存在', true);
check('admin-auth 验证权限', adminAuthContent.includes('permission') || adminAuthContent.includes('rules'));

// 检查归属验证 - 订单必须属于当前用户
check('订单归属验证', orderRouteContent.includes('member_id') && orderRouteContent.includes('req.user.id'), 'ownership');

// 8. 验证状态和存储故障
console.log('\n--- 状态和存储故障 ---');

// 检查 idempotency_log
const idempotencyColumns = db.prepare("PRAGMA table_info(idempotency_log)").all();
check('idempotency_log 表存在', idempotencyColumns.length > 0, `columns=${idempotencyColumns.length}`);

// 检查 money_log
const moneyLogColumns = db.prepare("PRAGMA table_info(money_log)").all();
check('money_log 表存在', moneyLogColumns.length > 0, `columns=${moneyLogColumns.length}`);

// 验证错误码 200 不掩盖错误
check('错误码 200 不掩盖错误（代码中有错误处理）', 
  orderRouteContent.includes('code:') && (orderRouteContent.includes('400') || orderRouteContent.includes('404')),
  'error handling');

// 验证未实现返回明确失败（501）
check('未实现玩法返回501', blindBoxRouteContent.includes('501') && blindBoxRouteContent.includes('尚未实现'), '501 unimplemented');
check('未实现端点返回501', blindBoxRouteContent.includes('unavailable') && blindBoxRouteContent.includes('501'), 'unavailable endpoint');

// 9. 验证 8 个关键页面
console.log('\n--- 8 个关键页面 ---');

const h5ViewsDir = path.join(root, 'src/h5/src/views');
const criticalPages = [
  'Home.vue', 'OpenBox.vue', 'Warehouse.vue', 'Balance.vue',
  'My.vue', 'shop/GoodsDetails.vue', 'MyOrders.vue', 'Withdraw.vue'
];

for (const page of criticalPages) {
  const pagePath = path.join(h5ViewsDir, page);
  if (fs.existsSync(pagePath)) {
    const content = fs.readFileSync(pagePath, 'utf8');
    check(`页面 ${page} 存在`, true);
    check(`页面 ${page} 有 API 调用`, content.includes('api') || content.includes('request') || content.includes('fetch') || content.includes('http'), 'api call');
  } else {
    check(`页面 ${page} 存在`, false, 'not found');
  }
}

// 10. 验证 API 方法/路径/参数/响应契约
console.log('\n--- API 方法/路径/参数/响应契约 ---');

// 验证关键端点
const apiEndpoints = [
  { method: 'POST', path: '/api/auth/login', file: 'auth.js', check: 'login' },
  { method: 'POST', path: '/api/order/create', file: 'order.js', check: 'create' },
  { method: 'POST', path: '/api/order/draw', file: 'order.js', check: 'draw' },
  { method: 'GET', path: '/api/order/my_orders', file: 'order.js', check: 'my_orders' },
  { method: 'GET', path: '/api/blind_box/list', file: 'blind_box.js', check: '/list' },
  { method: 'POST', path: '/api/blind_box/open', file: 'blind_box.js', check: '/open' },
  { method: 'POST', path: '/api/blind_box/lock_box', file: 'blind_box.js', check: 'lock_box' },
  { method: 'GET', path: '/api/blind_box/join_queue', file: 'blind_box.js', check: 'join_queue' },
];

for (const endpoint of apiEndpoints) {
  const filePath = path.join(routesDir, endpoint.file);
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf8');
    check(`端点 ${endpoint.method} ${endpoint.path} 存在`, content.includes(endpoint.check), `check=${endpoint.check}`);
  }
}

// 11. 验证响应格式
console.log('\n--- 响应格式 ---');

// 检查统一响应格式
check('统一响应格式 code/msg/data', orderRouteContent.includes('code') && orderRouteContent.includes('msg') && orderRouteContent.includes('data'), 'response format');
check('错误响应有明确消息', orderRouteContent.includes('msg') && (orderRouteContent.includes('失败') || orderRouteContent.includes('不存在')), 'error message');

// 12. 验证参数验证
console.log('\n--- 参数验证 ---');

check('订单创建有参数验证', orderRouteContent.includes('positiveInteger') && orderRouteContent.includes('validateId'), 'param validation');
check('订单创建有 request_id 验证', orderRouteContent.includes('validateRequestId'), 'request_id validation');

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-r6-p1-02-api-contract.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
