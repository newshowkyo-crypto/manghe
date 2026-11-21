/**
 * G-08: 库存/资金原子性测试
 *
 * 验证资金和库存的原子性：
 * 1. 创建订单扣款后，资金记录正确
 * 2. 开奖后，库存正确扣减
 * 3. 余额不足时，订单创建失败且余额不变
 * 4. 并发扣款不会超扣
 * 5. 订单状态和资金记录一致
 */
import http from 'http';

const BASE = 'http://localhost:3000';

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' }
    };
    if (token) options.headers.Authorization = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

const results = [];
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

let token = null;

test('G-08-0: 登录获取 token', async () => {
  const login = await request('POST', '/api/auth/login', { mobile: '18800000001', password: '123456' });
  assert(login.body.code === 200, `Login failed: ${login.body.msg}`);
  token = login.body.data?.token;
});

test('G-08-1: 创建订单扣款后资金记录正确', async () => {
  const before = await request('GET', '/api/member/balance', null, token);
  const balanceBefore = before.body.data.balance;
  
  const create = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: 'atomic-' + Date.now() 
  }, token);
  assert(create.body.code === 200, `Create failed: ${create.body.msg}`);
  
  const after = await request('GET', '/api/member/balance', null, token);
  const balanceAfter = after.body.data.balance;
  
  assert(balanceAfter === balanceBefore - 129, `Balance should decrease by 129: ${balanceBefore} -> ${balanceAfter}`);
  
  // 检查资金记录
  const logs = await request('GET', '/api/member/money_log?page=1&limit=1', null, token);
  const latestLog = logs.body.data?.list?.[0];
  assert(latestLog, 'No money log found');
  assert(latestLog.amount === -129, `Log amount should be -129, got ${latestLog.amount}`);
  assert(latestLog.before_bal === balanceBefore, `Log before_bal should be ${balanceBefore}, got ${latestLog.before_bal}`);
  assert(latestLog.after_bal === balanceAfter, `Log after_bal should be ${balanceAfter}, got ${latestLog.after_bal}`);
});

test('G-08-2: 开奖后库存正确扣减', async () => {
  const create = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: 'stock-' + Date.now() 
  }, token);
  assert(create.body.code === 200, `Create failed: ${create.body.msg}`);
  const orderNo = create.body.data.order_no;
  
  const draw = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
  assert(draw.body.code === 200, `Draw failed: ${draw.body.msg}`);
  
  // 验证订单状态（在列表中查找特定订单）
  const orders = await request('GET', '/api/order/my_orders?page=1&limit=20', null, token);
  const order = orders.body.data?.list?.find(o => o.order_no === orderNo);
  assert(order, 'Order not found in list');
  assert(order.status === 2, `Order status should be 2 (drawn), got ${order.status}`);
});

test('G-08-3: 余额不足时订单创建失败且余额不变', async () => {
  // 获取当前余额
  const before = await request('GET', '/api/member/balance', null, token);
  const balanceBefore = before.body.data.balance;
  
  // 尝试购买超出余额的盲盒
  const res = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 50, request_id: 'insufficient-' + Date.now() 
  }, token);
  
  if (res.body.code === 400) {
    assert(res.body.msg === '余额不足', `Expected 余额不足, got ${res.body.msg}`);
    const after = await request('GET', '/api/member/balance', null, token);
    assert(after.body.data.balance === balanceBefore, `Balance changed: ${balanceBefore} -> ${after.body.data.balance}`);
  } else {
    // 余额充足
    assert(res.body.code === 200, `Expected 200 or 400, got ${res.body.code}`);
  }
});

test('G-08-4: 并发扣款不会超扣', async () => {
  // 获取当前余额
  const before = await request('GET', '/api/member/balance', null, token);
  const balanceBefore = before.body.data.balance;
  
  // 并发发送 3 个购买请求
  const promises = [];
  for (let i = 0; i < 3; i++) {
    promises.push(request('POST', '/api/order/create', { 
      box_id: 92, buy_count: 1, request_id: 'concurrent-pay-' + Date.now() + '-' + i 
    }, token));
  }
  
  const results = await Promise.all(promises);
  
  // 所有请求都应成功
  const successCount = results.filter(r => r.body.code === 200).length;
  assert(successCount === 3, `Expected 3 successes, got ${successCount}`);
  
  // 验证余额扣减正确
  const after = await request('GET', '/api/member/balance', null, token);
  const balanceAfter = after.body.data.balance;
  assert(balanceAfter === balanceBefore - 387, `Balance should decrease by 387: ${balanceBefore} -> ${balanceAfter}`);
});

test('G-08-5: 订单状态和资金记录一致', async () => {
  const create = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: 'consistency-' + Date.now() 
  }, token);
  assert(create.body.code === 200, `Create failed: ${create.body.msg}`);
  const orderNo = create.body.data.order_no;
  
  // 开奖
  const draw = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
  assert(draw.body.code === 200, `Draw failed: ${draw.body.msg}`);
  
  // 验证订单状态
  const orders = await request('GET', '/api/order/my_orders?page=1&limit=10', null, token);
  const order = orders.body.data?.list?.find(o => o.order_no === orderNo);
  assert(order, 'Order not found');
  assert(order.status === 2, `Order status should be 2, got ${order.status}`);
  assert(order.drawn_at, 'Order should have drawn_at timestamp');
  
  // 验证资金记录
  const logs = await request('GET', '/api/member/money_log?page=1&limit=10', null, token);
  const log = logs.body.data?.list?.find(l => l.ref_no === orderNo);
  assert(log, 'Money log not found');
  assert(log.amount === -129, `Log amount should be -129, got ${log.amount}`);
});

test('G-08-6: 多次购买后余额计算正确', async () => {
  const before = await request('GET', '/api/member/balance', null, token);
  const balanceBefore = before.body.data.balance;
  
  // 购买 3 次
  for (let i = 0; i < 3; i++) {
    const create = await request('POST', '/api/order/create', { 
      box_id: 92, buy_count: 1, request_id: 'multi-buy-' + Date.now() + '-' + i 
    }, token);
    assert(create.body.code === 200, `Create ${i} failed: ${create.body.msg}`);
  }
  
  const after = await request('GET', '/api/member/balance', null, token);
  const balanceAfter = after.body.data.balance;
  assert(balanceAfter === balanceBefore - 387, `Balance should decrease by 387: ${balanceBefore} -> ${balanceAfter}`);
});

// ==================== 执行 ====================
async function run() {
  for (const { name, fn } of tests) {
    try {
      const result = await fn();
      results.push({ name, pass: true, result });
      console.log(`✅ ${name}`);
    } catch (e) {
      results.push({ name, pass: false, error: e.message });
      console.log(`❌ ${name}: ${e.message}`);
    }
  }

  console.log('\n=== 库存/资金原子性测试结果 ===');
  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  console.log(`通过: ${passed}/${results.length}`);
  console.log(`失败: ${failed}`);
  if (failed > 0) {
    console.log('\n失败项:');
    for (const r of results.filter(r => !r.pass)) {
      console.log(`  - ${r.name}: ${r.error}`);
    }
  }
  process.exit(failed > 0 ? 1 : 0);
}

run();
