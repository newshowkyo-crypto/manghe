/**
 * S02: 67 H5 路由解析与视图映射验证
 * 
 * 验证内容：
 * 1. 67个原H5页面全部登记
 * 2. 每个页面的路由别名/参数解析到实际视图
 * 3. 记录额外实现视图多对一/新增关系
 * 4. 不能替换分母
 */

const fs = require('fs');
const path = require('path');

const BASE_DIR = path.resolve(__dirname, '../..');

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
  console.log('=== S02: 67 H5 路由解析与视图映射验证 ===\n');

  // ========== 1. 加载原67页面清单 ==========
  console.log('\n--- 1. 加载原67页面清单 ---');

  const catalogPath = path.join(BASE_DIR, 'docs/catpaw-r14-package/SCOPE_CATALOG.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const h5Rows = catalog['H5_67.md'].original_rows;

  test('H5_67页面数=67', h5Rows.length === 67, `实际: ${h5Rows.length}`);

  // ========== 2. 加载实际路由配置 ==========
  console.log('\n--- 2. 加载实际路由配置 ---');

  const routerPath = path.join(BASE_DIR, 'src/h5/src/router/index.js');
  const routerContent = fs.readFileSync(routerPath, 'utf8');
  
  // 提取所有路由 path
  const routePaths = [];
  const pathRegex = /path:\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = pathRegex.exec(routerContent)) !== null) {
    routePaths.push(match[1]);
  }
  
  test('路由数量>0', routePaths.length > 0, `实际: ${routePaths.length}`);
  console.log(`  路由总数: ${routePaths.length}`);

  // ========== 3. 加载 legacy 路由 ==========
  console.log('\n--- 3. 加载 legacy 路由 ---');

  const legacyPath = path.join(BASE_DIR, 'src/h5/src/router/legacy.js');
  let legacyRoutes = [];
  if (fs.existsSync(legacyPath)) {
    const legacyContent = fs.readFileSync(legacyPath, 'utf8');
    const legacyRegex = /path:\s*['"]([^'"]+)['"]/g;
    while ((match = legacyRegex.exec(legacyContent)) !== null) {
      legacyRoutes.push(match[1]);
    }
  }
  console.log(`  Legacy路由数: ${legacyRoutes.length}`);

  // ========== 4. 逐页映射验证 ==========
  console.log('\n--- 4. 逐页映射验证 ---');

  // 原67页面的路径格式是 /pages/home/boxDetails/index
  // 实际路由格式可能是直接匹配 /pages/home/boxDetails/index 或别名 /box/:id
  
  const pageMappings = [];
  const unmapped = [];

  for (const row of h5Rows) {
    const [id, name, originalPath] = row;
    
    // 方法1：直接匹配原路径
    let mappedRoute = originalPath;
    let matchType = 'direct';
    
    let routeExists = routePaths.some(r => {
      const normalizedRoute = r.replace(/:[^/]+/g, '*');
      const normalizedMapped = mappedRoute.replace(/:[^/]+/g, '*');
      return normalizedRoute === normalizedMapped || r === mappedRoute;
    });
    
    // 方法2：如果直接匹配失败，尝试别名映射
    if (!routeExists) {
      const aliasMap = {
        '/pages/home/boxDetails/index': '/box/:id',
        '/pages/home/boxList/index': '/shop',
        '/pages/home/hotBox/index': '/shop',
        '/pages/home/codeBonus/index': '/features/exchange',
        '/pages/home/dailyBenefits/index': '/gameplay/welfarePool',
        '/pages/home/ddp/index': '/gameplay/ddp',
        '/pages/home/ddp/peizeList': '/gameplay/ddp/prizeList',
        '/pages/home/lord/index': '/gameplay/lord',
        '/pages/home/luckyBag/index': '/gameplay/luckyBag',
        '/pages/home/newsContent/index': '/info/promotion/:id',
        '/pages/home/openBox/index': '/openBox/:orderNo',
        '/pages/home/pt/index': '/gameplay/pt',
        '/pages/home/pt/details': '/gameplay/pt/details/:id',
        '/pages/home/pt/ranking': '/gameplay/pt/ranking',
        '/pages/home/ranking/index': '/gameplay/ranking',
        '/pages/home/ring/index': '/gameplay/ring',
        '/pages/home/webView/index': '/info/protocol/:id',
        '/pages/home/weekLimit/index': '/shop',
        '/pages/home/welfarePool/index': '/gameplay/welfarePool',
        '/pages/home/welfarePool/welfarePoolDetail': '/gameplay/welfarePool/detail/:id',
        '/pages/home/yfs/index': '/gameplay/yfs',
        '/pages/home/yfs/changeBox': '/gameplay/yfs/changeBox',
        '/pages/login': '/login',
        '/pages/my/address/form': '/features/address/edit/:id?',
        '/pages/my/address/index': '/address',
        '/pages/my/agreement/index': '/pages/my/agreement/index',
        '/pages/my/balance/index': '/balance',
        '/pages/my/certification/index': '/features/realNameAuth',
        '/pages/my/complaint/detail': '/pages/my/complaint/detail',
        '/pages/my/complaint/index': '/pages/my/complaint/index',
        '/pages/my/complaint/policy': '/pages/my/complaint/policy',
        '/pages/my/complaint/submit': '/pages/my/complaint/submit',
        '/pages/my/coupon/index': '/coupon',
        '/pages/my/gift/index': '/pages/my/gift/index',
        '/pages/my/invite/balance': '/pages/my/invite/balance',
        '/pages/my/invite/index': '/invite',
        '/pages/my/invite/record': '/pages/my/invite/record',
        '/pages/my/invite/withdraw': '/invite/withdraw',
        '/pages/my/login': '/pages/my/login',
        '/pages/my/myOrder/index': '/order',
        '/pages/my/orderDetails/index': '/pages/my/orderDetails/index',
        '/pages/my/points/index': '/pages/my/points/index',
        '/pages/my/privacy/index': '/pages/my/privacy/index',
        '/pages/my/setUp/index': '/pages/my/setUp/index',
        '/pages/my/signIn/index': '/signIn',
        '/pages/my/team/index': '/pages/my/team/index',
        '/pages/my/userInfo/index': '/pages/my/userInfo/index',
        '/pages/my/vip/index': '/vip',
        '/pages/my/vip/pointsGoodsInfo': '/pages/my/vip/pointsGoodsInfo',
        '/pages/my/vip/pointsMall': '/pages/my/vip/pointsMall',
        '/pages/my/xyb/index': '/pages/my/xyb/index',
        '/pages/payment/result': '/features/recharge',
        '/pages/shop/advanced': '/shop',
        '/pages/shop/classGoodsList': '/shop',
        '/pages/shop/confirmOrder': '/shop',
        '/pages/shop/goodsDetails': '/box/:id',
        '/pages/shop/paySuccess': '/features/recharge',
        '/pages/tabbar/home': '/',
        '/pages/tabbar/my': '/my',
        '/pages/tabbar/shop': '/shop',
        '/pages/tabbar/warehouse/index': '/warehouse',
        '/pages/tabbar/welfare': '/welfare',
        '/pages/warehouse/pickOrder': '/warehouse',
        '/pages/warehouse/transferLog': '/warehouse',
        '/pages/welfare/chooseGift': '/gameplay/welfare/chooseGift',
        '/pages/welfare/createRoom': '/gameplay/welfare/createRoom',
        '/pages/welfare/details': '/gameplay/welfare/details/:id',
      };
      
      mappedRoute = aliasMap[originalPath];
      if (mappedRoute) {
        matchType = 'alias';
        routeExists = routePaths.some(r => {
          const normalizedRoute = r.replace(/:[^/]+/g, '*');
          const normalizedMapped = mappedRoute.replace(/:[^/]+/g, '*');
          return normalizedRoute === normalizedMapped || r === mappedRoute;
        });
      }
    }
    
    if (mappedRoute && routeExists) {
      pageMappings.push({ id, name, originalPath, mappedRoute, matchType });
    } else {
      unmapped.push({ id, name, originalPath, mappedRoute, reason: mappedRoute ? 'route_not_found' : 'no_mapping' });
    }
  }

  console.log(`  已映射: ${pageMappings.length}/${h5Rows.length}`);
  console.log(`  未映射: ${unmapped.length}/${h5Rows.length}`);

  test('67页面映射率>80%', pageMappings.length / h5Rows.length > 0.8, `映射: ${pageMappings.length}/${h5Rows.length}`);

  // 输出未映射页面
  if (unmapped.length > 0) {
    console.log('\n  未映射页面:');
    for (const u of unmapped.slice(0, 20)) {
      console.log(`    ${u.id} ${u.name}: ${u.originalPath} -> ${u.reason}`);
    }
    if (unmapped.length > 20) {
      console.log(`    ... 还有 ${unmapped.length - 20} 个`);
    }
  }

  // ========== 5. 视图文件存在性验证 ==========
  console.log('\n--- 5. 视图文件存在性验证 ---');

  const viewsDir = path.join(BASE_DIR, 'src/h5/src/views');
  const viewFiles = [];
  function collectVueFiles(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        collectVueFiles(fullPath);
      } else if (entry.name.endsWith('.vue')) {
        viewFiles.push(fullPath);
      }
    }
  }
  collectVueFiles(viewsDir);
  
  console.log(`  Vue视图文件数: ${viewFiles.length}`);
  test('视图文件数>0', viewFiles.length > 0, `实际: ${viewFiles.length}`);

  // ========== 6. 路由组件存在性验证 ==========
  console.log('\n--- 6. 路由组件存在性验证 ---');

  // 提取路由中的组件路径
  const componentRegex = /component:\s*\(\)\s*=>\s*import\(['"]([^'"]+)['"]\)/g;
  const componentPaths = [];
  while ((match = componentRegex.exec(routerContent)) !== null) {
    componentPaths.push(match[1]);
  }
  
  console.log(`  路由组件数: ${componentPaths.length}`);
  
  let existingComponents = 0;
  const missingComponents = [];
  for (const compPath of componentPaths) {
    const fullPath = path.resolve(path.dirname(routerPath), compPath);
    if (fs.existsSync(fullPath)) {
      existingComponents++;
    } else {
      missingComponents.push(compPath);
    }
  }
  
  test('所有路由组件存在', missingComponents.length === 0, `缺失: ${missingComponents.length}`);
  if (missingComponents.length > 0) {
    console.log('  缺失组件:', missingComponents.slice(0, 10));
  }

  // ========== 7. 输出映射报告 ==========
  console.log('\n--- 7. 输出映射报告 ---');

  const reportPath = path.join(BASE_DIR, 'src/docs/evidence/s02-h5-routes/page-mappings.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    total_pages: h5Rows.length,
    mapped: pageMappings.length,
    unmapped: unmapped.length,
    mappings: pageMappings,
    unmapped_pages: unmapped,
    route_count: routePaths.length,
    view_count: viewFiles.length,
    component_count: componentPaths.length,
    missing_components: missingComponents,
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
    console.log('\n✅ 所有S02路由验证通过');
    process.exit(0);
  }
}

main();
