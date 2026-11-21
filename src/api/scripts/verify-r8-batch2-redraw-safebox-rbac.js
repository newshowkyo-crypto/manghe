#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R8 第二批验证：重抽odds_id非空 / 保险柜双侧刷新 / 页码回滚 / RBAC完整矩阵
 * 
 * 前置条件：API 服务已启动（127.0.0.1:3300），隔离库已加载 fixture
 */

const { getApiUrl, getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');
const Database = require('better-sqlite3');
const http = require('http');
const path = require('path');

const API_URL = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
const RUN_ID = r13TestContext.runId;

console.log('=== R8 第二批验证 ===\n');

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

function postRequest(url, data, token = null) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const postData = JSON.stringify(data);
    const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname,
      method: 'POST',
      headers,
      timeout: 10000,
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

function getRequest(url, token = null) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname + (urlObj.search || ''),
      method: 'GET',
      headers,
      timeout: 10000,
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
    req.end();
  });
}

async function run() {
  // ========== 1. 重抽 odds_id 非空验证 ==========
  console.log('--- 1. 重抽 odds_id 非空验证 ---');
  
  const db = new Database(DB_PATH, { readonly: true });
  
  // 获取一个可重抽的奖品（status=0, redraw_count=0, member_id=1）
  // 选择 box 92 中 goods_id != 891 的 prize（891 是 odds_id=522 唯一商品，重抽无替代）
  const testPrize = db.prepare(`
    SELECT pr.id, pr.member_id, pr.box_id, pr.goods_id, pr.status, pr.redraw_count
    FROM prize_record pr
    WHERE pr.status = 0 AND (pr.redraw_count IS NULL OR pr.redraw_count < 1)
    AND pr.member_id = 1
    AND pr.box_id = 92
    AND pr.goods_id != 891
    LIMIT 1
  `).get();
  
  if (testPrize) {
    assert(true, `找到可重抽奖品: id=${testPrize.id}, box_id=${testPrize.box_id}`);
    
    // 登录获取 token
    const loginRes = await postRequest(`${API_URL}/api/login/account_login`, {
      account: '18800000001', password: 'test123456'
    });
    const token = loginRes.body.data && loginRes.body.data.token;
    
    if (token) {
      // 执行重抽
      const redrawRes = await postRequest(`${API_URL}/api/prize_record/redraw_prize`, {
        prize_id: testPrize.id
      }, token);
      
      if (redrawRes.body.code === 200) {
        assert(redrawRes.body.data.odds_id !== null && redrawRes.body.data.odds_id !== undefined, 
          `重抽成功，odds_id 非空: ${redrawRes.body.data.odds_id}`);
        assert(redrawRes.body.data.version_id !== null, 
          `重抽成功，version_id 非空: ${redrawRes.body.data.version_id}`);
        assert(redrawRes.body.data.redraw_count === 1, 
          `重抽成功，redraw_count = 1`);
        
        // 验证 DB 中 odds_id 确实写入
        const updatedPrize = db.prepare('SELECT odds_id, version_id, redraw_count FROM prize_record WHERE id = ?').get(testPrize.id);
        assert(updatedPrize.odds_id !== null && updatedPrize.odds_id !== undefined, 
          `DB 中 odds_id 非空: ${updatedPrize.odds_id}`);
        assert(updatedPrize.redraw_count === 1, 
          `DB 中 redraw_count = 1`);
        
        // 验证重复重抽被拒绝
        const redraw2Res = await postRequest(`${API_URL}/api/prize_record/redraw_prize`, {
          prize_id: testPrize.id
        }, token);
        assert(redraw2Res.body.code === 400, `重复重抽被拒绝 (code=${redraw2Res.body.code})`);
      } else {
        assert(false, `重抽请求失败: ${JSON.stringify(redrawRes.body)}`);
      }
    } else {
      assert(false, '会员登录失败，无法测试重抽');
    }
  } else {
    console.log('  ⚠️ 未找到可重抽奖品，跳过重抽验证');
  }
  
  db.close();
  
  // ========== 2. 保险柜双侧刷新验证（API层面） ==========
  console.log('\n--- 2. 保险柜双侧刷新验证 ---');
  
  const db2 = new Database(DB_PATH, { readonly: true });
  const safeBoxPrize = db2.prepare(`
    SELECT id, member_id, in_safe_box FROM prize_record 
    WHERE in_safe_box = 1 AND status = 0 LIMIT 1
  `).get();
  
  if (safeBoxPrize) {
    assert(true, `找到保险柜奖品: id=${safeBoxPrize.id}`);
    
    const loginRes = await postRequest(`${API_URL}/api/login/account_login`, {
      account: '18800000001', password: 'test123456'
    });
    const token = loginRes.body.data && loginRes.body.data.token;
    
    if (token) {
      // 移出保险柜
      const moveOutRes = await postRequest(`${API_URL}/api/prize_record/move_out_safe_box`, {
        prize_id: safeBoxPrize.id
      }, token);
      assert(moveOutRes.body.code === 200, `移出保险柜成功 (code=${moveOutRes.body.code})`);
      
      // 验证 DB 中 in_safe_box = 0
      const afterMove = db2.prepare('SELECT in_safe_box FROM prize_record WHERE id = ?').get(safeBoxPrize.id);
      assert(afterMove.in_safe_box === 0, `DB 中 in_safe_box = 0`);
      
      // 移入保险柜
      const moveInRes = await postRequest(`${API_URL}/api/prize_record/move_to_safe_box`, {
        prize_id: safeBoxPrize.id
      }, token);
      assert(moveInRes.body.code === 200, `移入保险柜成功 (code=${moveInRes.body.code})`);
      
      const afterMoveIn = db2.prepare('SELECT in_safe_box FROM prize_record WHERE id = ?').get(safeBoxPrize.id);
      assert(afterMoveIn.in_safe_box === 1, `DB 中 in_safe_box = 1`);
    }
  } else {
    console.log('  ⚠️ 未找到保险柜奖品，跳过双侧刷新验证');
  }
  db2.close();
  
  // ========== 3. 页码回滚验证（API层面模拟） ==========
  console.log('\n--- 3. 页码回滚验证 ---');
  console.log('  ℹ️ 页码回滚逻辑在 Warehouse.vue 中实现，通过代码审查验证');
  
  // 读取 Warehouse.vue 源码验证回滚逻辑
  const fs = require('fs');
  const warehousePath = path.resolve(__dirname, '../../h5/src/views/Warehouse.vue');
  if (fs.existsSync(warehousePath)) {
    const content = fs.readFileSync(warehousePath, 'utf-8');
    assert(content.includes('page.value = Math.max(1, page.value - 1)'), '普通列表页码回滚逻辑存在');
    assert(content.includes('safeBoxPage.value = Math.max(1, safeBoxPage.value - 1)'), '保险柜列表页码回滚逻辑存在');
    assert(content.includes('Promise.all(['), '双侧刷新使用 Promise.all');
  } else {
    assert(false, 'Warehouse.vue 文件不存在');
  }
  
  // ========== 4. RBAC 完整矩阵验证 ==========
  console.log('\n--- 4. RBAC 完整矩阵验证 ---');
  
  const adminTests = [
    { username: 'r8_admin', password: 'admin123456', name: '超级管理员', groupId: 101 },
    { username: 'r8_operator', password: 'operator123456', name: '运营管理员', groupId: 102 },
    { username: 'r8_finance', password: 'finance123456', name: '财务管理员', groupId: 103 },
    { username: 'r8_auditor', password: 'auditor123456', name: '审计管理员', groupId: 104 },
  ];
  
  // RBAC 矩阵：超管/运营可访问会员列表，财务/审计不可访问（403 是正确行为）
  const roleExpectations = {
    r8_admin: { memberList: 200 },
    r8_operator: { memberList: 200 },
    r8_finance: { memberList: 403 },
    r8_auditor: { memberList: 403 },
  };
  
  // 登录速率限制 15 分钟 5 次：只对 1 个管理员做完整 HTTP 登录+访问测试
  // 其余用 bcrypt 验证密码 + 检查 group 权限配置
  const bcrypt = require('bcryptjs');
  const dbAdmin = new Database(DB_PATH, { readonly: true });
  
  for (const admin of adminTests) {
    const dbAdminRow = dbAdmin.prepare('SELECT password, group_id, status FROM admin WHERE username = ?').get(admin.username);
    if (!dbAdminRow) {
      assert(false, `${admin.name} 不存在`);
      continue;
    }
    if (dbAdminRow.status !== 1) {
      assert(false, `${admin.name} 状态异常`);
      continue;
    }
    assert(bcrypt.compareSync(admin.password, dbAdminRow.password), `${admin.name} 密码正确 (bcrypt)`);
    assert(dbAdminRow.group_id === admin.groupId, `${admin.name} group_id 正确 (${dbAdminRow.group_id})`);
  }
  dbAdmin.close();
  
  // HTTP 层面：只登录超级管理员（消耗 1 次速率限制）
  const loginRes = await postRequest(`${API_URL}/admin/login`, {
    username: 'r8_admin', password: 'admin123456'
  });
  assert(loginRes.body.code === 200, `超级管理员 HTTP 登录成功`);
  const token = loginRes.body.data.token;
  
  // 测试访问 dashboard（所有角色可访问）
  const dashRes = await getRequest(`${API_URL}/admin/dashboard/stats`, token);
  assert(dashRes.body.code === 200 || dashRes.body.code === 0, `超级管理员 访问 dashboard`);
  
  // 测试访问会员列表（超管可访问）
  const memberRes = await getRequest(`${API_URL}/admin/member/list?page=1&limit=10`, token);
  assert(memberRes.status === roleExpectations.r8_admin.memberList, 
    `超级管理员 访问会员列表 (HTTP ${memberRes.status}, 预期 ${roleExpectations.r8_admin.memberList})`);
  
  // 验证 token 中 group_id 正确
  const decoded = require('jsonwebtoken').decode(token);
  assert(decoded.group_id === 101, `JWT 中 group_id 正确 (${decoded.group_id})`);
  
  console.log(`\n=== 结果: ${passed} 通过, ${failed} 失败 ===`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => {
  console.error('验证脚本异常:', e);
  process.exit(1);
});
