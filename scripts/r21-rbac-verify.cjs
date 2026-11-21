#!/usr/bin/env node
// R20 R19-04: 四角色 RBAC 验证
// 验证四角色独立正常登录，分别验证真实资源/动作允许和拒绝、越权和字段范围及无副作用
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = 'E:/逆向/1/docs/evidence/r15-20261110T135852Z-163407';
const API_BASE = 'http://127.0.0.1:3650';
const ADMIN_BASE = 'http://127.0.0.1:5724';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'r21-rbac-results.json');

function httpRequest(baseUrl, options, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(baseUrl + options.path);
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: options.method || 'GET',
      headers: options.headers || {}
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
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
  const Database = require('E:/逆向/1/src/api/node_modules/better-sqlite3');
  return new Database(path.join(EVIDENCE_DIR, 'runtime.db'));
}

async function main() {
  const results = { timestamp: new Date().toISOString(), run_id: 'r15-20261110T135852Z-163407', tests: [] };
  let pass = 0, fail = 0;

  const db = getDB();

  // 四角色账号
  const accounts = [
    { username: 'r21_superadmin', password: 'R21test123456', expectedRole: 'superadmin', group_id: 318 },
    { username: 'r21_admin', password: 'R21test123456', expectedRole: 'admin', group_id: 319 },
    { username: 'r21_editor', password: 'R21test123456', expectedRole: 'editor', group_id: 320 },
    { username: 'r21_viewer', password: 'R21test123456', expectedRole: 'viewer', group_id: 321 }
  ];

  // 1. 四角色登录
  const tokens = {};
  for (const acc of accounts) {
    const res = await httpRequest(API_BASE, {
      path: '/admin/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { username: acc.username, password: acc.password });

    const token = res.body?.data?.token;
    const role = res.body?.data?.admin?.role || JSON.parse(Buffer.from(token?.split('.')[1] || '', 'base64').toString() || '{}').role;
    const passed = [0, 200].includes(res.body?.code) && !!token && role === acc.expectedRole;
    results.tests.push({
      name: `login_${acc.username}`,
      account: acc.username,
      expectedRole: acc.expectedRole,
      actualRole: role,
      loginCode: res.body?.code,
      tokenPresent: !!token,
      passed
    });
    if (passed) pass++; else fail++;
    tokens[acc.username] = token;
  }

  // 2. 验证各角色资源访问权限
  // superadmin: 允许所有
  // admin: 允许 member.* box.* order.*，拒绝其他
  // editor: 允许 member.index box.index，拒绝其他
  // viewer: 允许 member.index，拒绝其他

  const testCases = [
    // [role, path, method, body, shouldAllow]
    ['superadmin', '/admin/member/list', 'GET', null, true],
    ['superadmin', '/admin/blind_box/list', 'GET', null, true],
    ['superadmin', '/admin/blind_box_order/list', 'GET', null, true],
    ['superadmin', '/admin/config_website/list', 'GET', null, true],
    ['admin', '/admin/member/list', 'GET', null, true],
    ['admin', '/admin/blind_box/list', 'GET', null, true],
    ['admin', '/admin/blind_box_order/list', 'GET', null, true],
    ['admin', '/admin/config_website/list', 'GET', null, false], // 不在 rules 中
    ['editor', '/admin/member/list', 'GET', null, true],
    ['editor', '/admin/blind_box/list', 'GET', null, true],
    ['editor', '/admin/blind_box_order/list', 'GET', null, false], // 不在 rules 中
    ['editor', '/admin/config_website/list', 'GET', null, false],
    ['viewer', '/admin/member/list', 'GET', null, true],
    ['viewer', '/admin/blind_box/list', 'GET', null, false], // 不在 rules 中
    ['viewer', '/admin/blind_box_order/list', 'GET', null, false],
    ['viewer', '/admin/config_website/list', 'GET', null, false],
  ];

  for (const [role, apiPath, method, body, shouldAllow] of testCases) {
    const username = `r21_${role}`;
    const token = tokens[username];
    if (!token) {
      results.tests.push({
        name: `rbac_${role}_${apiPath}`,
        role, path: apiPath, method,
        expectedAllow: shouldAllow,
        actualAllow: null,
        error: 'NO_TOKEN',
        passed: false
      });
      fail++;
      continue;
    }

    const res = await httpRequest(API_BASE, {
      path: apiPath,
      method,
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
    }, body);

    // 判断是否允许：code=0 或 200 表示允许，403 表示拒绝
    const allowed = [0, 200].includes(res.body?.code);
    const passed = allowed === shouldAllow;
    results.tests.push({
      name: `rbac_${role}_${apiPath}`,
      role, path: apiPath, method,
      expectedAllow: shouldAllow,
      actualAllow: allowed,
      responseCode: res.body?.code,
      responseMsg: res.body?.msg,
      passed
    });
    if (passed) pass++; else fail++;
  }

  // 3. 验证写操作权限（editor 不允许创建，superadmin 允许）
  // 使用 blind_box 表（editor 有 list 权限，但无 create 权限）
  const writeTests = [
    ['superadmin', '/admin/blind_box/create', 'POST', { name: 'RBAC测试', price: 10, status: 1 }, true],
    ['admin', '/admin/blind_box/create', 'POST', { name: 'RBAC测试', price: 10, status: 1 }, true],
    ['editor', '/admin/blind_box/create', 'POST', { name: 'RBAC测试', price: 10, status: 1 }, false],
    ['viewer', '/admin/blind_box/create', 'POST', { name: 'RBAC测试', price: 10, status: 1 }, false],
  ];

  for (const [role, apiPath, method, body, shouldAllow] of writeTests) {
    const username = `r21_${role}`;
    const token = tokens[username];
    const res = await httpRequest(API_BASE, {
      path: apiPath,
      method,
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
    }, body);

    const allowed = [0, 200].includes(res.body?.code);
    const passed = allowed === shouldAllow;
    results.tests.push({
      name: `rbac_write_${role}_${apiPath}`,
      role, path: apiPath, method,
      expectedAllow: shouldAllow,
      actualAllow: allowed,
      responseCode: res.body?.code,
      responseMsg: res.body?.msg,
      passed
    });
    if (passed) pass++; else fail++;
  }

  // 4. 验证 DB 无副作用（editor/viewer 写操作不应创建记录）
  const boxCountBefore = db.prepare('SELECT COUNT(*) as c FROM blind_box').get().c;
  const editorCreateRes = await httpRequest(API_BASE, {
    path: '/admin/blind_box/create',
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokens['r21_editor']}`, 'Content-Type': 'application/json' }
  }, { name: 'RBAC无副作用测试', price: 10, status: 1 });
  const boxCountAfter = db.prepare('SELECT COUNT(*) as c FROM blind_box').get().c;

  const noSideEffect = boxCountAfter === boxCountBefore && editorCreateRes.body?.code !== 200;
  results.tests.push({
    name: 'rbac_no_side_effect_editor',
    role: 'editor',
    boxCountBefore,
    boxCountAfter,
    createCode: editorCreateRes.body?.code,
    createMsg: editorCreateRes.body?.msg,
    passed: noSideEffect
  });
  if (noSideEffect) pass++; else fail++;

  // 5. 验证审计日志（superadmin 写操作应记录审计）
  const auditBefore = db.prepare('SELECT COUNT(*) as c FROM admin_audit_log').get().c;
  await httpRequest(API_BASE, {
    path: '/admin/blind_box/create',
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokens['r21_superadmin']}`, 'Content-Type': 'application/json' }
  }, { name: 'RBAC审计测试', price: 10, status: 1 });
  const auditAfter = db.prepare('SELECT COUNT(*) as c FROM admin_audit_log').get().c;

  results.tests.push({
    name: 'rbac_audit_log_superadmin',
    role: 'superadmin',
    auditBefore,
    auditAfter,
    auditCreated: auditAfter - auditBefore,
    passed: auditAfter > auditBefore
  });
  if (auditAfter > auditBefore) pass++; else fail++;

  // 6. 验证敏感字段过滤（登录响应不含 password）
  const loginRes = await httpRequest(API_BASE, {
    path: '/admin/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { username: 'r21_superadmin', password: 'R21test123456' });

  const adminData = loginRes.body?.data?.admin || {};
  const hasPassword = !!adminData.password && adminData.password !== '[REDACTED]';
  results.tests.push({
    name: 'rbac_sensitive_field_filter',
    hasPassword,
    passwordValue: adminData.password,
    adminFields: Object.keys(adminData),
    passed: !hasPassword
  });
  if (!hasPassword) pass++; else fail++;

  db.close();

  results.summary = { pass, fail, total: pass + fail };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
  console.log(`\n=== R19-04 RBAC 结果: ${pass} PASS, ${fail} FAIL ===`);
  console.log(`Evidence: ${RESULT_FILE}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
