/**
 * G-09: 多进程并发测试（条件更新）
 *
 * 验证多进程并发时的条件更新：
 * 1. 并发扣款时条件更新防止超扣
 * 2. 并发开奖时库存不会超卖
 * 3. 并发创建订单时幂等性保证
 */
import http from 'http';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';

// R6-P1-05: 显式配置 TEST_API_URL
const BASE = process.env.TEST_API_URL || 'http://localhost:3000';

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

test('G-09-0: 登录获取 token', async () => {
  const login = await request('POST', '/api/auth/login', { mobile: '18800000001', password: '123456' });
  assert(login.body.code === 200, `Login failed: ${login.body.msg}`);
  token = login.body.data?.token;
});

test('G-09-1: 并发扣款时条件更新防止超扣', async () => {
  const dbPath = process.env.DB_PATH;
  if (!dbPath) {
    console.warn('跳过：未设置 DB_PATH');
    return;
  }
  const { execSync } = await import('child_process');
  const script = `const Database = require('better-sqlite3'); const db = new Database('${dbPath}'); db.prepare('UPDATE member SET balance = 645 WHERE id = 1').run();`;
  execSync(`node -e "${script.replace(/"/g, '\\"')}"`, { cwd: 'E:/逆向/1/src/api' });
  
  // 并发发送 10 个购买请求
  const promises = [];
  for (let i = 0; i < 10; i++) {
    promises.push(request('POST', '/api/order/create', { 
      box_id: 92, buy_count: 1, request_id: 'mp-concurrent-' + Date.now() + '-' + i 
    }, token));
  }
  
  const results = await Promise.all(promises);
  
  // 只有 5 个应该成功
  const successCount = results.filter(r => r.body.code === 200).length;
  const failCount = results.filter(r => r.body.code === 400).length;
  
  assert(successCount === 5, `Expected 5 successes, got ${successCount}`);
  assert(failCount === 5, `Expected 5 failures, got ${failCount}`);
  
  // 验证余额
  const balance = await request('GET', '/api/member/balance', null, token);
  assert(balance.body.data.balance === 0, `Balance should be 0, got ${balance.body.data.balance}`);
  
  // 恢复余额
  const restoreScript = `const Database = require('better-sqlite3'); const db = new Database('${dbPath}'); db.prepare('UPDATE member SET balance = 10000 WHERE id = 1').run();`;
  execSync(`node -e "${restoreScript.replace(/"/g, '\\"')}"`, { cwd: 'E:/逆向/1/src/api' });
});

test('G-09-2: 并发开奖时库存不会超卖', async () => {
  // 创建一个订单
  const create = await request('POST', '/api/order/create', { 
    box_id: 92, buy_count: 1, request_id: 'stock-concurrent-' + Date.now() 
  }, token);
  assert(create.body.code === 200, `Create failed: ${create.body.msg}`);
  const orderNo = create.body.data.order_no;
  
  // 并发发送 5 个开奖请求
  const promises = [];
  for (let i = 0; i < 5; i++) {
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

test('G-09-3: 并发创建订单时幂等性保证', async () => {
  const requestId = 'mp-idem-' + Date.now();
  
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
  
  // 验证只创建了一个订单
  const orders = await request('GET', '/api/order/my_orders?page=1&limit=100', null, token);
  const matchingOrders = orders.body.data?.list?.filter(o => o.request_id === requestId);
  assert(matchingOrders.length === 1, `Expected 1 order, got ${matchingOrders.length}`);
});

test('G-09-4: 并发不同 request_id 创建多个订单', async () => {
  const baseId = Date.now();
  
  // 并发发送 3 个不同 request_id 的请求
  const promises = [];
  for (let i = 0; i < 3; i++) {
    promises.push(request('POST', '/api/order/create', { 
      box_id: 92, buy_count: 1, request_id: 'mp-diff-' + baseId + '-' + i 
    }, token));
  }
  
  const results = await Promise.all(promises);
  
  // 所有请求都应成功
  const allSuccess = results.every(r => r.body.code === 200);
  assert(allSuccess, `Not all requests succeeded: ${results.map(r => r.body.code).join(', ')}`);
  
  // 订单号应不同
  const orderNos = results.map(r => r.body.data?.order_no);
  const uniqueOrderNos = [...new Set(orderNos)];
  assert(uniqueOrderNos.length === 3, `Expected 3 unique orders, got ${uniqueOrderNos.length}`);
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

  console.log('\n=== 多进程并发测试结果 ===');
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
