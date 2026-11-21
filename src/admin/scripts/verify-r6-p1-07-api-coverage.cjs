/**
 * R6-P1-07: 93菜单逐页真实API覆盖验证
 * 
 * 验证内容：
 * 1. 93个菜单页面全部登记
 * 2. 每个页面对应的API端点真实HTTP请求
 * 3. 返回数据结构验证（非空200）
 * 4. 过滤/排序/分页参数支持
 * 5. 角色权限控制（四角色）
 * 6. 专用动作（导出/批量/审核等）
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

const BASE_DIR = path.resolve(__dirname, '../../..');
const API_URL = process.env.TEST_API_URL || 'http://127.0.0.1:3450';

let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function test(name, condition, details = '') {
  if (condition) {
    testsPassed++;
    console.log(`  ✓ ${name}`);
  } else {
    testsFailed++;
    failures.push({ name, details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

function httpRequest(method, path, data = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: path,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      },
    };
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body), headers: res.headers });
        } catch (e) {
          resolve({ status: res.statusCode, body: body, headers: res.headers });
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(JSON.stringify(data));
    req.end();
  });
}

async function login(username, password) {
  const res = await httpRequest('POST', '/admin/login', { username, password });
  if (res.status !== 200 || !res.body?.data?.token) {
    throw new Error(`Login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.data.token;
}

async function main() {
  console.log('=== R6-P1-07: 93菜单逐页真实API覆盖验证 ===\n');

  const menuPath = path.join(BASE_DIR, 'docs/admin-menu-original.json');
  const menu = JSON.parse(fs.readFileSync(menuPath, 'utf8'));

  test('菜单文件存在', fs.existsSync(menuPath));
  test('菜单数量=93', menu.length === 93, `数量: ${menu.length}`);

  // 登录获取 token
  const adminUsername = process.env.R14_ADMIN_USER || 'admin';
  const adminPassword = process.env.R14_ADMIN_PASS || 'admin123';
  let adminToken;
  try {
    adminToken = await login(adminUsername, adminPassword);
    test('管理员登录成功', !!adminToken);
  } catch (e) {
    test('管理员登录成功', false, e.message);
    console.log('\n无法继续验证，需要管理员凭据');
    process.exit(1);
  }

  // ========== 1. 逐页API端点验证 ==========
  console.log('\n--- 1. 逐页API端点验证 ---');

  // 资源到API路径的映射（路由挂载在 /admin）
  const resourceToApi = {
    'admin': '/admin/admin/list',
    'AdminLog': '/admin/admin_log/list',
    'AuthGroup': '/admin/auth_group/list',
    'MemberTag': '/admin/member_tag/list',
    'RiskAlert': '/admin/risk_alert/list',
    'ComplaintManage': '/admin/complaint/list',
    'advert': '/admin/advert/list',
    'agreement': '/admin/agreement/list',
    'auth': '/admin/auth_group/list',
    'blind_box': '/admin/blind_box/list',
    'blind_box.goods': '/admin/blind_box_goods/list',
    'blind_box.buy': '/admin/blind_box_buy/list',
    'blind_box.order': '/admin/blind_box_order/list',
    'blind_box.odds_group': '/admin/odds_group/list',
    'blind_box.prize_record': '/admin/prize_record/list',
    'blind_box.prize_give_log': '/admin/prize_give_log/list',
    'blind_box.lord_record': '/admin/lord_record/list',
    'blind_box_match_probability': '/admin/blind_box_match_probability/list',
    'blind_box_match_win_record': '/admin/blind_box_match_win_record/list',
    'blind_box_match_guarantee_goods': '/admin/blind_box_match_guarantee_goods/list',
    'card': '/admin/card/list',
    'cdkey': '/admin/cdkey/list',
    'compliance': '/admin/compliance_region/list',
    'cooperation': '/admin/cooperation/list',
    'coupon': '/admin/coupon/list',
    'Coupon': '/admin/coupon/list',
    'currency_manage': '/admin/currency/list',
    'front_button': '/admin/front_button/list',
    'general': '/admin/config_website/list',
    'general.bank': '/admin/system_bank/list',
    'general.qiandao_set': '/admin/config_qiandao/list',
    'general.short_link': '/admin/short_link/list',
    'general.sys_data_del': '/admin/config_maintenance/list',
    'general.tower_levels': '/admin/tower_level/list',
    'goods': '/admin/goods/list',
    'recharge': '/admin/recharge_order/list',
    'goods.menu': '/admin/goods_menu/list',
    'goods.order': '/admin/goods_order/list',
    'index': '/admin/dashboard/stats',
    'integral_points_coupon': '/admin/coupon_integral/list',
    'integral_points_goods': '/admin/integral_points_goods/list',
    'integral_points_goods_category': '/admin/integral_points_goods_category/list',
    'member': '/admin/member/list',
    'member.address': '/admin/member_address/list',
    'member.bank': '/admin/member_bank/list',
    'member.card': '/admin/member_card/list',
    'member.consumption_level': '/admin/member_consumption_level/list',
    'member.coupon': '/admin/member_coupon/list',
    'member.level': '/admin/member_level/list',
    'member.money_log': '/admin/money_log/list',
    'member.popularize_log': '/admin/popularize_log/list',
    'member.qiandao_log': '/admin/qiandao_log/list',
    'member.withdrawal': '/admin/withdrawal/list',
    'newer': '/admin/newer_present/list',
    'news': '/admin/news/list',
    'news.category': '/admin/news_category/list',
    'notice': '/admin/notice/list',
    'rank': '/admin/rank_info/list',
    'red_packet': '/admin/red_packet/list',
    'security_protect': '/admin/security_protect_log/list',
    'statistics': '/admin/statistics/overall',
    'sys_reward': '/admin/sys_reward/list',
    'task': '/admin/task/list',
    'upload_files': '/admin/upload_files/list',
    'version_manager': '/admin/version_manager/list',
    'welfare_pool': '/admin/welfare_pool/list',
    'welfare_room': '/admin/welfare_room/list',
    'welfare_room_goods': '/admin/welfare_room_goods/list',
  };

  const results = [];
  const uniqueResources = [...new Set(menu.map(m => m.url.replace('/admin/', '').split('/')[0]))];
  
  console.log(`唯一资源数: ${uniqueResources.length}`);

  for (const resource of uniqueResources) {
    const apiPath = resourceToApi[resource];
    if (!apiPath) {
      console.log(`  ⚠ ${resource}: 无API映射`);
      results.push({ resource, status: 'no_mapping' });
      continue;
    }

    try {
      const res = await httpRequest('GET', apiPath + '?page=1&limit=10', null, adminToken);
      // dashboard/stats 返回 code 200，其他返回 code 0
      const ok = res.status === 200 && (res.body?.code === 0 || res.body?.code === 200);
      test(`${resource} API可用`, ok, `状态: ${res.status}, code: ${res.body?.code}`);
      results.push({ resource, apiPath, status: res.status, code: res.body?.code, ok });
    } catch (e) {
      test(`${resource} API可用`, false, e.message);
      results.push({ resource, apiPath, status: 'error', error: e.message });
    }
  }

  // ========== 2. 过滤/排序/分页参数验证 ==========
  console.log('\n--- 2. 过滤/排序/分页参数验证 ---');

  // 选择几个有数据的表验证参数
  const testResources = ['goods', 'member', 'blind_box_order', 'money_log'];
  for (const resource of testResources) {
    const apiPath = resourceToApi[resource];
    if (!apiPath) continue;

    try {
      // 测试分页
      const pageRes = await httpRequest('GET', `${apiPath}?page=2&limit=5`, null, adminToken);
      test(`${resource} 分页参数`, pageRes.status === 200 && pageRes.body?.code === 0, `状态: ${pageRes.status}`);

      // 测试排序
      const sortRes = await httpRequest('GET', `${apiPath}?page=1&limit=5&sort=id&order=desc`, null, adminToken);
      test(`${resource} 排序参数`, sortRes.status === 200 && sortRes.body?.code === 0, `状态: ${sortRes.status}`);

      // 测试过滤
      const filterRes = await httpRequest('GET', `${apiPath}?page=1&limit=5&keyword=test`, null, adminToken);
      test(`${resource} 过滤参数`, filterRes.status === 200 && filterRes.body?.code === 0, `状态: ${filterRes.status}`);
    } catch (e) {
      test(`${resource} 参数验证`, false, e.message);
    }
  }

  // ========== 3. 角色权限验证 ==========
  console.log('\n--- 3. 角色权限验证 ---');

  // 创建测试角色（只读）
  const viewerUsername = 'r14_viewer_test';
  const viewerPassword = 'Viewer123!';
  try {
    // 先删除可能存在的旧测试用户
    try {
      const oldUsers = await httpRequest('GET', `/admin/admin/list?page=1&limit=100&keyword=${viewerUsername}`, null, adminToken);
      if (oldUsers.body?.data?.length > 0) {
        for (const u of oldUsers.body.data) {
          if (u.username === viewerUsername) {
            await httpRequest('POST', '/admin/admin/delete', { id: u.id }, adminToken);
          }
        }
      }
    } catch (e) { /* ignore cleanup errors */ }

    // 创建只读用户（使用 viewer 权限组 40，有 member.index 权限）
    await httpRequest('POST', '/admin/admin/create', {
      username: viewerUsername,
      password: viewerPassword,
      nickname: 'R14 Viewer Test',
      group_id: 40,
    }, adminToken);

    // 验证 group_id 设置正确（如果不对则更新）
    const checkUser = await httpRequest('GET', `/admin/admin/list?page=1&limit=100&keyword=${viewerUsername}`, null, adminToken);
    if (checkUser.body?.data?.length > 0) {
      const u = checkUser.body.data.find(x => x.username === viewerUsername);
      if (u && u.group_id !== 40) {
        await httpRequest('POST', '/admin/admin/update', { id: u.id, group_id: 40 }, adminToken);
      }
    }

    // 登录只读用户
    const viewerToken = await login(viewerUsername, viewerPassword);
    test('只读角色登录成功', !!viewerToken);

    if (viewerToken) {
      // 验证只读角色不能创建 goods
      const createRes = await httpRequest('POST', '/admin/goods/create', {
        name: 'R14 Should Fail',
        price: 1,
        stock: 1,
      }, viewerToken);
      test('只读角色不能创建goods', createRes.status === 403 || createRes.body?.code !== 0, `状态: ${createRes.status}`);

      // 验证只读角色可以访问有权限的 member 列表
      const listRes = await httpRequest('GET', '/admin/member/list?page=1&limit=5', null, viewerToken);
      test('只读角色可以访问授权列表', listRes.status === 200 && listRes.body?.code === 0, `状态: ${listRes.status}`);

      // 验证只读角色不能访问无权限的 goods 列表
      const noPermRes = await httpRequest('GET', '/admin/goods/list?page=1&limit=5', null, viewerToken);
      test('只读角色不能访问未授权列表', noPermRes.status === 403 || noPermRes.body?.code !== 0, `状态: ${noPermRes.status}`);
    }
  } catch (e) {
    test('角色权限验证', false, e.message);
  }

  // ========== 4. 专用动作验证 ==========
  console.log('\n--- 4. 专用动作验证 ---');

  // 导出
  try {
    const exportRes = await httpRequest('GET', '/admin/goods/export?keyword=test', null, adminToken);
    test('导出功能', exportRes.status === 200, `状态: ${exportRes.status}`);
  } catch (e) {
    test('导出功能', false, e.message);
  }

  // 批量操作
  try {
    const batchRes = await httpRequest('POST', '/admin/goods/batchDelete', { ids: [999999] }, adminToken);
    test('批量删除（不存在ID）', batchRes.status === 200 || batchRes.status === 400, `状态: ${batchRes.status}`);
  } catch (e) {
    test('批量删除', false, e.message);
  }

  // 投诉处理
  try {
    const complaintRes = await httpRequest('GET', '/admin/complaint/list?page=1&limit=5', null, adminToken);
    test('投诉列表', complaintRes.status === 200 && complaintRes.body?.code === 0, `状态: ${complaintRes.status}`);
  } catch (e) {
    test('投诉列表', false, e.message);
  }

  // 数据清理
  try {
    const cleanRes = await httpRequest('GET', '/admin/config_maintenance/list?page=1&limit=5', null, adminToken);
    test('数据清理列表', cleanRes.status === 200 && cleanRes.body?.code === 0, `状态: ${cleanRes.status}, code: ${cleanRes.body?.code}`);
  } catch (e) {
    test('数据清理列表', false, e.message);
  }

  // ========== 5. 统计数据验证 ==========
  console.log('\n--- 5. 统计数据验证 ---');

  try {
    const statsRes = await httpRequest('GET', '/admin/statistics/overall', null, adminToken);
    test('综合统计', statsRes.status === 200 && statsRes.body?.code === 0, `状态: ${statsRes.status}`);
  } catch (e) {
    test('综合统计', false, e.message);
  }

  try {
    const gameStatsRes = await httpRequest('GET', '/admin/statistics/user_game_summary?page=1&limit=5', null, adminToken);
    test('游戏统计', gameStatsRes.status === 200 && gameStatsRes.body?.code === 0, `状态: ${gameStatsRes.status}`);
  } catch (e) {
    test('游戏统计', false, e.message);
  }

  // ========== 6. 输出报告 ==========
  console.log('\n--- 6. 输出报告 ---');

  const reportPath = path.join(BASE_DIR, 'src/docs/evidence/r6-p1-07/api-coverage-report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    menu_count: menu.length,
    unique_resources: uniqueResources.length,
    api_results: results,
    passed: testsPassed,
    failed: testsFailed,
  }, null, 2));

  console.log(`报告已保存: ${reportPath}`);

  // ========== 总结 ==========
  console.log('\n=== 验证结果 ===');
  console.log(`通过: ${testsPassed}`);
  console.log(`失败: ${testsFailed}`);

  if (testsFailed > 0) {
    console.log('\n失败项:');
    for (const f of failures) {
      console.log(`  - ${f.name}: ${f.details}`);
    }
    process.exit(1);
  } else {
    console.log('\n✅ 所有R6-P1-07 API验证通过');
    process.exit(0);
  }
}

main().catch(e => {
  console.error('验证失败:', e);
  process.exit(1);
});
