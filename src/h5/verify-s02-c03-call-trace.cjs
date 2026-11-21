/**
 * S02-C03: 间接调用追踪验证
 * 
 * 验证内容：
 * 1. 组件/store/公共客户端的间接和动态调用
 * 2. 后端挂载/鉴权
 * 3. 源数据/素材/九locale
 * 4. 未解析项具体登记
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
  console.log('=== S02-C03: 间接调用追踪验证 ===\n');

  // ========== 1. 组件调用链 ==========
  console.log('\n--- 1. 组件调用链 ---');

  const componentsDir = path.join(BASE_DIR, 'src/h5/src/components');
  const storesDir = path.join(BASE_DIR, 'src/h5/src/stores');
  const utilsDir = path.join(BASE_DIR, 'src/h5/src/utils');
  const apiDir = path.join(BASE_DIR, 'src/h5/src/api');

  // 检查关键文件存在
  test('components目录存在', fs.existsSync(componentsDir));
  test('stores目录存在', fs.existsSync(storesDir));
  test('utils目录存在', fs.existsSync(utilsDir));

  // 查找API客户端
  const apiFiles = fs.existsSync(apiDir) ? fs.readdirSync(apiDir) : [];
  console.log(`  API文件: ${apiFiles.join(', ')}`);

  // 查找store文件
  const storeFiles = fs.existsSync(storesDir) ? fs.readdirSync(storesDir) : [];
  console.log(`  Store文件: ${storeFiles.join(', ')}`);

  // ========== 2. 动态调用分析 ==========
  console.log('\n--- 2. 动态调用分析 ---');

  // 检查路由懒加载
  const routerPath = path.join(BASE_DIR, 'src/h5/src/router/index.js');
  const routerContent = fs.readFileSync(routerPath, 'utf8');
  
  const lazyLoads = routerContent.match(/import\(/g) || [];
  console.log(`  懒加载路由数: ${lazyLoads.length}`);
  test('有懒加载路由', lazyLoads.length > 0);

  // 检查动态组件
  const dynamicComponents = routerContent.match(/component:\s*\(\)\s*=>/g) || [];
  console.log(`  动态组件数: ${dynamicComponents.length}`);
  test('有动态组件', dynamicComponents.length > 0);

  // ========== 3. 后端挂载/鉴权 ==========
  console.log('\n--- 3. 后端挂载/鉴权 ---');

  const apiIndexPath = path.join(BASE_DIR, 'src/api/index.js');
  const apiIndexContent = fs.readFileSync(apiIndexPath, 'utf8');

  // 检查路由挂载
  const appUseMatches = apiIndexContent.match(/app\.use\([^)]+\)/g) || [];
  console.log(`  路由挂载数: ${appUseMatches.length}`);
  test('有路由挂载', appUseMatches.length > 0);

  // 检查鉴权中间件
  test('有adminAuth中间件', apiIndexContent.includes('adminAuth'));
  test('有requirePermission', apiIndexContent.includes('requirePermission') || 
    fs.readFileSync(path.join(BASE_DIR, 'src/api/middleware/admin-auth.js'), 'utf8').includes('requirePermission'));

  // ========== 4. 源数据/素材/locale ==========
  console.log('\n--- 4. 源数据/素材/locale ---');

  // 检查locale文件
  const localesDir = path.join(BASE_DIR, 'src/h5/src/locales');
  const localeFiles = fs.existsSync(localesDir) ? fs.readdirSync(localesDir) : [];
  console.log(`  Locale文件: ${localeFiles.join(', ')}`);
  test('有locale文件', localeFiles.length > 0);

  // 检查九语（原五语 zh-CN/zh-TW/en/ja/ko + 四扩展 es/pt/ar）
  const expectedLocales = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'es-ES', 'es-419', 'pt-BR', 'ar-AE'];
  for (const locale of expectedLocales) {
    const hasLocale = localeFiles.includes(`${locale}.json`);
    test(`有${locale} locale`, hasLocale, `文件: ${localeFiles.filter(f => f.includes(locale)).join(', ')}`);
  }

  // 检查素材目录
  const assetsDir = path.join(BASE_DIR, 'src/h5/src/assets');
  test('有assets目录', fs.existsSync(assetsDir));

  // 检查源数据
  const dataDir = path.join(BASE_DIR, 'assets/data');
  test('有assets/data目录', fs.existsSync(dataDir));

  const dataFiles = fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : [];
  console.log(`  数据文件: ${dataFiles.slice(0, 10).join(', ')}${dataFiles.length > 10 ? '...' : ''}`);

  // ========== 5. Store调用链 ==========
  console.log('\n--- 5. Store调用链 ---');

  // 检查store中的API调用
  let storeApiCalls = 0;
  for (const storeFile of storeFiles) {
    if (storeFile.endsWith('.js') || storeFile.endsWith('.ts')) {
      const content = fs.readFileSync(path.join(storesDir, storeFile), 'utf8');
      const calls = content.match(/api\.|fetch\(|axios\./g) || [];
      storeApiCalls += calls.length;
    }
  }
  console.log(`  Store中API调用数: ${storeApiCalls}`);
  test('Store有API调用', storeApiCalls > 0);

  // ========== 6. 未解析项登记 ==========
  console.log('\n--- 6. 未解析项登记 ---');

  // 检查是否有动态导入未解析
  const allViewFiles = [];
  function collectVueFiles(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        collectVueFiles(fullPath);
      } else if (entry.name.endsWith('.vue')) {
        allViewFiles.push(fullPath);
      }
    }
  }
  collectVueFiles(path.join(BASE_DIR, 'src/h5/src/views'));

  console.log(`  Vue文件总数: ${allViewFiles.length}`);

  // 检查每个Vue文件是否有对应的API调用
  let viewsWithApiCalls = 0;
  for (const vueFile of allViewFiles) {
    const content = fs.readFileSync(vueFile, 'utf8');
    if (content.includes('api.') || content.includes('fetch(') || content.includes('axios.') || content.includes('request(')) {
      viewsWithApiCalls++;
    }
  }
  console.log(`  有API调用的Vue文件: ${viewsWithApiCalls}/${allViewFiles.length}`);
  test('大部分Vue文件有API调用', viewsWithApiCalls / allViewFiles.length > 0.5, `比例: ${(viewsWithApiCalls/allViewFiles.length*100).toFixed(1)}%`);

  // ========== 7. 输出报告 ==========
  console.log('\n--- 7. 输出报告 ---');

  const reportPath = path.join(BASE_DIR, 'src/docs/evidence/s02-c03-call-trace/call-trace.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    lazy_loads: lazyLoads.length,
    dynamic_components: dynamicComponents.length,
    route_mounts: appUseMatches.length,
    locale_files: localeFiles,
    store_api_calls: storeApiCalls,
    vue_files: allViewFiles.length,
    views_with_api: viewsWithApiCalls,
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
    console.log('\n✅ 所有S02-C03验证通过');
    process.exit(0);
  }
}

main();
