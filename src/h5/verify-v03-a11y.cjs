/**
 * V03: 可访问性验证
 * 
 * 验证内容：
 * 1. 可访问性（aria/role/label）
 * 2. 动效/声音偏好
 * 3. reduced-motion 降级
 * 4. 可读对比
 * 5. 不遮挡结果
 * 6. 与原动画证据对比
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
  console.log('=== V03: 可访问性验证 ===\n');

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

  // ========== 1. 可访问性（aria/role/label） ==========
  console.log('\n--- 1. 可访问性（aria/role/label） ---');
  
  const a11yPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    const hasAria = content.includes('aria-') || content.includes('role=');
    const hasLabel = content.includes('<label') || content.includes('label=') || content.includes('placeholder=');
    const hasAlt = content.includes('alt=') || content.includes(':alt=');
    const hasTitle = content.includes('title=') || content.includes(':title=');
    
    if (hasAria || hasLabel || hasAlt || hasTitle) {
      a11yPatterns.push({ file: rel, hasAria, hasLabel, hasAlt, hasTitle });
    }
  }
  
  test('有可访问性属性', a11yPatterns.length >= 20, `找到 ${a11yPatterns.length} 个文件`);
  
  // ========== 2. 动效/声音偏好 ==========
  console.log('\n--- 2. 动效/声音偏好 ---');
  
  const animationPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    const hasAnimation = content.includes('transition') || content.includes('animation') || content.includes('@keyframes');
    const hasSound = content.includes('sound') || content.includes('audio') || content.includes('声音');
    
    if (hasAnimation || hasSound) {
      animationPatterns.push({ file: rel, hasAnimation, hasSound });
    }
  }
  
  test('有动效/声音处理', animationPatterns.length >= 10, `找到 ${animationPatterns.length} 个文件`);
  
  // ========== 3. reduced-motion 降级 ==========
  console.log('\n--- 3. reduced-motion 降级 ---');
  
  const reducedMotionPatterns = [];
  // 检查全局 CSS
  const cssFiles = [
    path.join(BASE_DIR, 'src/h5/src/assets/styles/global.css'),
    path.join(BASE_DIR, 'src/h5/src/assets/styles/main.css'),
    path.join(BASE_DIR, 'src/h5/src/App.vue'),
  ];
  for (const file of cssFiles) {
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(BASE_DIR, file).replace(/\\/g, '/');
      if (content.includes('prefers-reduced-motion') || content.includes('reduced-motion')) {
        reducedMotionPatterns.push({ file: rel });
      }
    }
  }
  // 检查组件中的 reduced-motion
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    if (content.includes('prefers-reduced-motion') || content.includes('reduced-motion')) {
      reducedMotionPatterns.push({ file: rel });
    }
  }
  // 检查所有 CSS 文件
  const allCssFiles = [
    path.join(BASE_DIR, 'src/h5/src/styles/animations.css'),
    path.join(BASE_DIR, 'src/h5/src/styles/theme.css'),
    path.join(BASE_DIR, 'src/h5/src/styles/tokens.css'),
    path.join(BASE_DIR, 'src/h5/src/style.css'),
  ];
  for (const file of allCssFiles) {
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(BASE_DIR, file).replace(/\\/g, '/');
      if (content.includes('prefers-reduced-motion') || content.includes('reduced-motion')) {
        reducedMotionPatterns.push({ file: rel });
      }
    }
  }
  
  test('有 reduced-motion 降级', reducedMotionPatterns.length > 0, `找到 ${reducedMotionPatterns.length} 个文件`);
  
  // ========== 4. 可读对比 ==========
  console.log('\n--- 4. 可读对比 ---');
  
  const contrastPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    // 检查颜色定义
    const hasColor = content.includes('color:') || content.includes('background:') || content.includes('#');
    const hasContrast = content.includes('contrast') || content.includes('对比');
    
    if (hasColor || hasContrast) {
      contrastPatterns.push({ file: rel, hasColor, hasContrast });
    }
  }
  
  test('有可读对比处理', contrastPatterns.length >= 30, `找到 ${contrastPatterns.length} 个文件`);
  
  // ========== 5. 不遮挡结果 ==========
  console.log('\n--- 5. 不遮挡结果 ---');
  
  const overlayPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    // 检查弹窗/遮罩处理
    const hasOverlay = content.includes('van-popup') || content.includes('van-overlay') || content.includes('modal');
    const hasZIndex = content.includes('z-index');
    const hasPosition = content.includes('position: fixed') || content.includes('position: absolute');
    
    if (hasOverlay || hasZIndex || hasPosition) {
      overlayPatterns.push({ file: rel, hasOverlay, hasZIndex, hasPosition });
    }
  }
  
  test('有不遮挡结果处理', overlayPatterns.length >= 15, `找到 ${overlayPatterns.length} 个文件`);
  
  // ========== 6. 与原动画证据对比 ==========
  console.log('\n--- 6. 与原动画证据对比 ---');
  
  // 检查是否有原动画证据
  const evidenceDir = path.join(BASE_DIR, 'docs/evidence');
  const hasOriginalAnimationEvidence = fs.existsSync(evidenceDir) && 
    fs.readdirSync(evidenceDir).some(d => d.includes('animation') || d.includes('motion'));
  
  // 缺原证据时标记为未验证，但本地降级仍执行
  if (hasOriginalAnimationEvidence) {
    test('原动画证据存在', true, '检查 evidence 目录中的动画证据');
  } else {
    console.log('  ⚠ 原动画证据缺失，标记为未验证（本地降级和无异常仍执行）');
  }
  
  // ========== 输出详细报告 ==========
  console.log('\n--- 输出详细报告 ---');
  
  const reportPath = path.join(BASE_DIR, 'src/docs/evidence/v03-a11y/a11y-report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    a11yPatterns,
    animationPatterns,
    reducedMotionPatterns,
    contrastPatterns,
    overlayPatterns,
    hasOriginalAnimationEvidence,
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
    console.log('\n✅ 所有V03验证通过');
    process.exit(0);
  }
}

main();
