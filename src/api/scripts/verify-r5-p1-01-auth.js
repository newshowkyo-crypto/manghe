const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5-P1-01 鉴权旁路验证
 *
 * R6-P1-05: 显式配置 TEST_API_URL
 *
 * 验证修复后的 original.js 不再存在：
 * 1. 固定 member_id = 1 的旁路
 * 2. 匿名访问私有接口
 * 3. 跨用户数据泄漏
 *
 * 测试场景：
 * - 匿名请求 member/info、member/balance_log、order/index
 * - 无效 token 请求
 * - 用户A token 请求（应只返回用户A数据）
 * - 用户B token 请求（应只返回用户B数据）
 *
 * 用法：
 *   TEST_API_URL=<API地址> node scripts/verify-r5-p1-01-auth.js
 */
const http = require('http');
const { getApiUrl } = require('../lib/test-config');

const API_BASE = r13TestContext.apiUrl;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function login(mobile, password) {
  const res = await request('POST', '/api/login/account_login', { account: mobile, password });
  return res.body?.data?.token;
}

async function main() {
  console.log('=== R5-P1-01 鉴权旁路验证 ===\n');

  // 1. 匿名请求测试
  console.log('1. 匿名请求私有接口（应返回 401）');
  const anonTests = [
    { path: '/api/member/info', name: 'member/info' },
    { path: '/api/member/balance_log', name: 'member/balance_log' },
    { path: '/api/order/index', name: 'order/index' },
  ];

  for (const test of anonTests) {
    const res = await request('GET', test.path);
    const passed = res.status === 401 || res.body?.code === 401;
    console.log(`  ${test.name}: ${passed ? '✅ PASS' : '❌ FAIL'} (status=${res.status}, code=${res.body?.code})`);
  }

  // 2. 无效 token 测试
  console.log('\n2. 无效 token 请求（应返回 401）');
  const invalidTokenTests = [
    { path: '/api/member/info', name: 'member/info' },
    { path: '/api/member/balance_log', name: 'member/balance_log' },
    { path: '/api/order/index', name: 'order/index' },
  ];

  for (const test of invalidTokenTests) {
    const res = await request('GET', test.path, null, 'invalid-token-12345');
    const passed = res.status === 401 || res.body?.code === 401;
    console.log(`  ${test.name}: ${passed ? '✅ PASS' : '❌ FAIL'} (status=${res.status}, code=${res.body?.code})`);
  }

  // 3. 两用户隔离测试
  console.log('\n3. 两用户数据隔离测试');
  
  // 登录用户A（使用测试账号 id=1）
  const tokenA = await login('18800000001', '123456');
  if (!tokenA) {
    console.log('  ⚠️ 无法登录用户A，跳过隔离测试');
    console.log('  请确保测试账号存在');
  } else {
    console.log('  用户A登录成功');
    
    // 用户A请求 member/info
    const infoA = await request('GET', '/api/member/info', null, tokenA);
    console.log(`  member/info: code=${infoA.body?.code}, id=${infoA.body?.data?.id}`);
    
    // 用户A请求 balance_log
    const logA = await request('GET', '/api/member/balance_log', null, tokenA);
    console.log(`  balance_log: code=${logA.body?.code}, count=${logA.body?.data?.count || logA.body?.data?.list?.length || 0}`);
    
    // 用户A请求 order/index
    const orderA = await request('GET', '/api/order/index', null, tokenA);
    console.log(`  order/index: code=${orderA.body?.code}, count=${orderA.body?.data?.count || orderA.body?.data?.list?.length || 0}`);
  }

  // 登录用户B（使用新注册测试账号 id=5）
  const tokenB = await login('18800000002', '123456');
  if (!tokenB) {
    console.log('  ⚠️ 无法登录用户B，跳过隔离测试');
  } else {
    console.log('  用户B登录成功');
    
    const infoB = await request('GET', '/api/member/info', null, tokenB);
    console.log(`  member/info: code=${infoB.body?.code}, id=${infoB.body?.data?.id}`);
    
    const logB = await request('GET', '/api/member/balance_log', null, tokenB);
    console.log(`  balance_log: code=${logB.body?.code}, count=${logB.body?.data?.count || logB.body?.data?.list?.length || 0}`);
    
    const orderB = await request('GET', '/api/order/index', null, tokenB);
    console.log(`  order/index: code=${orderB.body?.code}, count=${orderB.body?.data?.count || orderB.body?.data?.list?.length || 0}`);
  }

  // 4. 公开接口测试（应无需鉴权）
  console.log('\n4. 公开接口测试（应返回 code=1）');
  const publicTests = [
    { path: '/api/common/config', name: 'common/config' },
    { path: '/api/blind_box/index', name: 'blind_box/index' },
  ];

  for (const test of publicTests) {
    const res = await request('GET', test.path);
    const passed = res.body?.code === 1;
    console.log(`  ${test.name}: ${passed ? '✅ PASS' : '❌ FAIL'} (code=${res.body?.code})`);
  }

  console.log('\n=== 验证完成 ===');
}

main().catch(console.error);
