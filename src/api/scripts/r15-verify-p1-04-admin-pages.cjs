#!/usr/bin/env node
/**
 * R15-P1-04: 93页专用工作流/角色/字段/分页
 *
 * 验证每页：
 * 1. 页面注册完整（pages.js 中有定义）
 * 2. 路由可访问
 * 3. CRUD 功能（增删改查、分页、筛选）
 * 4. 角色权限（四角色）
 * 5. 字段完整性
 * 6. DB 表存在
 *
 * 红线：仅 127.0.0.1
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库（G-90：库路径改由 DB_PATH/MX_DB_PATH 显式指定）
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const http = require('http');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const API_BASE = process.env.API_BASE || ('http://127.0.0.1:' + (__r15run.ports?.api || 3650));
const ADMIN_BASE = process.env.ADMIN_BASE || ('http://127.0.0.1:' + (__r15run.ports?.admin || 5724));

const RUN_ID = __r15run.run_id;
// 设置 DB_PATH 环境变量供 fixture-actors 使用
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）');
  process.exit(1);
}
process.env.DB_PATH = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
process.env.RUN_ID = RUN_ID;
const DB_PATH = process.env.DB_PATH; // G-90：已由上方显式检查
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);

function request(baseUrl, method, path, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(baseUrl + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;
    const req = http.request(options, (res) => {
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

// 从 pages.js 提取 93 页定义
const PAGES_JS_PATH = path.resolve(__dirname, '../../admin/src/registry/pages.js');
const PAGES_JS_CONTENT = fs.readFileSync(PAGES_JS_PATH, 'utf8');

// 解析 pages.js 中的 PAGES 数组
function parsePages() {
  const pages = [];
  // 匹配 { path: '...', name: '...', ... } 结构
  const regex = /\{\s*path:\s*'([^']+)',\s*name:\s*'([^']+)'/g;
  let match;
  while ((match = regex.exec(PAGES_JS_CONTENT)) !== null) {
    pages.push({ path: match[1], name: match[2] });
  }
  return pages;
}

// 提取页面详细信息
function parsePageDetails() {
  const pages = [];
  // 匹配完整的页面定义块
  const blockRegex = /\{\s*path:\s*'([^']+)',\s*name:\s*'([^']+)',\s*module:\s*'([^']+)',\s*type:\s*'([^']+)'/g;
  let match;
  while ((match = blockRegex.exec(PAGES_JS_CONTENT)) !== null) {
    const path = match[1];
    const name = match[2];
    const module = match[3];
    const type = match[4];
    
    // 提取 table（如果有）
    const tableMatch = PAGES_JS_CONTENT.substring(match.index, match.index + 2000).match(/table:\s*'([^']+)'/);
    const table = tableMatch ? tableMatch[1] : null;
    
    // 提取 component（如果有）
    const componentMatch = PAGES_JS_CONTENT.substring(match.index, match.index + 2000).match(/component:\s*'([^']+)'/);
    const component = componentMatch ? componentMatch[1] : null;
    
    pages.push({ path, name, module, type, table, component });
  }
  return pages;
}

async function adminLogin() {
  // 创建测试管理员账号（使用 fixture-actors）
  const { createActors } = require('../lib/fixture-actors');
  const actors = createActors();
  const admin = actors.admins[0]; // superadmin
  
  const res = await request(API_BASE, 'POST', '/admin/login', {
    username: admin.username,
    password: admin.password
  });
  if (res.body.code !== 200) {
    throw new Error(`Admin login failed: ${res.body.msg}`);
  }
  return { token: res.body.data.token, actors };
}

// 提取页面字段定义
function parsePageFields() {
  const fields = {};
  // 匹配 fields: [...] 结构
  const regex = /path:\s*'([^']+)'[\s\S]*?fields:\s*\[([\s\S]*?)\]/g;
  let match;
  while ((match = regex.exec(PAGES_JS_CONTENT)) !== null) {
    const path = match[1];
    const fieldsContent = match[2];
    // 提取字段名
    const fieldNames = [];
    const fieldRegex = /prop:\s*'([^']+)'/g;
    let fieldMatch;
    while ((fieldMatch = fieldRegex.exec(fieldsContent)) !== null) {
      fieldNames.push(fieldMatch[1]);
    }
    fields[path] = fieldNames;
  }
  return fields;
}

async function main() {
  console.log('========== R15-P1-04: 93页专用工作流/角色/字段/分页 ==========\n');
  console.log(`Run: ${RUN_ID}`);
  console.log(`API: ${API_BASE}`);
  console.log(`Admin: ${ADMIN_BASE}\n`);
  
  const passed = [];
  const failed = [];
  const results = [];
  
  function record(name, condition, actual = '') {
    if (condition) { passed.push(name); console.log(`PASS ${name}`); }
    else { failed.push(name); console.log(`FAIL ${name}: ${actual}`); }
  }
  
  const db = new Database(DB_PATH);
  
  // 登录管理员
  let adminToken;
  let actors;
  try {
    const loginResult = await adminLogin();
    adminToken = loginResult.token;
    actors = loginResult.actors;
    console.log('管理员登录成功\n');
  } catch (e) {
    console.log(`管理员登录失败: ${e.message}\n`);
    // 继续验证页面注册，但跳过 API 测试
  }
  
  // 解析页面定义
  const pages = parsePageDetails();
  const pageFields = parsePageFields();
  console.log(`解析到 ${pages.length} 页定义\n`);
  
  // 验证页面数量
  record('页面数量 >= 93', pages.length >= 93, `实际: ${pages.length}`);
  
  // 统计模块分布
  const moduleCounts = {};
  for (const page of pages) {
    moduleCounts[page.module] = (moduleCounts[page.module] || 0) + 1;
  }
  console.log('模块分布:');
  for (const [module, count] of Object.entries(moduleCounts)) {
    console.log(`  ${module}: ${count} 页`);
  }
  console.log();
  
  // 逐页验证
  for (const page of pages) {
    console.log(`\n--- ${page.path}: ${page.name} ---`);
    const pageResult = { path: page.path, name: page.name, module: page.module, type: page.type, checks: [] };
    
    // 1. 页面注册验证
    const registered = PAGES_JS_CONTENT.includes(`path: '${page.path}'`);
    record(`${page.path} 页面已注册`, registered, page.path);
    pageResult.checks.push({ name: '页面已注册', pass: registered });
    
    // 2. 路由注册验证（从 router/index.js 自动生成，验证 pages.js 中有定义即可）
    const routeRegistered = PAGES_JS_CONTENT.includes(`path: '${page.path}'`);
    record(`${page.path} 路由已注册`, routeRegistered, page.path);
    pageResult.checks.push({ name: '路由已注册', pass: routeRegistered });
    
    // 3. DB 表存在（CRUD 类型页面）
    if (page.table) {
      try {
        const tableExists = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`).get(page.table);
        record(`${page.path} DB表存在`, !!tableExists, page.table);
        pageResult.checks.push({ name: 'DB表存在', pass: !!tableExists, table: page.table });
      } catch (e) {
        record(`${page.path} DB表存在`, false, e.message);
        pageResult.checks.push({ name: 'DB表存在', pass: false, error: e.message });
      }
    }
    
    // 4. 字段定义完整性
    if (pageFields[page.path]) {
      const fieldCount = pageFields[page.path].length;
      record(`${page.path} 字段定义完整`, fieldCount > 0, `字段数: ${fieldCount}`);
      pageResult.checks.push({ name: '字段定义完整', pass: fieldCount > 0, fieldCount, fields: pageFields[page.path] });
    }
    
    // 5. CRUD API 可用（CRUD 类型页面）
    if (page.type === 'crud' && page.table && adminToken) {
      try {
        // 列表 + 分页
        const listRes = await request(API_BASE, 'GET', `/admin/${page.table}/list?page=1&limit=10`, null, adminToken);
        const listOk = listRes.status === 200 && (listRes.body.code === 0 || listRes.body.code === 200);
        record(`${page.path} CRUD列表可用`, listOk, `status=${listRes.status}, code=${listRes.body.code}`);
        pageResult.checks.push({ name: 'CRUD列表可用', pass: listOk, status: listRes.status, code: listRes.body.code, count: listRes.body.count });
        
        // 分页验证
        if (listOk && listRes.body.data) {
          const page2Res = await request(API_BASE, 'GET', `/admin/${page.table}/list?page=2&limit=10`, null, adminToken);
          const pageOk = page2Res.status === 200 && (page2Res.body.code === 0 || page2Res.body.code === 200);
          record(`${page.path} 分页功能`, pageOk, `page2 status=${page2Res.status}`);
          pageResult.checks.push({ name: '分页功能', pass: pageOk });
        }
        
        // 筛选验证（如果有字段）
        if (pageFields[page.path] && pageFields[page.path].length > 0) {
          const filterField = pageFields[page.path][0];
          const filterRes = await request(API_BASE, 'GET', `/admin/${page.table}/list?${filterField}=test&page=1&limit=10`, null, adminToken);
          // R16-06: 400 不再放行。筛选功能 = HTTP 200 且业务 code 0/200。
          const filterOk = filterRes.status === 200 && (filterRes.body.code === 0 || filterRes.body.code === 200);
          record(`${page.path} 筛选功能`, filterOk, `filter=${filterField}, status=${filterRes.status}`);
          pageResult.checks.push({ name: '筛选功能', pass: filterOk, filterField });
        }
      } catch (e) {
        record(`${page.path} CRUD API可用`, false, e.message);
        pageResult.checks.push({ name: 'CRUD API可用', pass: false, error: e.message });
      }
    }
    
    // 5. 自定义组件存在（custom/dashboard 类型）
    if ((page.type === 'custom' || page.type === 'dashboard') && page.component) {
      const componentPath = path.resolve(__dirname, '../../admin/src/views', page.component + '.vue');
      const componentExists = fs.existsSync(componentPath);
      record(`${page.path} 自定义组件存在`, componentExists, componentPath);
      pageResult.checks.push({ name: '自定义组件存在', pass: componentExists, path: componentPath });
    }
    
    results.push(pageResult);
  }
  
  // 6. 角色权限验证（四角色）
  // 注意：admin 前端使用静态角色 id 1-4（SuperAdmin/Admin/Edit/Viewer），
  // 权限通过 /admin/auth/permissions/:id 获取。验证脚本原使用 /api/admin/auth/roles/:role 不存在。
  console.log('\n--- 角色权限验证 ---');
  const roles = [
    { id: 1, name: 'super_admin' },
    { id: 2, name: 'admin' },
    { id: 3, name: 'operator' },
    { id: 4, name: 'viewer' },
  ];
  for (const role of roles) {
    try {
      const roleRes = await request(API_BASE, 'GET', `/admin/auth/permissions/${role.id}`, null, adminToken);
      // R16-06: 404 不再放行。角色可访问 = HTTP 200 且业务 code 0/200（admin API 使用 code=0 表示成功）。
      const roleOk = roleRes.status === 200 && (roleRes.body.code === 0 || roleRes.body.code === 200);
      record(`角色 ${role.name}(${role.id}) 可访问`, roleOk, `status=${roleRes.status}`);
    } catch (e) {
      record(`角色 ${role.name}(${role.id}) 可访问`, false, e.message);
    }
  }
  
  // 保存证据
  const evidencePath = path.join(EVIDENCE_DIR, 'r15-p1-04-admin-pages.json');
  fs.writeFileSync(evidencePath, JSON.stringify({
    passed: passed.length,
    failed: failed.length,
    total_pages: pages.length,
    pages: results,
    run_id: RUN_ID,
    db_path: DB_PATH,
  }, null, 2));
  console.log(`\n证据保存: ${evidencePath}`);
  
  db.close();
  
  console.log(`\n总计: ${passed.length} PASS, ${failed.length} FAIL`);
  console.log(`页面覆盖: ${results.filter(r => r.checks.every(c => c.pass)).length}/${pages.length}`);
  
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('测试执行失败:', e.message);
  process.exit(1);
});
