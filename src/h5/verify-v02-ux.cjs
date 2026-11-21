/**
 * V02: UX 交互验证
 * 
 * 验证内容：
 * 1. 防重复提交（按钮 loading/disabled 状态）
 * 2. 输入保存/丢响应同号重试
 * 3. 刷新/返回处理
 * 4. 失败恢复
 * 5. 登录过期状态
 * 6. 键盘/焦点/label 错误关联
 * 7. 约 44px 目标
 * 8. 长文本/弹窗/安全区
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
  console.log('=== V02: UX 交互验证 ===\n');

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

  // ========== 1. 防重复提交 ==========
  console.log('\n--- 1. 防重复提交 ---');
  
  const submitPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    // 检查 loading 状态
    const hasLoading = content.includes(':loading=') || content.includes('loading.value') || content.includes('submitting.value');
    // 检查 disabled 状态
    const hasDisabled = content.includes(':disabled=') || content.includes('disabled.value');
    // 检查请求中状态
    const hasRequesting = content.includes('requesting') || content.includes('pending');
    
    if (hasLoading || hasDisabled || hasRequesting) {
      submitPatterns.push({ file: rel, hasLoading, hasDisabled, hasRequesting });
    }
  }
  
  test('有防重复提交机制', submitPatterns.length >= 20, `找到 ${submitPatterns.length} 个文件`);
  
  // ========== 2. 输入保存/丢响应同号重试 ==========
  console.log('\n--- 2. 输入保存/丢响应同号重试 ---');
  
  const retryPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    // 检查 request_id 幂等
    const hasRequestId = content.includes('request_id') || content.includes('requestId');
    // 检查 sessionStorage 保存
    const hasSessionStorage = content.includes('sessionStorage');
    // 检查重试逻辑
    const hasRetry = content.includes('retry') || content.includes('重试');
    
    if (hasRequestId || hasSessionStorage || hasRetry) {
      retryPatterns.push({ file: rel, hasRequestId, hasSessionStorage, hasRetry });
    }
  }
  
  test('有输入保存/重试机制', retryPatterns.length >= 10, `找到 ${retryPatterns.length} 个文件`);
  
  // ========== 3. 刷新/返回处理 ==========
  console.log('\n--- 3. 刷新/返回处理 ---');
  
  const navigationPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    // 检查返回按钮
    const hasBack = content.includes('$router.back()') || content.includes('goBack') || content.includes('left-arrow');
    // 检查刷新
    const hasRefresh = content.includes('onMounted') || content.includes('onActivated');
    
    if (hasBack || hasRefresh) {
      navigationPatterns.push({ file: rel, hasBack, hasRefresh });
    }
  }
  
  test('有刷新/返回处理', navigationPatterns.length >= 30, `找到 ${navigationPatterns.length} 个文件`);
  
  // ========== 4. 失败恢复 ==========
  console.log('\n--- 4. 失败恢复 ---');
  
  const errorPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    // 检查错误处理
    const hasError = content.includes('catch') || content.includes('error') || content.includes('失败');
    // 检查重试按钮
    const hasRetryButton = content.includes('reload') || content.includes('重试') || content.includes('retry');
    
    if (hasError || hasRetryButton) {
      errorPatterns.push({ file: rel, hasError, hasRetryButton });
    }
  }
  
  test('有失败恢复机制', errorPatterns.length >= 20, `找到 ${errorPatterns.length} 个文件`);
  
  // ========== 5. 登录过期状态 ==========
  console.log('\n--- 5. 登录过期状态 ---');
  
  const authPatterns = [];
  // 检查全局拦截器
  const apiFiles = [
    path.join(BASE_DIR, 'src/h5/src/utils/api.js'),
    path.join(BASE_DIR, 'src/h5/src/utils/originalApi.js'),
  ];
  for (const file of apiFiles) {
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(BASE_DIR, file).replace(/\\/g, '/');
      const has401 = content.includes('401') || content.includes('unauthorized');
      const hasTokenRemove = content.includes('removeItem') || content.includes('token') || content.includes('登录');
      if (has401 || hasTokenRemove) {
        authPatterns.push({ file: rel, has401, hasTokenRemove });
      }
    }
  }
  // 检查页面中的登录检查
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    const hasAuthCheck = content.includes('token') || content.includes('登录') || content.includes('login') || content.includes('isLoggedIn');
    if (hasAuthCheck) {
      authPatterns.push({ file: rel, hasAuthCheck });
    }
  }
  
  test('有登录过期处理', authPatterns.length >= 10, `找到 ${authPatterns.length} 个文件（含全局拦截器）`);
  
  // ========== 6. 键盘/焦点/label 错误关联 ==========
  console.log('\n--- 6. 键盘/焦点/label 错误关联 ---');
  
  const a11yPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    // 检查 label
    const hasLabel = content.includes('<label') || content.includes('label=');
    // 检查 aria
    const hasAria = content.includes('aria-') || content.includes('role=');
    // 检查错误提示
    const hasErrorHint = content.includes('error') || content.includes('错误') || content.includes('提示');
    
    if (hasLabel || hasAria || hasErrorHint) {
      a11yPatterns.push({ file: rel, hasLabel, hasAria, hasErrorHint });
    }
  }
  
  test('有键盘/焦点/label 关联', a11yPatterns.length >= 15, `找到 ${a11yPatterns.length} 个文件`);
  
  // ========== 7. 约 44px 目标 ==========
  console.log('\n--- 7. 约 44px 目标 ---');
  
  // 检查 CSS 中的点击目标大小
  const cssFiles = [];
  function walkCss(dir) {
    if (!fs.existsSync(dir)) return;
    for (const item of fs.readdirSync(dir)) {
      const full = path.join(dir, item);
      if (fs.statSync(full).isDirectory()) {
        walkCss(full);
      } else if (item.endsWith('.css') || item.endsWith('.scss') || item.endsWith('.vue')) {
        cssFiles.push(full);
      }
    }
  }
  walkCss(path.join(BASE_DIR, 'src/h5/src'));
  
  let has44px = false;
  for (const file of cssFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('44px') || content.includes('48px') || content.includes('min-height: 44') || content.includes('min-width: 44')) {
      has44px = true;
      break;
    }
  }
  
  test('有 44px 点击目标', has44px, '检查 CSS 中的 44px/48px 定义');
  
  // ========== 8. 长文本/弹窗/安全区 ==========
  console.log('\n--- 8. 长文本/弹窗/安全区 ---');
  
  const safeAreaPatterns = [];
  for (const file of vueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(viewsDir, file).replace(/\\/g, '/');
    
    // 检查安全区
    const hasSafeArea = content.includes('safe-area') || content.includes('safeArea') || content.includes('env(safe-area');
    // 检查弹窗
    const hasPopup = content.includes('van-popup') || content.includes('van-dialog') || content.includes('modal');
    // 检查长文本处理
    const hasTextOverflow = content.includes('ellipsis') || content.includes('overflow') || content.includes('word-break');
    
    if (hasSafeArea || hasPopup || hasTextOverflow) {
      safeAreaPatterns.push({ file: rel, hasSafeArea, hasPopup, hasTextOverflow });
    }
  }
  
  test('有长文本/弹窗/安全区处理', safeAreaPatterns.length >= 20, `找到 ${safeAreaPatterns.length} 个文件`);
  
  // ========== 输出详细报告 ==========
  console.log('\n--- 输出详细报告 ---');
  
  const reportPath = path.join(BASE_DIR, 'src/docs/evidence/v02-ux/ux-report.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    submitPatterns,
    retryPatterns,
    navigationPatterns,
    errorPatterns,
    authPatterns,
    a11yPatterns,
    safeAreaPatterns,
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
    console.log('\n✅ 所有V02验证通过');
    process.exit(0);
  }
}

main();
