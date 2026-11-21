#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R8 第一批验证：fixture bcrypt / 服务库身份 / 写脚本保护
 * 
 * 验证项：
 * 1. fixture 使用 bcrypt 密码，会员/管理员正常登录
 * 2. 实际服务使用的库身份可核验（SHA-256 hash）
 * 3. 写脚本缺配置时非零退出
 * 4. 主库保护生效
 */

const { getApiUrl, getDbPath, assertNotMainDb, verifyDbIdentity, computeFileHash } = require('../lib/test-config');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const API_URL = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
const RUN_ID = r13TestContext.runId;

console.log('=== R8 第一批验证 ===\n');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ ${message}`);
    passed++;
  } else {
    console.error(`  ❌ ${message}`);
    failed++;
  }
}

// 1. 验证库身份
console.log('--- 1. 库身份验证 ---');
try {
  assertNotMainDb(DB_PATH);
  const identity = verifyDbIdentity(DB_PATH, RUN_ID);
  assert(identity.sha256 && identity.sha256.length === 64, `库 SHA-256: ${identity.sha256}`);
  assert(identity.size > 0, `库大小: ${identity.size} bytes`);
  assert(identity.path.includes(RUN_ID), `库路径包含 run-id: ${identity.path}`);
  
  // 验证 hash 可复现
  const hash2 = computeFileHash(DB_PATH);
  assert(hash2 === identity.sha256, `SHA-256 可复现: ${hash2}`);
} catch (e) {
  console.error(`  ❌ 库身份验证失败: ${e.message}`);
  failed++;
}

// 2. 验证 fixture 数据
console.log('\n--- 2. Fixture 数据验证 ---');
const db = new Database(DB_PATH, { readonly: true });
const members = db.prepare('SELECT id, mobile, password FROM member ORDER BY id LIMIT 2').all();
const admins = db.prepare('SELECT id, username, password FROM admin WHERE id >= 9101 ORDER BY id').all();
const groups = db.prepare('SELECT id, name, rules FROM auth_group WHERE id >= 101 ORDER BY id').all();

assert(members.length === 2, `会员数量: ${members.length}/2`);
assert(admins.length === 4, `管理员数量: ${admins.length}/4`);
assert(groups.length === 4, `权限组数量: ${groups.length}/4`);

// 验证密码是 bcrypt 格式（$2a$ 或 $2b$ 开头）
const bcryptRegex = /^\$2[aby]\$/;
assert(members.every(m => bcryptRegex.test(m.password)), '会员密码使用 bcrypt 格式');
assert(admins.every(a => bcryptRegex.test(a.password)), '管理员密码使用 bcrypt 格式');

// 验证 BOX92
const box92 = db.prepare('SELECT id, name, price, stock FROM blind_box WHERE id = 92').get();
assert(box92 && box92.id === 92, `BOX92 存在: ${box92 ? box92.name : 'missing'}`);
db.close();

// 3. 验证登录 API
console.log('\n--- 3. 登录 API 验证 ---');
const http = require('http');

function postRequest(url, data) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const postData = JSON.stringify(data);
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) },
      timeout: 5000,
    };
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(body) }); }
        catch (e) { resolve({ status: res.statusCode, body: body }); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.write(postData);
    req.end();
  });
}

async function testLogin() {
  try {
    // 会员登录（1次）
    const memberRes = await postRequest(`${API_URL}/api/login/account_login`, {
      account: '18800000001', password: 'test123456'
    });
    assert(memberRes.body.code === 200, `会员登录成功 (code=${memberRes.body.code})`);
    assert(memberRes.body.data && memberRes.body.data.token, '会员登录返回 token');
    
    // 管理员登录（1次，验证 bcrypt 登录链路）
    // 其余 3 个管理员通过数据库 bcrypt 格式验证（避免触发速率限制）
    const adminRes = await postRequest(`${API_URL}/admin/login`, {
      username: 'r8_admin', password: 'admin123456'
    });
    assert(adminRes.body.code === 200, `超级管理员登录成功 (code=${adminRes.body.code})`);
    assert(adminRes.body.data && adminRes.body.data.token, '超级管理员登录返回 token');
    
    // 其余管理员通过 bcrypt.compareSync 验证（不通过 HTTP，避免速率限制）
    const bcrypt = require('bcryptjs');
    const db2 = new Database(DB_PATH, { readonly: true });
    const otherAdmins = db2.prepare('SELECT username, password FROM admin WHERE id IN (9102, 9103, 9104)').all();
    for (const a of otherAdmins) {
      const ok = bcrypt.compareSync(a.username.replace('r8_', '') + '123456', a.password);
      assert(ok, `${a.username} bcrypt 密码验证通过`);
    }
    db2.close();
  } catch (e) {
    console.error(`  ❌ 登录 API 验证失败: ${e.message}`);
    failed++;
  }
}

// 4. 写脚本保护验证
console.log('\n--- 4. 写脚本保护验证 ---');

// 测试缺 TEST_API_URL 时拒绝
const originalApiUrl = process.env.TEST_API_URL;
delete process.env.TEST_API_URL;
try {
  getApiUrl(true);
  console.error('  ❌ 缺 TEST_API_URL 时未拒绝');
  failed++;
} catch (e) {
  assert(e.message.includes('TEST_API_URL'), `缺 TEST_API_URL 正确拒绝: ${e.message}`);
}
process.env.TEST_API_URL = originalApiUrl;

// 测试缺 DB_PATH 时拒绝
const originalDbPath = process.env.DB_PATH;
delete process.env.DB_PATH;
try {
  getDbPath(true);
  console.error('  ❌ 缺 DB_PATH 时未拒绝');
  failed++;
} catch (e) {
  assert(e.message.includes('DB_PATH'), `缺 DB_PATH 正确拒绝: ${e.message}`);
}
process.env.DB_PATH = originalDbPath;

// 测试主库保护（使用 test-config 中的 MAIN_DB_PATH）
try {
  const { MAIN_DB_PATH } = require('../lib/test-config');
  assertNotMainDb(MAIN_DB_PATH);
  console.error('  ❌ 主库未被拒绝');
  failed++;
} catch (e) {
  assert(e.message.includes('main database'), `主库正确拒绝: ${e.message}`);
}

// 运行异步登录测试
testLogin().then(() => {
  console.log(`\n=== 结果: ${passed} 通过, ${failed} 失败 ===`);
  process.exit(failed > 0 ? 1 : 0);
});
