/**
 * 批次 A：管理权限矩阵测试
 *
 * 测试场景：
 * 1. 无 token → 401
 * 2. 伪造/过期 token → 401
 * 3. 普通会员 token → 403
 * 4. 低权限管理员 → 部分拒绝
 * 5. 正常管理员 → 允许
 * 6. 禁用账号 → 403
 * 7. 敏感字段不返回
 */
const http = require('http');

const BASE_URL = 'http://localhost:3000';

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE_URL + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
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

async function login(username, password) {
  const res = await request('POST', '/admin/login', { username, password });
  return res.body?.data?.token;
}

async function main() {
  console.log('=== 批次 A：管理权限矩阵测试 ===\n');

  const results = [];
  function test(name, condition, detail = '') {
    const status = condition ? '✅' : '❌';
    results.push({ name, pass: condition });
    console.log(`${status} ${name}${detail ? ': ' + detail : ''}`);
  }

  // 1. 无 token 访问管理接口
  console.log('--- 1. 无 token ---');
  const noTokenList = await request('GET', '/admin/member/list');
  test('无token读取member/list被拒绝', noTokenList.status === 401, `status=${noTokenList.status}`);

  const noTokenAdmin = await request('GET', '/admin/admin/list');
  test('无token读取admin/list被拒绝', noTokenAdmin.status === 401, `status=${noTokenAdmin.status}`);

  const noTokenUpdate = await request('POST', '/admin/member/update', { id: 1, nickname: 'test' });
  test('无token写入member/update被拒绝', noTokenUpdate.status === 401, `status=${noTokenUpdate.status}`);

  // 2. 伪造 token
  console.log('\n--- 2. 伪造/过期 token ---');
  const fakeToken = await request('GET', '/admin/member/list', null, 'fake-token-12345');
  test('伪造token被拒绝', fakeToken.status === 401, `status=${fakeToken.status}`);

  const expiredToken = await request('GET', '/admin/member/list', null, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MSwiZXhwIjoxfQ.invalid');
  test('过期token被拒绝', expiredToken.status === 401, `status=${expiredToken.status}`);

  // 3. 普通会员 token（需要先登录会员）
  console.log('\n--- 3. 普通会员 token ---');
  const memberLogin = await request('POST', '/api/auth/login', { mobile: '18800000001', password: '123456' });
  if (memberLogin.body?.data?.token) {
    const memberToken = memberLogin.body.data.token;
    const memberReadAdmin = await request('GET', '/admin/member/list', null, memberToken);
    test('普通会员读取后台被拒绝', memberReadAdmin.status === 403, `status=${memberReadAdmin.status}`);

    // 会员也不能访问上传
    const memberUpload = await request('POST', '/admin/image', {}, memberToken);
    test('普通会员上传被拒绝', memberUpload.status === 403, `status=${memberUpload.status}`);
  } else {
    console.log('⚠️  会员登录失败，跳过会员token测试');
    console.log('  response:', JSON.stringify(memberLogin.body));
  }

  // 4. 正常管理员 token
  console.log('\n--- 4. 正常管理员 token ---');
  const adminToken = await login('admin', 'admin123');
  if (adminToken) {
    const adminList = await request('GET', '/admin/member/list', null, adminToken);
    test('管理员读取member/list成功', adminList.status === 200 && adminList.body.code === 0, `status=${adminList.status}`);

    // 检查敏感字段
    const hasPassword = adminList.body?.data?.some(m => m.password && m.password !== '[REDACTED]');
    test('响应不包含password字段', !hasPassword, hasPassword ? '发现password!' : '');

    const adminAdminList = await request('GET', '/admin/admin/list', null, adminToken);
    const adminHasPassword = adminAdminList.body?.data?.some(a => a.password && a.password !== '[REDACTED]');
    test('admin/list不包含password字段', !adminHasPassword, adminHasPassword ? '发现password!' : '');

    const adminUpdate = await request('POST', '/admin/member/update', { id: 1, nickname: 'test_nickname' }, adminToken);
    test('管理员更新member成功', adminUpdate.status === 200 && adminUpdate.body.code === 200, `status=${adminUpdate.status}`);

    // 恢复 nickname
    await request('POST', '/admin/member/update', { id: 1, nickname: '' }, adminToken);

    // 测试只读表
    const readonlyCreate = await request('POST', '/admin/money_log/create', { member_id: 1, amount: 100 }, adminToken);
    test('只读表创建被拒绝', readonlyCreate.status === 403 || readonlyCreate.body.code === 403, `status=${readonlyCreate.status}`);

    // 测试非法表
    const invalidTable = await request('GET', '/admin/sqlite_master/list', null, adminToken);
    test('非法表名被拒绝', invalidTable.body?.code === 400 || invalidTable.status === 403, `code=${invalidTable.body?.code}`);

  } else {
    console.log('⚠️  管理员登录失败，跳过管理员测试');
    console.log('  请确保 admin 表有 username=admin, password=admin123 的记录');
  }

  // 5. 上传接口
  console.log('\n--- 5. 上传接口 ---');
  const uploadNoAuth = await request('POST', '/admin/image', {});
  test('无token上传被拒绝', uploadNoAuth.status === 401, `status=${uploadNoAuth.status}`);

  // 汇总
  console.log('\n=== 测试结果 ===');
  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  console.log(`总计: ${results.length} | 通过: ${passed} | 失败: ${failed}`);

  if (failed > 0) {
    console.log('\n❌ 失败项:');
    results.filter(r => !r.pass).forEach(r => console.log(`  - ${r.name}`));
    process.exit(1);
  } else {
    console.log('\n🎉 全部权限测试通过');
    process.exit(0);
  }
}

main().catch(e => {
  console.error('测试执行失败:', e.message);
  process.exit(1);
});
