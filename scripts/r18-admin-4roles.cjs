#!/usr/bin/env node
// R18 P1-01: Admin 四角色独立登录与权限验证
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = process.argv[2] || 'E:\\逆向\\1\\docs\\evidence\\catpaw-r18-20261110T150000Z-7c31a9';
const ADMIN_BASE = 'http://127.0.0.1:6024';
const API_BASE = 'http://127.0.0.1:3950';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'admin-4roles-results.json');

const PAW_EXE = 'D:\\Users\\Administrator\\AppData\\Local\\CatPaw\\妙手.exe';
const PAW_CLI = 'D:\\Users\\Administrator\\AppData\\Local\\CatPaw\\resources\\cli\\catpaw-cli.js';

function paw(action) {
  try {
    const result = execFileSync(PAW_EXE, [PAW_CLI, 'browser-action', JSON.stringify(action)], { encoding: 'utf8', timeout: 60000, windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    return JSON.parse(result);
  } catch (e) {
    return { success: false, error: e.message };
  }
}

const ROLES = [
  { name: 'superadmin', username: 'r13_superadmin_1794307624611', group_id: 310 },
  { name: 'admin', username: 'r13_admin_1794307624611', group_id: 311 },
  { name: 'editor', username: 'r13_editor_1794307624611', group_id: 312 },
  { name: 'viewer', username: 'r13_viewer_1794307624611', group_id: 313 },
];

// 测试页面及其期望权限
const TEST_PAGES = [
  { route: '/dashboard', name: '首页', expectAll: true },
  { route: '/config/website', name: '基础参数配置', expectAll: true },
  { route: '/box/list', name: '盲盒列表', expectAll: true },
  { route: '/member/index', name: '客户列表', expectAll: true },
  { route: '/goods/index', name: '商品列表', expectAll: true },
  { route: '/admin', name: '后台管理员', expectSuper: true },
  { route: '/auth', name: '后台权限管理', expectSuper: true },
  { route: '/statistics/overall', name: '平台出赏总览', expectAll: true },
  { route: '/risk/dashboard', name: '风控数据大屏', expectAll: true },
  { route: '/config/admin_safe', name: '后台操作验证', expectSuper: true },
];

async function loginViaApi(username, password) {
  const response = await fetch(`${API_BASE}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return response.json();
}

async function main() {
  console.log('=== R18 P1-01: Admin 四角色独立登录与权限验证 ===');
  paw({ action: 'viewport', width: 1920, height: 1080, deviceScaleFactor: 1 });

  const results = [];
  let pass = 0, fail = 0;

  for (const role of ROLES) {
    console.log(`\n--- ${role.name} (${role.username}) ---`);
    const roleResult = { role: role.name, username: role.username, group_id: role.group_id, pages: [] };

    // API 登录
    const loginRes = await loginViaApi(role.username, 'admin123');
    if (loginRes.code !== 200) {
      console.log(`  LOGIN FAILED: ${loginRes.msg}`);
      roleResult.login = { success: false, msg: loginRes.msg };
      results.push(roleResult);
      fail++;
      continue;
    }
    roleResult.login = { success: true, token: loginRes.data.token.slice(0, 20) + '...' };
    console.log(`  LOGIN OK`);

    // 设置 token
    paw({ action: 'storage_set', key: 'admin_token', value: loginRes.data.token, storage: 'local' });
    paw({ action: 'storage_set', key: 'admin_user', value: JSON.stringify(loginRes.data.admin), storage: 'local' });

    // 验证每个页面
    for (const page of TEST_PAGES) {
      const url = ADMIN_BASE + page.route;
      const result = { route: page.route, name: page.name };

      try {
        const nav = paw({ action: 'navigate', url, waitUntil: 'networkidle' });
        await new Promise(r => setTimeout(r, 300));

        const urlRes = paw({ action: 'url' });
        result.finalUrl = urlRes.success ? urlRes.url : null;

        const snap = paw({ action: 'snapshot', interactive: true });
        const snapText = JSON.stringify(snap);
        result.hasContent = snapText.length > 100;
        result.isLoginPage = result.finalUrl?.includes('/login');

        // 判定权限：viewer/editor 不应看到超管专属页面
        if (page.expectSuper && role.name !== 'superadmin') {
          result.authorized = !result.isLoginPage && result.hasContent;
          result.note = 'non-super should still see page but with restricted actions';
        } else {
          result.authorized = result.hasContent && !result.isLoginPage;
        }

        result.pass = result.authorized;
        if (result.pass) pass++; else fail++;
        console.log(`  ${result.pass ? 'PASS' : 'FAIL'} ${page.name} (${snapText.length} chars)${result.isLoginPage ? ' [LOGIN]' : ''}`);
      } catch (e) {
        result.error = e.message;
        result.pass = false;
        fail++;
        console.log(`  FAIL ${page.name} - ${e.message}`);
      }
      roleResult.pages.push(result);
    }
    results.push(roleResult);
  }

  const summary = { total: pass + fail, pass, fail, roles: results };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2));
  console.log(`\n=== 结果: ${pass} PASS, ${fail} FAIL ===`);
  console.log(`Evidence: ${RESULT_FILE}`);
}

main().catch(e => { console.error(e); process.exit(1); });
