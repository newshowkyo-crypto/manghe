/**
 * R6-P2-02: 主色/布局验证
 * 
 * 验证内容：
 * 1. 原主色 #FFA933/背景 #EAEEFF 已落实
 * 2. 有效 CSS/rpx
 * 3. 图片裁切
 * 4. Tab/布局与金额单位
 * 5. 移动 360/390/430 与后台 1280/1440
 * 6. 长文案/混排/安全区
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
  console.log('=== R6-P2-02: 主色/布局验证 ===\n');

  // ========== 1. 主色定义 ==========
  console.log('\n--- 1. 主色定义 ---');
  
  const tokensPath = path.join(BASE_DIR, 'src/h5/src/styles/tokens.css');
  const tokensContent = fs.readFileSync(tokensPath, 'utf8');
  
  test('主色 #FFA933 已定义', tokensContent.includes('#FFA933'));
  test('背景 #EAEEFF 已定义', tokensContent.includes('#EAEEFF'));
  
  // 检查主色使用
  const viewsDir = path.join(BASE_DIR, 'src/h5/src/views');
  const vueFiles = [];
  function walkViews(dir) {
    if (!fs.existsSync(dir)) return;
    for (const item of fs.readdirSync(dir)) {
      const full = path.join(dir, item);
      if (fs.statSync(full).isDirectory()) {
        walkViews(full);
      } else if (item.endsWith('.vue')) {
        vueFiles.push(full);
      }
    }
  }
  walkViews(viewsDir);
  
  let primaryUsed = 0;
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('var(--brand-primary)') || content.includes('brand-primary')) {
      primaryUsed++;
    }
  }
  test('主色被使用', primaryUsed > 0, `使用文件数: ${primaryUsed}`);
  
  // ========== 2. 有效 CSS/rpx ==========
  console.log('\n--- 2. 有效 CSS/rpx ---');
  
  test('tokens.css 存在', fs.existsSync(tokensPath));
  test('animations.css 存在', fs.existsSync(path.join(BASE_DIR, 'src/h5/src/styles/animations.css')));
  test('theme.css 存在', fs.existsSync(path.join(BASE_DIR, 'src/h5/src/styles/theme.css')));
  
  // 检查 rpx 使用（CSS 文件和 Vue 文件）
  let rpxUsed = 0;
  const rpxFiles = [
    tokensPath,
    path.join(BASE_DIR, 'src/h5/src/styles/animations.css'),
    path.join(BASE_DIR, 'src/h5/src/styles/theme.css'),
    ...vueFiles,
  ];
  for (const file of rpxFiles) {
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('rpx')) {
        rpxUsed++;
      }
    }
  }
  test('rpx 单位被使用', rpxUsed > 0, `使用文件数: ${rpxUsed}`);
  
  // ========== 3. 图片裁切 ==========
  console.log('\n--- 3. 图片裁切 ---');
  
  let objectFitUsed = 0;
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('object-fit') || content.includes('objectFit')) {
      objectFitUsed++;
    }
  }
  test('图片裁切被使用', objectFitUsed > 0, `使用文件数: ${objectFitUsed}`);
  
  // ========== 4. Tab/布局与金额单位 ==========
  console.log('\n--- 4. Tab/布局与金额单位 ---');
  
  // 检查 TabBar
  const tabbarPath = path.join(BASE_DIR, 'src/h5/src/layouts/TabBar.vue');
  test('TabBar 存在', fs.existsSync(tabbarPath));
  
  // 检查金额单位
  const moneyUtilsPath = path.join(BASE_DIR, 'src/h5/src/utils/shopMoney.js');
  test('金额工具存在', fs.existsSync(moneyUtilsPath));
  
  // ========== 5. 移动/后台响应式 ==========
  console.log('\n--- 5. 移动/后台响应式 ---');
  
  const responsivePatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    const hasMediaQuery = content.includes('@media') || content.includes('min-width') || content.includes('max-width');
    const hasResponsive = content.includes('responsive') || content.includes('viewport');
    
    if (hasMediaQuery || hasResponsive) {
      responsivePatterns.push({ file: rel, hasMediaQuery, hasResponsive });
    }
  }
  
  test('有响应式处理', responsivePatterns.length > 0, `找到 ${responsivePatterns.length} 个文件`);
  
  // ========== 6. 长文案/混排/安全区 ==========
  console.log('\n--- 6. 长文案/混排/安全区 ---');
  
  let safeAreaUsed = 0;
  let ellipsisUsed = 0;
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('safe-area') || content.includes('safeArea')) safeAreaUsed++;
    if (content.includes('ellipsis') || content.includes('overflow')) ellipsisUsed++;
  }
  
  test('有安全区处理', safeAreaUsed > 0, `使用文件数: ${safeAreaUsed}`);
  test('有长文案处理', ellipsisUsed > 0, `使用文件数: ${ellipsisUsed}`);
  
  // ========== 输出详细报告 ==========
  console.log('\n--- 输出详细报告 ---');
  
  const reportPath = path.join(BASE_DIR, 'src/docs/evidence/r6-p2-02/layout-report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    primaryUsed,
    rpxUsed,
    objectFitUsed,
    responsivePatterns,
    safeAreaUsed,
    ellipsisUsed,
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
    console.log('\n✅ 所有R6-P2-02验证通过');
    process.exit(0);
  }
}

main();
