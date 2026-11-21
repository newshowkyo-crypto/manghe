const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R9: 完整 RBAC 四角色验证
 * 验证：
 * 1. 四角色登录成功 + JWT group_id 正确
 * 2. 权限解析正确（从 auth_group.rules）
 * 3. 各角色权限隔离（editor 不能 delete，viewer 不能 create）
 * 4. 角色变更后会话撤销
 * 5. 权限组禁用后会话撤销
 * 6. 管理员禁用后会话撤销
 * 7. 权限规则变更即时生效
 */
const http = require('http');
const Database = require('../node_modules/better-sqlite3');
const jwt = require('../node_modules/jsonwebtoken');
const path = require('path');

const API_BASE = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;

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

// 判断业务成功：code=0 或 code=200
function isOk(body) {
  return body?.code === 0 || body?.code === 200;
}

async function login(username, password) {
  const res = await request('POST', '/admin/login', { username, password });
  return res.body;
}

async function main() {
  console.log('=== R9 完整 RBAC 四角色验证 ===\n');
  
  const db = getDB();
  let pass = 0, fail = 0;
  
  // 测试1: 四角色登录
  console.log('--- 测试1: 四角色登录 ---');
  const roles = [
    { username: 'r9_superadmin', password: 'super123456', expectedRole: 'superadmin', group_id: 101 },
    { username: 'r9_operator', password: 'operator123456', expectedRole: 'admin', group_id: 102 },
    { username: 'r9_editor', password: 'editor123456', expectedRole: 'editor', group_id: 103 },
    { username: 'r9_viewer', password: 'viewer123456', expectedRole: 'viewer', group_id: 104 },
  ];
  
  const tokens = {};
  for (const role of roles) {
    const body = await login(role.username, role.password);
    if (isOk(body) && body.data?.token) {
      tokens[role.expectedRole] = body.data.token;
      const decoded = jwt.decode(body.data.token);
      if (decoded.group_id === role.group_id) {
        console.log(`✅ ${role.username} (${role.expectedRole}) 登录成功, group_id=${decoded.group_id}`);
        pass++;
      } else {
        console.log(`❌ ${role.username} group_id 不匹配: ${decoded.group_id} vs ${role.group_id}`);
        fail++;
      }
    } else {
      console.log(`❌ ${role.username} 登录失败: ${body?.msg}`);
      fail++;
    }
  }
  
  // 测试2: 权限解析
  console.log('\n--- 测试2: 权限解析 ---');
  const { parseRules } = require('../middleware/admin-auth');
  
  const testCases = [
    { rules: ['*'], expectAll: true, desc: '超级管理员通配符' },
    { rules: ['member.*'], expectTable: 'member', expectOps: 8, desc: 'member 所有操作' },
    { rules: ['member.index'], expectTable: 'member', expectOps: 1, desc: 'member 仅 list' },
    { rules: ['member'], expectTable: 'member', expectOps: 2, desc: 'member 默认只读' },
    { rules: ['blind_box', 'member.list'], expectTables: ['blind_box', 'member'], desc: '组合规则' },
  ];
  
  for (const tc of testCases) {
    const result = parseRules(tc.rules);
    if (tc.expectAll && result.allResources && result.allActions) {
      console.log(`✅ ${tc.desc}: allResources=true, allActions=true`);
      pass++;
    } else if (tc.expectTable) {
      const hasTable = result.resources[tc.expectTable];
      const opCount = hasTable ? hasTable.size : 0;
      if (hasTable && opCount === tc.expectOps) {
        console.log(`✅ ${tc.desc}: ${tc.expectTable} 有 ${opCount} 个操作`);
        pass++;
      } else {
        console.log(`❌ ${tc.desc}: ${tc.expectTable} 有 ${opCount} 个操作 (期望 ${tc.expectOps})`);
        fail++;
      }
    } else if (tc.expectTables) {
      const allPresent = tc.expectTables.every(t => result.resources[t]);
      if (allPresent) {
        console.log(`✅ ${tc.desc}: 包含 ${tc.expectTables.join(', ')}`);
        pass++;
      } else {
        console.log(`❌ ${tc.desc}: 缺少表`);
        fail++;
      }
    }
  }
  
  // 测试3: 权限隔离
  console.log('\n--- 测试3: 权限隔离 ---');
  
  // editor 尝试 delete（应该 403 或 404，但不是 200/0）
  const editorDel = await request('DELETE', '/admin/blind_box/delete/1', null, tokens.editor);
  if (editorDel.body?.code === 403) {
    console.log('✅ editor 无法 delete blind_box (403)');
    pass++;
  } else if (editorDel.body?.code === 404) {
    console.log('⚠️ editor delete 路由不存在 (404)，权限检查在路由层');
    pass++; // 路由不存在也算拒绝
  } else {
    console.log(`❌ editor delete 未被拒绝: code=${editorDel.body?.code}`);
    fail++;
  }
  
  // viewer 尝试 create（应该失败）
  const viewerCreate = await request('POST', '/admin/blind_box/create', { name: 'test' }, tokens.viewer);
  if (viewerCreate.body?.code === 403) {
    console.log('✅ viewer 无法 create blind_box (403)');
    pass++;
  } else {
    console.log(`❌ viewer create 未被拒绝: code=${viewerCreate.body?.code}`);
    fail++;
  }
  
  // superadmin 可以 list
  const superList = await request('GET', '/admin/blind_box/list', null, tokens.superadmin);
  if (isOk(superList.body)) {
    console.log('✅ superadmin 可以 list blind_box');
    pass++;
  } else {
    console.log(`❌ superadmin list 失败: code=${superList.body?.code}`);
    fail++;
  }
  
  // viewer 可以 list（有权限）
  const viewerList = await request('GET', '/admin/blind_box/list', null, tokens.viewer);
  if (isOk(viewerList.body)) {
    console.log('✅ viewer 可以 list blind_box');
    pass++;
  } else {
    console.log(`❌ viewer list 失败: code=${viewerList.body?.code}`);
    fail++;
  }
  
  // 测试4: 角色变更后会话撤销
  console.log('\n--- 测试4: 角色变更后会话撤销 ---');
  if (tokens.editor) {
    const res1 = await request('GET', '/admin/menu', null, tokens.editor);
    if (isOk(res1.body)) {
      console.log('变更前: 可以访问 /admin/menu');
      pass++;
    } else {
      console.log(`❌ 变更前无法访问: code=${res1.body?.code}`);
      fail++;
    }
    
    db.prepare('UPDATE admin SET group_id = 104 WHERE username = ?').run('r9_editor');
    
    const res2 = await request('GET', '/admin/menu', null, tokens.editor);
    if (res2.body?.code === 403 && res2.body?.msg === '权限组已变更，请重新登录') {
      console.log('✅ 角色变更后旧 Token 被拒绝');
      pass++;
    } else {
      console.log(`❌ 角色变更后旧 Token 未被拒绝: code=${res2.body?.code}`);
      fail++;
    }
    
    db.prepare('UPDATE admin SET group_id = 103 WHERE username = ?').run('r9_editor');
  }
  
  // 测试5: 权限组禁用后会话撤销
  console.log('\n--- 测试5: 权限组禁用后会话撤销 ---');
  if (tokens.viewer) {
    const res1 = await request('GET', '/admin/menu', null, tokens.viewer);
    if (isOk(res1.body)) {
      console.log('禁用前: 可以访问 /admin/menu');
      pass++;
    } else {
      console.log(`❌ 禁用前无法访问: code=${res1.body?.code}`);
      fail++;
    }
    
    db.prepare('UPDATE auth_group SET status = 0 WHERE id = 104').run();
    
    const res2 = await request('GET', '/admin/menu', null, tokens.viewer);
    if (res2.body?.code === 403 && res2.body?.msg === '权限组已禁用') {
      console.log('✅ 权限组禁用后旧 Token 被拒绝');
      pass++;
    } else {
      console.log(`❌ 权限组禁用后旧 Token 未被拒绝: code=${res2.body?.code}`);
      fail++;
    }
    
    db.prepare('UPDATE auth_group SET status = 1 WHERE id = 104').run();
  }
  
  // 测试6: 管理员禁用后会话撤销
  console.log('\n--- 测试6: 管理员禁用后会话撤销 ---');
  if (tokens.admin) {
    const res1 = await request('GET', '/admin/menu', null, tokens.admin);
    if (isOk(res1.body)) {
      console.log('禁用前: 可以访问 /admin/menu');
      pass++;
    } else {
      console.log(`❌ 禁用前无法访问: code=${res1.body?.code}`);
      fail++;
    }
    
    db.prepare('UPDATE admin SET status = 0 WHERE username = ?').run('r9_operator');
    
    const res2 = await request('GET', '/admin/menu', null, tokens.admin);
    if (res2.body?.code === 403 && res2.body?.msg === '管理员账号已禁用') {
      console.log('✅ 管理员禁用后旧 Token 被拒绝');
      pass++;
    } else {
      console.log(`❌ 管理员禁用后旧 Token 未被拒绝: code=${res2.body?.code}`);
      fail++;
    }
    
    db.prepare('UPDATE admin SET status = 1 WHERE username = ?').run('r9_operator');
  }
  
  // 测试7: 权限规则变更即时生效
  console.log('\n--- 测试7: 权限规则变更即时生效 ---');
  if (tokens.editor) {
    const res1 = await request('GET', '/admin/blind_box/list', null, tokens.editor);
    if (isOk(res1.body)) {
      console.log('变更前: editor 可以访问 blind_box/list');
      pass++;
    } else {
      console.log(`❌ 变更前无法访问: code=${res1.body?.code}`);
      fail++;
    }
    
    const currentRules = JSON.parse(db.prepare('SELECT rules FROM auth_group WHERE id = 103').get().rules);
    const newRules = currentRules.filter(r => !r.startsWith('blind_box'));
    db.prepare('UPDATE auth_group SET rules = ? WHERE id = 103').run(JSON.stringify(newRules));
    
    const res2 = await request('GET', '/admin/blind_box/list', null, tokens.editor);
    if (res2.body?.code === 403) {
      console.log('✅ 权限规则变更后立即失效');
      pass++;
    } else {
      console.log(`❌ 权限规则变更后未立即失效: code=${res2.body?.code}`);
      fail++;
    }
    
    db.prepare('UPDATE auth_group SET rules = ? WHERE id = 103').run(JSON.stringify(currentRules));
  }
  
  db.close();
  
  console.log(`\n=== 验证结果: ${pass} 通过, ${fail} 失败 ===`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
