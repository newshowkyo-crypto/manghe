/**
 * S02-C02: 93菜单定位专用/通用组件、资源/动作/字段/权限与真实API
 * 
 * 验证内容：
 * 1. 93个菜单项的组件映射（专用/通用）
 * 2. 资源与API的对应关系
 * 3. 动作（CRUD/批量/导入导出）与权限
 * 4. 字段定义与表单验证
 */

const fs = require('fs');
const path = require('path');

const BASE_DIR = path.resolve(__dirname, '../../..');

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

function main() {
  console.log('=== S02-C02: 93菜单组件/资源/动作/字段/权限验证 ===\n');

  // ========== 1. 加载93菜单 ==========
  console.log('\n--- 1. 加载93菜单 ---');

  const menuPath = path.join(BASE_DIR, 'docs/admin-menu-original.json');
  const menu = JSON.parse(fs.readFileSync(menuPath, 'utf8'));

  test('菜单数量=93', menu.length === 93, `实际: ${menu.length}`);

  // ========== 2. 组件映射分析 ==========
  console.log('\n--- 2. 组件映射分析 ---');

  const viewsDir = path.join(BASE_DIR, 'src/admin/src/views');
  const viewDirs = fs.existsSync(viewsDir) ? fs.readdirSync(viewsDir).filter(d => {
    return fs.statSync(path.join(viewsDir, d)).isDirectory();
  }) : [];

  console.log(`  视图目录: ${viewDirs.join(', ')}`);

  // 分析每个菜单项的组件类型
  const componentTypes = {
    'crud-engine': [],  // 通用CRUD引擎
    'dedicated': [],    // 专用组件
    'config': [],       // 配置页面
    'dashboard': [],    // 仪表盘
    'other': [],        // 其他
  };

  for (const item of menu) {
    const url = item.url.toLowerCase();
    if (url.includes('dashboard') || url.includes('statistics') || url.includes('index/home')) {
      componentTypes['dashboard'].push(item);
    } else if (url.includes('config') || url.includes('set') || url.includes('settings') || url.includes('website')) {
      componentTypes['config'].push(item);
    } else if (url.includes('list') || url.includes('index') || url.includes('manage')) {
      componentTypes['crud-engine'].push(item);
    } else if (url.includes('detail') || url.includes('view') || url.includes('edit')) {
      componentTypes['dedicated'].push(item);
    } else {
      componentTypes['other'].push(item);
    }
  }

  console.log('  组件类型分布:');
  for (const [type, items] of Object.entries(componentTypes)) {
    console.log(`    ${type}: ${items.length}`);
  }

  test('有CRUD引擎页面', componentTypes['crud-engine'].length > 0);
  test('有配置页面', componentTypes['config'].length > 0);
  test('有仪表盘页面', componentTypes['dashboard'].length > 0);

  // ========== 3. 资源与API对应 ==========
  console.log('\n--- 3. 资源与API对应 ---');

  const routesDir = path.join(BASE_DIR, 'src/api/routes');
  const routeFiles = fs.existsSync(routesDir) ? fs.readdirSync(routesDir).filter(f => f.endsWith('.js')) : [];
  
  console.log(`  API路由文件: ${routeFiles.length}`);
  console.log(`  路由列表: ${routeFiles.map(f => f.replace('.js', '')).join(', ')}`);

  // 检查通用CRUD路由
  const crudRoutePath = path.join(routesDir, 'admin-crud.js');
  test('admin-crud.js存在', fs.existsSync(crudRoutePath));

  const crudContent = fs.readFileSync(crudRoutePath, 'utf8');
  
  // 检查CRUD动作
  const crudActions = ['list', 'detail', 'create', 'update', 'delete', 'batchDelete', 'export'];
  for (const action of crudActions) {
    test(`CRUD有${action}动作`, crudContent.includes(`/${action}`), `admin-crud.js中未找到/${action}`);
  }

  // ========== 4. 权限映射验证 ==========
  console.log('\n--- 4. 权限映射验证 ---');

  // 检查权限中间件
  const authMiddlewarePath = path.join(BASE_DIR, 'src/api/middleware/admin-auth.js');
  test('admin-auth.js存在', fs.existsSync(authMiddlewarePath));

  const authContent = fs.readFileSync(authMiddlewarePath, 'utf8');
  
  // 检查权限解析
  test('有parseRules函数', authContent.includes('function parseRules'));
  test('有requirePermission函数', authContent.includes('function requirePermission'));
  test('有资源→动作映射', authContent.includes('resources') && authContent.includes('actions'));

  // 检查权限组
  const dbPath = path.join(BASE_DIR, 'docs/evidence/r14-20261109T091608Z-8829f0/runtime.db');
  if (fs.existsSync(dbPath)) {
    const Database = require(path.join(BASE_DIR, 'src/api/node_modules/better-sqlite3'));
    const db = new Database(dbPath, { readonly: true });
    
    const groupCount = db.prepare('SELECT COUNT(*) c FROM auth_group').get().c;
    console.log(`  权限组数量: ${groupCount}`);
    test('有权限组', groupCount > 0);

    // 检查超级管理员组
    const superadmin = db.prepare("SELECT * FROM auth_group WHERE rules LIKE '%*%'").get();
    test('有超级管理员组', !!superadmin);

    db.close();
  }

  // ========== 5. 字段定义验证 ==========
  console.log('\n--- 5. 字段定义验证 ---');

  // 检查CRUD的ALLOWED_FIELDS
  const allowedFieldsMatch = crudContent.match(/ALLOWED_FIELDS\s*=\s*\{([\s\S]*?)\n\};/);
  if (allowedFieldsMatch) {
    const fieldsContent = allowedFieldsMatch[1];
    const tableCount = (fieldsContent.match(/^\s*\w+:/gm) || []).length;
    console.log(`  定义字段的表数: ${tableCount}`);
    test('有字段白名单定义', tableCount > 0, `表数: ${tableCount}`);
  }

  // ========== 6. 专用组件验证 ==========
  console.log('\n--- 6. 专用组件验证 ---');

  // 检查关键专用组件
  const dedicatedComponents = [
    { name: 'CrudEngine.vue', path: 'src/admin/src/components/CrudEngine.vue' },
    { name: 'Dashboard.vue', path: 'src/admin/src/views/Dashboard.vue' },
    { name: 'MemberList.vue', path: 'src/admin/src/views/member/MemberList.vue' },
    { name: 'Withdrawal.vue', path: 'src/admin/src/views/member/Withdrawal.vue' },
    { name: 'BoxList.vue', path: 'src/admin/src/views/box/BoxList.vue' },
    { name: 'BoxGoods.vue', path: 'src/admin/src/views/box/BoxGoods.vue' },
    { name: 'RiskDashboard.vue', path: 'src/admin/src/views/risk/RiskDashboard.vue' },
    { name: 'OverallStatistics.vue', path: 'src/admin/src/views/statistics/OverallStatistics.vue' },
    { name: 'UserGameSummary.vue', path: 'src/admin/src/views/statistics/UserGameSummary.vue' },
    { name: 'AuthManage.vue', path: 'src/admin/src/views/system/AuthManage.vue' },
    { name: 'ComplaintManage.vue', path: 'src/admin/src/views/order/ComplaintManage.vue' },
    { name: 'WebsiteConfig.vue', path: 'src/admin/src/views/config/WebsiteConfig.vue' },
    { name: 'DataClean.vue', path: 'src/admin/src/views/config/DataClean.vue' },
    { name: 'OverseasOverview.vue', path: 'src/admin/src/views/config/OverseasOverview.vue' },
    { name: 'ProbabilityVersion.vue', path: 'src/admin/src/views/config/ProbabilityVersion.vue' },
    { name: 'SecurityProtect.vue', path: 'src/admin/src/views/config/SecurityProtect.vue' },
    { name: 'TagDashboard.vue', path: 'src/admin/src/views/member/TagDashboard.vue' },
  ];

  for (const comp of dedicatedComponents) {
    const compPath = path.join(BASE_DIR, comp.path);
    test(`专用组件${comp.name}`, fs.existsSync(compPath));
  }

  // ========== 7. 输出报告 ==========
  console.log('\n--- 7. 输出报告 ---');

  const reportPath = path.join(BASE_DIR, 'src/docs/evidence/s02-admin-components/component-mapping.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    menu_count: menu.length,
    component_types: Object.fromEntries(Object.entries(componentTypes).map(([k, v]) => [k, v.length])),
    route_files: routeFiles,
    crud_actions: crudActions,
    dedicated_components: dedicatedComponents,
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
    console.log('\n✅ 所有S02-C02验证通过');
    process.exit(0);
  }
}

main();
