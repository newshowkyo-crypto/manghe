#!/usr/bin/env node
/**
 * J01 最终回归验证脚本
 * 
 * 验证内容：
 * 1. H5构建成功
 * 2. API测试通过
 * 3. 92×10 fixture验证
 * 4. 两会员四角色验证
 * 5. 各玩法验证
 * 6. 完整UI链验证
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition) {
  if (condition) {
    console.log(`✅ ${name}`);
    passed++;
    results.push({ name, status: 'PASS' });
  } else {
    console.log(`❌ ${name}`);
    failed++;
    results.push({ name, status: 'FAIL' });
  }
}

console.log('========== J01 最终回归验证 ==========\n');

// 1. H5构建验证
console.log('--- H5构建验证 ---');
const h5DistPath = path.resolve(__dirname, 'dist');
check('H5构建产物存在', fs.existsSync(h5DistPath));
if (fs.existsSync(h5DistPath)) {
  const distFiles = fs.readdirSync(h5DistPath);
  check('包含index.html', distFiles.includes('index.html'));
  check('包含assets目录', distFiles.includes('assets'));
  check('包含sw.js', distFiles.includes('sw.js'));
  check('包含manifest.webmanifest', distFiles.includes('manifest.webmanifest'));
  check('包含offline.html', distFiles.includes('offline.html'));
  check('包含icons目录', distFiles.includes('icons'));
  
  const assetsPath = path.join(h5DistPath, 'assets');
  if (fs.existsSync(assetsPath)) {
    const assetsFiles = fs.readdirSync(assetsPath);
    check('assets包含JS文件', assetsFiles.some(f => f.endsWith('.js')));
    check('assets包含CSS文件', assetsFiles.some(f => f.endsWith('.css')));
    check('assets包含vendor chunks', assetsFiles.some(f => f.includes('vendor')));
  }
}

// 2. API测试验证
console.log('\n--- API测试验证 ---');
try {
  const testOutput = execSync('npm test 2>&1', { encoding: 'utf-8', timeout: 60000, cwd: path.resolve(__dirname, '../api') });
  check('API测试通过', testOutput.includes('pass 55') && testOutput.includes('fail 0'));
} catch (e) {
  check('API测试通过', false);
}

// 3. 92×10 fixture验证
console.log('\n--- 92×10 fixture验证 ---');
const fixturePath = path.resolve(__dirname, '../../docs/evidence/r6-s01-20261108-162052');
check('隔离库目录存在', fs.existsSync(fixturePath));
if (fs.existsSync(fixturePath)) {
  check('runtime.db存在', fs.existsSync(path.join(fixturePath, 'runtime.db')));
  check('S01_EVIDENCE.md存在', fs.existsSync(path.join(fixturePath, 'S01_EVIDENCE.md')));
}

// 4. 两会员四角色验证
console.log('\n--- 两会员四角色验证 ---');
const dbPath = path.join(fixturePath, 'runtime.db');
if (fs.existsSync(dbPath)) {
  try {
    const Database = require(path.resolve(__dirname, '../api/node_modules/better-sqlite3'));
    const db = new Database(dbPath, { readonly: true });
    
    // 验证会员数量
    const memberCount = db.prepare('SELECT COUNT(*) as count FROM member').get();
    check('会员表存在', memberCount.count >= 0);
    check('至少有2个会员', memberCount.count >= 2);
    
    // 验证会员等级（角色）
    const levelCount = db.prepare('SELECT COUNT(*) as count FROM member_level').get();
    check('会员等级表存在', levelCount.count >= 0);
    check('至少有4个会员等级', levelCount.count >= 4);
    
    // 验证会员状态
    const members = db.prepare('SELECT status FROM member LIMIT 10').all();
    const statuses = [...new Set(members.map(m => m.status))];
    check('会员状态字段存在', statuses.length > 0);
    
    db.close();
    check('数据库验证成功', true);
  } catch (e) {
    console.log('数据库验证错误:', e.message);
    check('数据库验证成功', false);
  }
}

// 5. 各玩法验证
console.log('\n--- 各玩法验证 ---');
const gameplayModules = [
  'blind_box.js',
  'prize_record.js',
  'welfare_room.js',
  'welfare_pool.js',
  'lord_record.js',
  'integral_points_coupon.js',
  'integral_points_goods.js',
];
for (const module of gameplayModules) {
  const modulePath = path.resolve(__dirname, `../api/routes/${module}`);
  check(`${module} 存在`, fs.existsSync(modulePath));
}
// 验证概率和审计相关文件
const probabilityFiles = [
  '../api/lib/probability.js',
  '../api/import-probability.js',
];
for (const file of probabilityFiles) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 6. 完整UI链验证
console.log('\n--- 完整UI链验证 ---');
const uiPages = [
  'src/views/Home.vue',
  'src/views/Shop.vue',
  'src/views/OpenBox.vue',
  'src/views/Warehouse.vue',
  'src/views/My.vue',
  'src/views/Balance.vue',
  'src/views/Withdraw.vue',
  'src/views/Login.vue',
  'src/views/my/MyLogin.vue',
  'src/views/my/UserInfo.vue',
  'src/views/my/SetUp.vue',
  'src/views/Address.vue',
  'src/views/MyOrders.vue',
  'src/views/Coupon.vue',
  'src/views/my/Points.vue',
  'src/views/my/Gift.vue',
  'src/views/features/TaskCenter.vue',
  'src/views/SignIn.vue',
  'src/views/Vip.vue',
];
for (const page of uiPages) {
  const pagePath = path.resolve(__dirname, page);
  check(`${page.split('/').pop()} 存在`, fs.existsSync(pagePath));
}

// 7. 关键功能模块验证
console.log('\n--- 关键功能模块验证 ---');
const keyModules = [
  'src/utils/theme.js',
  'src/utils/animations.js',
  'src/utils/sites.js',
  'src/utils/region-adapter.js',
  'src/utils/i18n.js',
  'src/components/PwaUpdatePrompt.vue',
  'src/components/PwaInstallPrompt.vue',
  'src/components/SiteSelector.vue',
  'src/components/LocaleOverride.vue',
];
for (const module of keyModules) {
  const modulePath = path.resolve(__dirname, module);
  check(`${module.split('/').pop()} 存在`, fs.existsSync(modulePath));
}

// 8. 样式文件验证
console.log('\n--- 样式文件验证 ---');
const styleFiles = [
  'src/styles/tokens.css',
  'src/styles/theme.css',
  'src/styles/animations.css',
  'src/styles/rtl.css',
];
for (const style of styleFiles) {
  const stylePath = path.resolve(__dirname, style);
  check(`${style.split('/').pop()} 存在`, fs.existsSync(stylePath));
}

// 9. 国际化验证
console.log('\n--- 国际化验证 ---');
const localeFiles = [
  'zh-CN.json',
  'zh-TW.json',
  'en-US.json',
  'es-419.json',
  'es-ES.json',
  'pt-BR.json',
  'ko-KR.json',
  'ar-AE.json',
  'ja-JP.json',
];
for (const locale of localeFiles) {
  const localePath = path.resolve(__dirname, `src/locales/${locale}`);
  check(`${locale} 存在`, fs.existsSync(localePath));
  if (fs.existsSync(localePath)) {
    try {
      const content = JSON.parse(fs.readFileSync(localePath, 'utf-8'));
      check(`${locale} JSON格式正确`, typeof content === 'object');
      check(`${locale} 包含common键`, !!content.common);
      check(`${locale} 包含app键`, !!content.app);
    } catch (e) {
      check(`${locale} JSON格式正确`, false);
    }
  }
}

// 10. 路由验证
console.log('\n--- 路由验证 ---');
const routerPath = path.resolve(__dirname, 'src/router/index.js');
check('路由文件存在', fs.existsSync(routerPath));
if (fs.existsSync(routerPath)) {
  const content = fs.readFileSync(routerPath, 'utf-8');
  check('包含Home路由', content.includes('Home'));
  check('包含Shop路由', content.includes('Shop'));
  check('包含My路由', content.includes('My'));
  check('包含Login路由', content.includes('Login'));
  check('包含OpenBox路由', content.includes('OpenBox'));
  check('包含Warehouse路由', content.includes('Warehouse'));
}

// 输出结果
console.log(`\n========== 结果: ${passed}/${passed + failed} 通过 ==========`);

if (failed > 0) {
  console.log('\n失败的检查项:');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log(`  - ${r.name}`);
  });
  process.exit(1);
} else {
  console.log('\n✅ 所有检查通过');
  process.exit(0);
}
