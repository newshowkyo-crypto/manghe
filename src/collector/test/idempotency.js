/**
 * G-07: 幂等测试（故障+并发）
 *
 * 验证幂等性：
 * 1. 相同 request_id 重复创建订单 → 返回已存在订单
 * 2. 相同 request_id 不同内容 → 409 冲突
 * 3. 相同订单重复开奖 → 返回已开盒结果
 * 4. 并发创建订单（相同 request_id）→ 只有一个成功
 * 5. 并发开奖（相同订单）→ 只有一个成功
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

test('G-07-0: 登录获取 token', async () => {
  const login = await request('POST', '/api/auth/login', { mobile: '18800000001', password: '123456' });
  assert(login.body.code === 200, `Login failed: ${login.body.msg}`);
  token = login.body.data?.token;
});

test('G-07-1: 相同 request_id 重复创建 → 返回已存在订单', async () => {
  const requestId = 'idem-test-' + Date.now();
  
  const create1 = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: requestId 
  }, token);
  assert(create1.body.code === 200, `First create failed: ${create1.body.msg}`);
  const orderNo = create1.body.data.order_no;
  
  const create2 = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: requestId 
  }, token);
  assert(create2.body.code === 200, `Second create failed: ${create2.body.msg}`);
  assert(create2.body.data.order_no === orderNo, `Order number mismatch`);
});

test('G-07-2: 相同 request_id 不同内容 → 409', async () => {
  const requestId = 'conflict-test-' + Date.now();
  
  const create1 = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: requestId 
  }, token);
  assert(create1.body.code === 200, `First create failed: ${create1.body.msg}`);
  
  const create2 = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 2, request_id: requestId 
  }, token);
  assert(create2.body.code === 409, `Expected 409, got ${create2.body.code}`);
});

test('G-07-3: 相同订单重复开奖 → 返回已开盒结果', async () => {
  const create = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: 'draw-idem-' + Date.now() 
  }, token);
  assert(create.body.code === 200, `Create failed: ${create.body.msg}`);
  const orderNo = create.body.data.order_no;
  
  const draw1 = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
  assert(draw1.body.code === 200, `First draw failed: ${draw1.body.msg}`);
  const prize1 = draw1.body.data.prizes?.[0]?.goods_name;
  
  const draw2 = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
  assert(draw2.body.code === 200, `Second draw failed: ${draw2.body.msg}`);
  const prize2 = draw2.body.data.prizes?.[0]?.goods_name;
  assert(prize1 === prize2, `Prize mismatch: ${prize1} vs ${prize2}`);
});

test('G-07-4: 并发创建订单（相同 request_id）→ 只有一个新订单', async () => {
  const requestId = 'concurrent-' + Date.now();
  
  // 并发发送 5 个相同 request_id 的请求
  const promises = [];
  for (let i = 0; i < 5; i++) {
    promises.push(request('POST', '/api/order/create', { 
      box_id: 92, buy_count: 1, request_id: requestId 
    }, token));
  }
  
  const results = await Promise.all(promises);
  
  // 所有请求都应返回 200
  const allSuccess = results.every(r => r.body.code === 200);
  assert(allSuccess, `Not all requests succeeded: ${results.map(r => r.body.code).join(', ')}`);
  
  // 所有返回的订单号应相同
  const orderNos = results.map(r => r.body.data?.order_no);
  const allSame = orderNos.every(no => no === orderNos[0]);
  assert(allSame, `Order numbers differ: ${orderNos.join(', ')}`);
});

test('G-07-5: 并发开奖（相同订单）→ 只有一个成功开奖', async () => {
  const create = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: 'draw-concurrent-' + Date.now() 
  }, token);
  assert(create.body.code === 200, `Create failed: ${create.body.msg}`);
  const orderNo = create.body.data.order_no;
  
  // 并发发送 3 个开奖请求
  const promises = [];
  for (let i = 0; i < 3; i++) {
    promises.push(request('POST', '/api/order/draw', { order_no: orderNo }, token));
  }
  
  const results = await Promise.all(promises);
  
  // 所有请求都应返回 200（幂等）
  const allSuccess = results.every(r => r.body.code === 200);
  assert(allSuccess, `Not all draws succeeded: ${results.map(r => r.body.code).join(', ')}`);
  
  // 所有返回的奖品应相同
  const prizes = results.map(r => r.body.data?.prizes?.[0]?.goods_name);
  const allSame = prizes.every(p => p === prizes[0]);
  assert(allSame, `Prizes differ: ${prizes.join(', ')}`);
});

test('G-07-6: 无 request_id 重复创建 → 创建多个订单', async () => {
  const create1 = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1
  }, token);
  assert(create1.body.code === 200, `First create failed: ${create1.body.msg}`);
  
  const create2 = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1
  }, token);
  assert(create2.body.code === 200, `Second create failed: ${create2.body.msg}`);
  
  // 订单号应不同
  assert(create1.body.data.order_no !== create2.body.data.order_no, 'Order numbers should differ');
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

  console.log('\n=== 幂等测试结果 ===');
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
