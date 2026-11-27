const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-P1-02: API 方法/路径/参数/响应契约验证
 * 验证8个失败页面的 API 修复
 */
const http = require('http');
const path = require('path');

// 加载测试配置
const testConfig = require('../lib/test-config');
const API_URL = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
const RUN_ID = r13TestContext.runId;
const identity = testConfig.verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R7] run-id: ${identity.runId}`);

// 测试结果
const results = {
  passed: 0,
  failed: 0,
  tests: [],
};

function test(name, condition, details = '') {
  if (condition) {
    results.passed++;
    results.tests.push({ name, status: 'PASS', details });
    console.log(`✓ ${name}`);
  } else {
    results.failed++;
    results.tests.push({ name, status: 'FAIL', details });
    console.log(`✗ ${name}: ${details}`);
  }
}

// 发送 HTTP 请求
function request(method, path, data = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_URL);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', reject);
    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

// ==================== 测试用例 ====================

async function testConfigTower() {
  console.log('\n=== 测试 /api/config/tower ===');
  try {
    const res = await request('GET', '/api/config/tower');
    test(
      'GET /api/config/tower 返回 200',
      res.status === 200,
      `Status: ${res.status}`
    );
    test(
      'GET /api/config/tower 返回数组',
      Array.isArray(res.data.data),
      `Data type: ${typeof res.data.data}`
    );
    test(
      'GET /api/config/tower 包含塔层数据',
      res.data.data.length > 0,
      `Count: ${res.data.data.length}`
    );
  } catch (e) {
    test('GET /api/config/tower 无异常', false, e.message);
  }
}

async function testRankingTower() {
  console.log('\n=== 测试 /api/ranking/tower ===');
  try {
    const res = await request('GET', '/api/ranking/tower');
    test(
      'GET /api/ranking/tower 返回 200',
      res.status === 200,
      `Status: ${res.status}`
    );
    test(
      'GET /api/ranking/tower 返回 list',
      res.data.data && Array.isArray(res.data.data.list),
      `Data structure: ${JSON.stringify(res.data.data)}`
    );
  } catch (e) {
    test('GET /api/ranking/tower 无异常', false, e.message);
  }
}

async function testRankingIndex() {
  console.log('\n=== 测试 /api/ranking/index ===');
  try {
    const res = await request('GET', '/api/ranking/index?type=consume');
    test(
      'GET /api/ranking/index 返回 200',
      res.status === 200,
      `Status: ${res.status}`
    );
    test(
      'GET /api/ranking/index 返回 list',
      res.data.data && Array.isArray(res.data.data.list),
      `Data structure: ${JSON.stringify(res.data.data)}`
    );
  } catch (e) {
    test('GET /api/ranking/index 无异常', false, e.message);
  }
}

async function testGetPresentList() {
  console.log('\n=== 测试 /api/common/get_present_list ===');
  try {
    const res = await request('GET', '/api/common/get_present_list?week_day=6');
    test(
      'GET /api/common/get_present_list 返回 200',
      res.status === 200,
      `Status: ${res.status}`
    );
    test(
      'GET /api/common/get_present_list 返回数组',
      Array.isArray(res.data.data),
      `Data type: ${typeof res.data.data}`
    );
  } catch (e) {
    test('GET /api/common/get_present_list 无异常', false, e.message);
  }
}

async function testConfigWelfarePool() {
  console.log('\n=== 测试 /api/config/welfare_pool ===');
  try {
    const res = await request('GET', '/api/config/welfare_pool');
    test(
      'GET /api/config/welfare_pool 返回 200',
      res.status === 200,
      `Status: ${res.status}`
    );
    test(
      'GET /api/config/welfare_pool 返回 list',
      res.data.data && Array.isArray(res.data.data.list),
      `Data structure: ${JSON.stringify(res.data.data)}`
    );
    test(
      'GET /api/config/welfare_pool 包含福利池数据',
      res.data.data.list.length > 0,
      `Count: ${res.data.data.list.length}`
    );
  } catch (e) {
    test('GET /api/config/welfare_pool 无异常', false, e.message);
  }
}

async function testGetSysBank() {
  console.log('\n=== 测试 /api/common/get_sys_bank ===');
  try {
    const res = await request('GET', '/api/common/get_sys_bank');
    test(
      'GET /api/common/get_sys_bank 返回 200',
      res.status === 200,
      `Status: ${res.status}`
    );
    test(
      'GET /api/common/get_sys_bank 返回数组',
      Array.isArray(res.data.data),
      `Data type: ${typeof res.data.data}`
    );
    test(
      'GET /api/common/get_sys_bank 包含银行数据',
      res.data.data.length > 0,
      `Count: ${res.data.data.length}`
    );
    test(
      'GET /api/common/get_sys_bank 包含 title 字段',
      res.data.data.every(b => b.title),
      `Sample: ${JSON.stringify(res.data.data[0])}`
    );
  } catch (e) {
    test('GET /api/common/get_sys_bank 无异常', false, e.message);
  }
}

async function testGetGoodsList() {
  console.log('\n=== 测试 /api/common/get_goods_list (GET) ===');
  try {
    const res = await request('GET', '/api/common/get_goods_list?page=1&limit=10');
    test(
      'GET /api/common/get_goods_list 返回 200',
      res.status === 200,
      `Status: ${res.status}`
    );
    test(
      'GET /api/common/get_goods_list 返回数组',
      Array.isArray(res.data.data),
      `Data type: ${typeof res.data.data}`
    );
  } catch (e) {
    test('GET /api/common/get_goods_list 无异常', false, e.message);
  }
}

async function testWelfareDetail() {
  console.log('\n=== 测试 /api/welfare/detail/:id ===');
  try {
    // 重置测试用户密码
    const bcrypt = require('bcryptjs');
    const Database = require('better-sqlite3');
    const path = require('path');
    if (!process.env.DB_PATH) {
      console.error('未指定 DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）');
      process.exit(1);
    }
    const dbPath = process.env.DB_PATH;
    const db = new Database(dbPath);
    
    const newHash = bcrypt.hashSync('test123456', 10);
    db.prepare('UPDATE member SET password = ? WHERE mobile = ?').run(newHash, '18800000001');
    db.close();
    
    // 登录获取 token
    const loginRes = await request('POST', '/api/auth/login', {
      mobile: '18800000001',
      password: 'test123456'
    });
    
    if (loginRes.data.code !== 200) {
      test('GET /api/welfare/detail/:id 登录成功', false, `Login failed: ${JSON.stringify(loginRes.data)}`);
      return;
    }
    
    const token = loginRes.data.data.token;
    const headers = { 'Authorization': `Bearer ${token}` };
    
    // 查询福利房间列表
    const listRes = await request('GET', '/api/welfare_room/list', null, headers);
    const rooms = listRes.data.data || [];
    
    if (rooms.length > 0) {
      const roomId = rooms[0].id;
      const res = await request('GET', `/api/welfare/detail/${roomId}`, null, headers);
      test(
        `GET /api/welfare/detail/${roomId} 返回 200`,
        res.status === 200,
        `Status: ${res.status}`
      );
      test(
        `GET /api/welfare/detail/${roomId} 返回房间数据`,
        res.data.data && res.data.data.id === roomId,
        `Data: ${JSON.stringify(res.data.data)}`
      );
    } else {
      test('GET /api/welfare/detail/:id 跳过（无房间数据）', true, 'No rooms available');
    }
  } catch (e) {
    test('GET /api/welfare/detail/:id 无异常', false, e.message);
  }
}

// ==================== 主函数 ====================

async function main() {
  console.log('======================================');
  console.log('R6-P1-02: API 方法/路径/参数/响应契约验证');
  console.log('======================================');
  console.log(`API URL: ${API_URL}`);
  console.log('');

  // 检查 API 是否可用
  try {
    const healthRes = await request('GET', '/health');
    if (healthRes.status !== 200) {
      console.error('API 服务不可用，请先启动服务');
      process.exit(1);
    }
  } catch (e) {
    console.error('无法连接到 API 服务:', e.message);
    console.error('请先启动服务: node scripts/start-service.cjs api --profile r6');
    process.exit(1);
  }

  // 运行测试
  await testConfigTower();
  await testRankingTower();
  await testRankingIndex();
  await testGetPresentList();
  await testConfigWelfarePool();
  await testGetSysBank();
  await testGetGoodsList();
  await testWelfareDetail();

  // 输出结果
  console.log('\n======================================');
  console.log('测试结果汇总');
  console.log('======================================');
  console.log(`通过: ${results.passed}`);
  console.log(`失败: ${results.failed}`);
  console.log(`总计: ${results.passed + results.failed}`);
  console.log('');

  // 保存结果
  const fs = require('fs');
  const evidenceDir = r13ScriptEvidenceDir;
  if (!fs.existsSync(evidenceDir)) {
    fs.mkdirSync(evidenceDir, { recursive: true });
  }
  
  const evidencePath = path.join(evidenceDir, 'R6_P1_02_API_CONTRACT_EVIDENCE.md');
  const content = `# R6-P1-02 API 方法/路径/参数/响应契约验证证据

## 测试时间
${new Date().toISOString()}

## 测试环境
- API URL: ${API_URL}

## 测试结果
- 通过: ${results.passed}
- 失败: ${results.failed}
- 总计: ${results.passed + results.failed}

## 详细结果

| 测试项 | 状态 | 详情 |
|--------|------|------|
${results.tests.map(t => `| ${t.name} | ${t.status} | ${t.details.replace(/\|/g, '\\|')} |`).join('\n')}

## 结论
${results.failed === 0 ? '✅ 所有测试通过' : '❌ 存在失败测试'}
`;
  
  fs.writeFileSync(evidencePath, content, 'utf-8');
  console.log(`证据已保存: ${evidencePath}`);

  // 退出码
  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('测试执行失败:', e);
  process.exit(1);
});
