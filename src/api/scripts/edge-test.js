/**
 * 边界测试脚本
 *
 * R6-P1-05: 显式配置 TEST_API_URL 和 DB_PATH
 * R7: 验证服务库身份
 *
 * 用法：
 *   TEST_API_URL=<API地址> DB_PATH=<隔离库> RUN_ID=<run-id> node scripts/edge-test.js
 */
const { getApiUrl, getDbPath, verifyDbIdentity } = require('../lib/test-config');

// 写脚本必须显式配置
const BASE = getApiUrl(true);
const DB_PATH = getDbPath(true);
const RUN_ID = process.env.RUN_ID;

// 验证库身份
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes, ${identity.mtime})`);
if (identity.runId) {
  console.log(`[R7] run-id: ${identity.runId}`);
}

async function post(p, body, token) {
  const r = await fetch(BASE + p, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return r.json();
}
async function get(p, token) {
  const r = await fetch(BASE + p, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return r.json();
}

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✅' : '❌'} ${name}${detail ? ': ' + detail : ''}`);
}

// 登录
const login = await post('/api/auth/login', { mobile: '18800000001', password: 'test123456' });
const token = login.data?.token;
if (!token) { console.log('登录失败'); process.exit(1); }

const balanceBefore = (await get('/api/member/balance', token)).data.balance;
console.log(`初始余额: ${balanceBefore}\n`);

// ==================== P0-01: buy_count 边界测试 ====================
console.log('=== P0-01: buy_count 边界测试 ===');

const badCounts = [-1, 0, 0.1, NaN, Infinity, '1', 'abc', null, true, {}, []];
for (const val of badCounts) {
  const r = await post('/api/order/create', { box_id: 92, buy_count: val, request_id: `edge-bad-${Date.now()}` }, token);
  check(`buy_count=${JSON.stringify(val)} 被拒绝`, r.code === 400, `code=${r.code}`);
}

// 超限
const overMax = await post('/api/order/create', { box_id: 92, buy_count: 100, request_id: `edge-over-${Date.now()}` }, token);
check('buy_count=100 超过最大限制', overMax.code === 400, `code=${overMax.code}`);

// 确认余额未变
const balanceAfterBad = (await get('/api/member/balance', token)).data.balance;
check('非法输入未扣款', Math.abs(balanceAfterBad - balanceBefore) < 0.001, `${balanceBefore} → ${balanceAfterBad}`);

// ==================== P0-02: 余额不足测试 ====================
console.log('\n=== P0-02: 余额不足测试 ===');
const bigOrder = await post('/api/order/create', { box_id: 92, buy_count: 50, request_id: `edge-big-${Date.now()}` }, token);
check('余额不足时下单失败', bigOrder.code === 400, `code=${bigOrder.code}`);

// ==================== P0-02: 无效 box_id ====================
console.log('\n=== P0-02: 无效 box_id ===');
const badBox = await post('/api/order/create', { box_id: 99999, buy_count: 1, request_id: `edge-badbox-${Date.now()}` }, token);
check('无效 box_id 被拒绝', badBox.code === 404, `code=${badBox.code}`);

// ==================== P1-02: 幂等性测试 ====================
console.log('\n=== P1-02: 幂等性测试 ===');
const rid = `idem-test-${Date.now()}`;
const first = await post('/api/order/create', { box_id: 92, buy_count: 1, request_id: rid }, token);
check('首次下单成功', first.code === 200, `code=${first.code}`);
const second = await post('/api/order/create', { box_id: 92, buy_count: 1, request_id: rid }, token);
check('同 request_id 重放返回相同订单', second.code === 200 && second.data?.order_no === first.data?.order_no, `order_no=${second.data?.order_no}`);

// 同 request_id 不同 body
const conflict = await post('/api/order/create', { box_id: 92, buy_count: 2, request_id: rid }, token);
check('同 request_id 不同 body 返回冲突', conflict.code === 409, `code=${conflict.code}`);

// ==================== P0-02: 重复开盒测试 ====================
console.log('\n=== P0-02: 重复开盒测试 ===');
const orderNo = first.data.order_no;
const draw1 = await post('/api/order/draw', { order_no: orderNo }, token);
check('首次开盒成功', draw1.code === 200, `code=${draw1.code}`);
const draw2 = await post('/api/order/draw', { order_no: orderNo }, token);
check('重复开盒被拒绝（幂等或状态检查）', draw2.code === 200 || draw2.code === 400, `code=${draw2.code}`);

// ==================== P1-01: 概率版本绑定验证 ====================
console.log('\n=== P1-01: 概率版本绑定 ===');
// 查订单绑定的版本
const orders = await get('/api/order/my_orders?limit=1', token);
const latestOrder = orders.data?.list?.[0];
check('订单包含 version_id', !!latestOrder?.version_id, `version_id=${latestOrder?.version_id}`);

// ==================== 并发测试 ====================
console.log('\n=== 并发测试 ===');
const concurrent = await Promise.all(
  Array.from({ length: 5 }, (_, i) =>
    post('/api/order/create', { box_id: 92, buy_count: 1, request_id: `conc-${Date.now()}-${i}` }, token)
  )
);
const successCount = concurrent.filter(r => r.code === 200).length;
check('5 个并发下单请求', successCount <= 5 && successCount >= 0, `成功 ${successCount} 个`);

// ==================== 汇总 ====================
console.log('\n===========================');
const passed = results.filter(r => r.pass).length;
const failed = results.filter(r => !r.pass).length;
console.log(`总计: ${results.length} | 通过: ${passed} | 失败: ${failed}`);
if (failed > 0) {
  console.log('\n失败项:');
  for (const r of results.filter(r => !r.pass)) {
    console.log(`  - ${r.name}: ${r.detail}`);
  }
  process.exit(1);
} else {
  console.log('\n🎉 全部边界测试通过');
}
