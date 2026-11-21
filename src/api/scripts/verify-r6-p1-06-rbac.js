const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-P1-06 实时角色/组规则验证脚本
 *
 * 验证：
 * 1. 四角色登录成功
 * 2. 从 auth_group.rules 解析权限（不使用 JWT 旧 role）
 * 3. 角色变更后旧 Token 失效（会话撤销）
 * 4. 权限组禁用后旧 Token 失效
 * 5. 管理员禁用后旧 Token 失效
 * 6. 权限规则正确解析
 */
const http = require('http');
const Database = require('better-sqlite3');
const { getApiUrl, getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const API_BASE = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
assertNotMainDb(DB_PATH);

// R7: 验证库身份
const RUN_ID = r13TestContext.runId;
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R7] run-id: ${identity.runId}`);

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
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function getDB() {
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  return db;
}

async function login(username, password) {
  const res = await request('POST', '/admin/login', { username, password });
  return res.body;
}

async function main() {
  console.log('=== R6-P1-06 实时角色/组规则验证 ===\n');
  
  const db = getDB();
  
  // 测试1: 四角色登录
  console.log('--- 测试1: 四角色登录 ---');
  const roles = [
    { username: 'r8_admin', password: 'admin123456', expectedRole: 'superadmin', group_id: 101 },
    { username: 'r8_operator', password: 'operator123456', expectedRole: 'admin', group_id: 102 },
    { username: 'r8_finance', password: 'finance123456', expectedRole: 'editor', group_id: 103 },
    { username: 'r8_auditor', password: 'auditor123456', expectedRole: 'viewer', group_id: 104 },
  ];
  
  const tokens = {};
  for (const role of roles) {
    const res = await login(role.username, role.password);
    if (res.code === 200 && res.data?.token) {
      tokens[role.expectedRole] = res.data.token;
      console.log(`✅ ${role.username} (${role.expectedRole}) 登录成功`);
      
      // 验证 JWT 中包含 group_id
      const jwt = require('jsonwebtoken');
      const decoded = jwt.decode(res.data.token);
      if (decoded.group_id === role.group_id) {
        console.log(`   JWT group_id: ${decoded.group_id} ✅`);
      } else {
        console.log(`   JWT group_id: ${decoded.group_id} (expected ${role.group_id}) ❌`);
      }
    } else {
      console.log(`❌ ${role.username} 登录失败: ${res.msg}`);
    }
  }
  
  // 测试2: 验证权限解析（从 auth_group.rules）
  console.log('\n--- 测试2: 验证权限解析 ---');
  const { parseRules } = require('../middleware/admin-auth');
  
  const testCases = [
    { rules: ['*'], expected: { tables: '*', operations: ['list', 'detail', 'create', 'update', 'delete', 'batchDelete', 'export', 'import'] } },
    { rules: ['member.*'], expected: { tables: ['member'], operations: ['list', 'detail', 'create', 'update', 'delete', 'batchDelete', 'export', 'import'] } },
    { rules: ['member.index'], expected: { tables: ['member'], operations: ['list'] } },
    { rules: ['member'], expected: { tables: ['member'], operations: ['list', 'detail'] } },
    { rules: ['member.*', 'box.list'], expected: { tables: ['member', 'blind_box'], operations: ['list', 'detail', 'create', 'update', 'delete', 'batchDelete', 'export', 'import'] } },
  ];
  
  for (const tc of testCases) {
    const result = parseRules(tc.rules);
    const tablesMatch = result.tables === '*' ? tc.expected.tables === '*' : JSON.stringify(result.tables.sort()) === JSON.stringify(tc.expected.tables.sort());
    const opsMatch = JSON.stringify(result.operations.sort()) === JSON.stringify(tc.expected.operations.sort());
    if (tablesMatch && opsMatch) {
      console.log(`✅ ${JSON.stringify(tc.rules)} → tables=${result.tables}, operations=${result.operations.length}个`);
    } else {
      console.log(`❌ ${JSON.stringify(tc.rules)} → tables=${result.tables}, operations=${result.operations}`);
    }
  }
  
  // 测试3: 角色变更后会话撤销
  console.log('\n--- 测试3: 角色变更后会话撤销 ---');
  const editorToken = tokens.editor;
  if (editorToken) {
    // 先验证 editor 可以访问
    const res1 = await request('GET', '/admin/menu', null, editorToken);
    console.log(`变更前: code=${res1.body?.code}, msg=${res1.body?.msg}`);
    
    // 修改 r8_finance 的 group_id 为 104（auditor）
    db.prepare('UPDATE admin SET group_id = 104 WHERE username = ?').run('r8_finance');
    console.log('已修改 r8_finance 的 group_id: 103 → 104');
    
    // 使用旧 Token 访问
    const res2 = await request('GET', '/admin/menu', null, editorToken);
    console.log(`变更后: code=${res2.body?.code}, msg=${res2.body?.msg}`);
    if (res2.body?.code === 403 && res2.body?.msg === '权限组已变更，请重新登录') {
      console.log('✅ 角色变更后旧 Token 被拒绝');
    } else {
      console.log(`❌ 角色变更后旧 Token 未被拒绝: ${JSON.stringify(res2.body)}`);
    }
    
    // 恢复 group_id
    db.prepare('UPDATE admin SET group_id = 103 WHERE username = ?').run('r8_finance');
    console.log('已恢复 r8_finance 的 group_id: 104 → 103');
  }
  
  // 测试4: 权限组禁用后会话撤销
  console.log('\n--- 测试4: 权限组禁用后会话撤销 ---');
  const viewerToken = tokens.viewer;
  if (viewerToken) {
    // 先验证 viewer 可以访问
    const res1 = await request('GET', '/admin/menu', null, viewerToken);
    console.log(`禁用前: code=${res1.body?.code}, msg=${res1.body?.msg}`);
    
    // 禁用 auditor 组（group_id=104）
    db.prepare('UPDATE auth_group SET status = 0 WHERE id = 104').run();
    console.log('已禁用权限组 104（审计）');
    
    // 使用旧 Token 访问
    const res2 = await request('GET', '/admin/menu', null, viewerToken);
    console.log(`禁用后: code=${res2.body?.code}, msg=${res2.body?.msg}`);
    if (res2.body?.code === 403 && res2.body?.msg === '权限组已禁用') {
      console.log('✅ 权限组禁用后旧 Token 被拒绝');
    } else {
      console.log(`❌ 权限组禁用后旧 Token 未被拒绝: ${JSON.stringify(res2.body)}`);
    }
    
    // 恢复组状态
    db.prepare('UPDATE auth_group SET status = 1 WHERE id = 104').run();
    console.log('已恢复权限组 104（审计）');
  }
  
  // 测试5: 管理员禁用后会话撤销
  console.log('\n--- 测试5: 管理员禁用后会话撤销 ---');
  const adminToken = tokens.admin;
  if (adminToken) {
    // 先验证 admin 可以访问
    const res1 = await request('GET', '/admin/menu', null, adminToken);
    console.log(`禁用前: code=${res1.body?.code}, msg=${res1.body?.msg}`);
    
    // 禁用 r8_operator
    db.prepare('UPDATE admin SET status = 0 WHERE username = ?').run('r8_operator');
    console.log('已禁用 r8_operator');
    
    // 使用旧 Token 访问
    const res2 = await request('GET', '/admin/menu', null, adminToken);
    console.log(`禁用后: code=${res2.body?.code}, msg=${res2.body?.msg}`);
    if (res2.body?.code === 403 && res2.body?.msg === '管理员账号已禁用') {
      console.log('✅ 管理员禁用后旧 Token 被拒绝');
    } else {
      console.log(`❌ 管理员禁用后旧 Token 未被拒绝: ${JSON.stringify(res2.body)}`);
    }
    
    // 恢复 admin 状态
    db.prepare('UPDATE admin SET status = 1 WHERE username = ?').run('r8_operator');
    console.log('已恢复 r8_operator');
  }
  
  // 测试6: 权限规则变更后即时生效
  console.log('\n--- 测试6: 权限规则变更后即时生效 ---');
  const editorToken2 = tokens.editor;
  if (editorToken2) {
    // 先验证 editor 可以访问 blind_box 表（editor 有 box.index 权限）
    const res1 = await request('GET', '/admin/blind_box/list', null, editorToken2);
    console.log(`变更前 blind_box 访问: code=${res1.body?.code}, msg=${res1.body?.msg}`);
    
    // 修改 finance 组的权限规则，移除 order 权限
    const currentRules = JSON.parse(db.prepare('SELECT rules FROM auth_group WHERE id = 103').get().rules);
    const newRules = currentRules.filter(r => !r.startsWith('order'));
    db.prepare('UPDATE auth_group SET rules = ? WHERE id = 103').run(JSON.stringify(newRules));
    console.log(`已修改 finance 组权限规则: ${JSON.stringify(currentRules)} → ${JSON.stringify(newRules)}`);
    
    // 使用旧 Token 访问 order 表
    const res2 = await request('GET', '/admin/order/list', null, editorToken2);
    console.log(`变更后 order 访问: code=${res2.body?.code}, msg=${res2.body?.msg}`);
    if (res2.body?.code === 403) {
      console.log('✅ 权限规则变更后旧 Token 立即失效');
    } else {
      console.log(`❌ 权限规则变更后旧 Token 未立即失效: ${JSON.stringify(res2.body)}`);
    }
    
    // 恢复权限规则
    db.prepare('UPDATE auth_group SET rules = ? WHERE id = 103').run(JSON.stringify(currentRules));
    console.log('已恢复 finance 组权限规则');
  }
  
  db.close();
  console.log('\n=== 验证完成 ===');
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
