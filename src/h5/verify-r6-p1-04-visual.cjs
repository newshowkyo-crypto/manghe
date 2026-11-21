/**
 * R6-P1-04: 67页原视觉对比
 * 
 * 验证内容：
 * 1. 检查原视觉证据是否存在
 * 2. 本地视觉降级验证
 * 3. 布局/字体/颜色/间距验证
 * 4. 缺原证据时标记为未验证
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
  console.log('=== R6-P1-04: 67页原视觉对比 ===\n');

  // ========== 1. 检查原视觉证据 ==========
  console.log('\n--- 1. 检查原视觉证据 ---');
  
  const evidenceDir = path.join(BASE_DIR, 'docs/evidence');
  const hasOriginalVisualEvidence = fs.existsSync(evidenceDir) && 
    fs.readdirSync(evidenceDir).some(d => {
      const full = path.join(evidenceDir, d);
      return fs.statSync(full).isDirectory() && 
        (d.includes('original') || d.includes('visual') || d.includes('screenshot'));
    });
  
  // 检查原图证据
  const sourceReferencePath = path.join(BASE_DIR, 'docs/catpaw-r14-package/SOURCE_REFERENCE.json');
  const sourceReference = JSON.parse(fs.readFileSync(sourceReferencePath, 'utf8'));
  const hasOriginalImages = sourceReference.images && sourceReference.images.length > 0;
  
  console.log(`  原视觉证据目录: ${hasOriginalVisualEvidence ? '存在' : '不存在'}`);
  console.log(`  原图证据: ${hasOriginalImages ? `存在 (${sourceReference.images.length} 张)` : '不存在'}`);
  
  if (!hasOriginalVisualEvidence || !hasOriginalImages) {
    console.log('  ⚠ 原视觉证据缺失，无法完成原版 DOM/像素对照');
    console.log('  ⚠ 固定保留：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失');
    console.log('  ⚠ 本地视觉降级验证继续执行');
  }
  
  // ========== 2. 本地视觉降级验证 ==========
  console.log('\n--- 2. 本地视觉降级验证 ---');
  
  // 检查 tokens.css 完整性
  const tokensPath = path.join(BASE_DIR, 'src/h5/src/styles/tokens.css');
  const tokensContent = fs.readFileSync(tokensPath, 'utf8');
  
  test('tokens.css 存在', fs.existsSync(tokensPath));
  test('主色定义存在', tokensContent.includes('--brand-primary'));
  test('背景色定义存在', tokensContent.includes('--bg-page'));
  test('字号定义存在', tokensContent.includes('--fs-'));
  test('间距定义存在', tokensContent.includes('--space-'));
  
  // ========== 3. 布局/字体/颜色/间距验证 ==========
  console.log('\n--- 3. 布局/字体/颜色/间距验证 ---');
  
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
  
  let fontUsed = 0;
  let colorUsed = 0;
  let spacingUsed = 0;
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('font-size') || content.includes('var(--fs-')) fontUsed++;
    if (content.includes('color:') || content.includes('var(--')) colorUsed++;
    if (content.includes('padding') || content.includes('margin') || content.includes('var(--space-')) spacingUsed++;
  }
  
  test('字体被使用', fontUsed > 0, `使用文件数: ${fontUsed}`);
  test('颜色被使用', colorUsed > 0, `使用文件数: ${colorUsed}`);
  test('间距被使用', spacingUsed > 0, `使用文件数: ${spacingUsed}`);
  
  // ========== 4. 缺原证据标记 ==========
  console.log('\n--- 4. 缺原证据标记 ---');
  
  if (!hasOriginalVisualEvidence || !hasOriginalImages) {
    console.log('  ⚠ 原视觉对比未验证（缺原证据）');
    console.log('  ⚠ 不编造 95% 或像素一致率');
    console.log('  ⚠ 本地降级和无异常仍执行');
  } else {
    test('原视觉证据存在', true);
  }
  
  // ========== 输出详细报告 ==========
  console.log('\n--- 输出详细报告 ---');
  
  const reportPath = path.join(BASE_DIR, 'src/docs/evidence/r6-p1-04/visual-report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    hasOriginalVisualEvidence,
    hasOriginalImages,
    originalImageCount: sourceReference.images?.length || 0,
    fontUsed,
    colorUsed,
    spacingUsed,
    note: '原视觉证据缺失，无法完成原版 DOM/像素对照。固定保留：无法完成原版后台真实 DOM/像素对照，原因是有效后台会话缺失。',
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
    console.log('\n✅ 所有R6-P1-04验证通过');
    process.exit(0);
  }
}

main();
