/**
 * 全量 API 回归测试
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

// ==================== 健康检查 ====================
test('GET /health', async () => {
  const res = await request('GET', '/health');
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  assert(res.body.status === 'ok', `Expected status ok, got ${res.body.status}`);
});

// ==================== 认证 ====================
test('POST /api/auth/login (invalid)', async () => {
  const res = await request('POST', '/api/auth/login', { mobile: 'invalid', password: 'wrong' });
  assert(res.body.code === 400, `Expected code 400, got ${res.body.code}`);
});

test('POST /api/auth/login (valid)', async () => {
  const res = await request('POST', '/api/auth/login', { mobile: '18800000001', password: '123456' });
  assert(res.body.code === 200 || res.body.code === 1, `Expected success, got code=${res.body.code}`);
  assert(res.body.data?.token, 'Expected token in response');
  token = res.body.data.token;
});

// ==================== 会员信息 ====================
let token = null;
test('GET /api/member/balance (with token)', async () => {
  const res = await request('GET', '/api/member/balance', null, token);
  assert(res.body.code === 200 || res.body.code === 1, `Expected success, got code=${res.body.code}`);
  assert(res.body.data?.balance !== undefined, 'Expected balance');
});

// ==================== 盲盒列表 ====================
test('GET /api/box/list', async () => {
  const res = await request('GET', '/api/box/list');
  assert(res.body.code === 200 || res.body.code === 1, `Expected success, got code=${res.body.code}`);
  assert(Array.isArray(res.body.data?.list) || Array.isArray(res.body.data), 'Expected array');
});

// ==================== 创建订单 ====================
test('POST /api/order/create', async () => {
  const res = await request('POST', '/api/order/create', { box_id: 92, buy_count: 1, request_id: 'reg-' + Date.now() }, token);
  assert(res.body.code === 200 || res.body.code === 1, `Expected success, got code=${res.body.code}`);
  assert(res.body.data?.order_no, 'Expected order_no');
});

// ==================== 开奖 ====================
test('POST /api/order/draw', async () => {
  // 先创建订单
  const create = await request('POST', '/api/order/create', { box_id: 92, buy_count: 1, request_id: 'draw-' + Date.now() }, token);
  const orderNo = create.body.data?.order_no;
  assert(orderNo, 'Expected order_no from create');
  const res = await request('POST', '/api/order/draw', { order_no: orderNo }, token);
  assert(res.body.code === 200 || res.body.code === 1, `Expected success, got code=${res.body.code}`);
  assert(res.body.data?.prizes?.[0]?.goods_name, 'Expected prize');
});

// ==================== 后台管理 ====================
test('POST /admin/login', async () => {
  const res = await request('POST', '/admin/login', { username: 'admin', password: 'admin123' });
  assert(res.body.code === 200 || res.body.code === 1, `Expected success, got code=${res.body.code}`);
  assert(res.body.data?.token, 'Expected admin token');
});

test('GET /admin/menu (with admin token)', async () => {
  const login = await request('POST', '/admin/login', { username: 'admin', password: 'admin123' });
  const adminToken = login.body.data?.token;
  const res = await request('GET', '/admin/menu', null, adminToken);
  assert(res.body.code === 200 || res.body.code === 1, `Expected success, got code=${res.body.code}`);
});

test('GET /admin/member/list (admin)', async () => {
  const login = await request('POST', '/admin/login', { username: 'admin', password: 'admin123' });
  const adminToken = login.body.data?.token;
  const res = await request('GET', '/admin/member/list', null, adminToken);
  assert(res.body.code === 0 || res.body.code === 200 || res.body.code === 1, `Expected success, got code=${res.body.code}`);
});

test('GET /admin/member/list (no token) → 401', async () => {
  const res = await request('GET', '/admin/member/list');
  assert(res.status === 401 || res.body.code === 401, `Expected 401, got ${res.status}`);
});

// ==================== 上传 ====================
test('POST /admin/upload/image (no token) → 401/404', async () => {
  const res = await request('POST', '/admin/upload/image');
  assert(res.status === 401 || res.status === 404 || res.body.code === 401 || res.body.code === 404, `Expected 401/404, got ${res.status}`);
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

  console.log('\n=== 测试结果 ===');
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
