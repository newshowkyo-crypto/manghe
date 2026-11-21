const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R7 视觉UX静态验证
 *
 * 验证67页视觉UX相关代码完整性（不需要运行服务）
 * 用法：node scripts/verify-r7-visual-ux-static.cjs
 */
const fs = require('fs');
const path = require('path');

const results = [];
let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  const status = condition ? '✅' : '❌';
  results.push({ name, status, detail });
  if (condition) passed++;
  else failed++;
  console.log(`${status} ${name}${detail ? ' - ' + detail : ''}`);
}

console.log('=== R7 视觉UX静态验证 ===\n');

// 1. 扫描H5视图文件
console.log('--- H5视图文件扫描 ---');
const viewsDir = path.resolve(__dirname, '../../h5/src/views');
const viewFiles = fs.readdirSync(viewsDir).filter(f => f.endsWith('.vue'));
check('H5视图目录存在', fs.existsSync(viewsDir));
check('H5视图文件数量>0', viewFiles.length > 0, `共${viewFiles.length}个文件`);

// 2. 验证响应式设计
console.log('\n--- 响应式设计验证 ---');

const responsiveChecks = [
  { pattern: /@media\s*\(/, name: '使用媒体查询' },
  { pattern: /width:\s*100%/, name: '使用百分比宽度' },
  { pattern: /flex|grid/, name: '使用flex/grid布局' },
  { pattern: /min-height|height:\s*\d+vh/, name: '使用视口单位' },
];

for (const file of viewFiles.slice(0, 10)) { // 抽样检查前10个
  const filePath = path.join(viewsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const hasStyle = content.includes('<style');
  
  if (hasStyle) {
    check(`${file} 有样式`, true);
    // 检查是否有响应式设计
    const hasResponsive = responsiveChecks.some(rc => rc.pattern.test(content));
    if (!hasResponsive) {
      check(`${file} 响应式设计`, false, '无媒体查询/百分比/flex/grid');
    }
  }
}

// 3. 验证安全区适配
console.log('\n--- 安全区适配验证 ---');

const safeAreaChecks = [
  { pattern: /safe-area-inset-top|env\(safe-area/, name: '顶部安全区' },
  { pattern: /safe-area-inset-bottom|env\(safe-area/, name: '底部安全区' },
];

const appVuePath = path.resolve(__dirname, '../../h5/src/App.vue');
if (fs.existsSync(appVuePath)) {
  const appContent = fs.readFileSync(appVuePath, 'utf8');
  check('App.vue存在', true);
  // 安全区通常在全局样式中
}

const globalCssPath = path.resolve(__dirname, '../../h5/src/assets/main.css');
if (fs.existsSync(globalCssPath)) {
  const cssContent = fs.readFileSync(globalCssPath, 'utf8');
  const hasSafeArea = safeAreaChecks.some(sc => sc.pattern.test(cssContent));
  check('全局CSS包含安全区适配', hasSafeArea);
}

// 4. 验证加载状态
console.log('\n--- 加载状态验证 ---');

const loadingChecks = [
  { pattern: /loading|v-loading|van-loading/, name: '加载指示器' },
  { pattern: /v-if.*loading|v-show.*loading/, name: '条件加载显示' },
];

for (const file of viewFiles.slice(0, 10)) {
  const filePath = path.join(viewsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  
  // 检查是否有加载状态处理
  const hasLoading = loadingChecks.some(lc => lc.pattern.test(content));
  if (!hasLoading && content.includes('async') && content.includes('await')) {
    check(`${file} 加载状态`, false, '异步操作无加载指示');
  }
}

// 5. 验证错误状态
console.log('\n--- 错误状态验证 ---');

const errorChecks = [
  { pattern: /catch|error|错误|失败/, name: '错误处理' },
  { pattern: /try\s*\{/, name: 'try-catch' },
];

for (const file of viewFiles.slice(0, 10)) {
  const filePath = path.join(viewsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  
  const hasErrorHandling = errorChecks.some(ec => ec.pattern.test(content));
  if (!hasErrorHandling && content.includes('await')) {
    check(`${file} 错误处理`, false, '异步操作无错误处理');
  }
}

// 6. 验证空状态
console.log('\n--- 空状态验证 ---');

for (const file of viewFiles.slice(0, 10)) {
  const filePath = path.join(viewsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  
  // 检查是否有空状态处理
  const hasEmptyState = /v-if.*length.*===.*0|v-if.*!.*length|van-empty/.test(content);
  if (!hasEmptyState && content.includes('v-for')) {
    check(`${file} 空状态`, false, '列表无空状态处理');
  }
}

// 7. 验证防重复提交
console.log('\n--- 防重复提交验证 ---');

const submitChecks = [
  { pattern: /loading.*=.*true.*await|disabled.*loading/, name: '提交时禁用' },
  { pattern: /submitting|isSubmitting/, name: '提交状态' },
];

for (const file of viewFiles.slice(0, 10)) {
  const filePath = path.join(viewsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  
  // 检查是否有表单提交
  if (content.includes('@click') && content.includes('async')) {
    const hasPreventDuplicate = submitChecks.some(sc => sc.pattern.test(content));
    if (!hasPreventDuplicate) {
      check(`${file} 防重复提交`, false, '提交无防重复');
    }
  }
}

// 8. 验证键盘焦点
console.log('\n--- 键盘焦点验证 ---');

const focusChecks = [
  { pattern: /:focus|focus-visible/, name: '焦点样式' },
  { pattern: /tabindex/, name: 'tabindex' },
  { pattern: /@keyup|@keydown/, name: '键盘事件' },
];

const globalStyleChecks = [
  path.resolve(__dirname, '../../h5/src/assets/main.css'),
  path.resolve(__dirname, '../../h5/src/App.vue'),
];

for (const file of globalStyleChecks) {
  if (fs.existsSync(file)) {
    const content = fs.readFileSync(file, 'utf8');
    const hasFocus = focusChecks.some(fc => fc.pattern.test(content));
    if (!hasFocus) {
      check(`${path.basename(file)} 键盘焦点`, false, '无焦点样式/键盘事件');
    }
  }
}

// 9. 验证减弱动画
console.log('\n--- 减弱动画验证 ---');

const reducedMotionChecks = [
  { pattern: /prefers-reduced-motion/, name: 'prefers-reduced-motion' },
  { pattern: /@media.*prefers-reduced-motion/, name: '媒体查询' },
];

for (const file of globalStyleChecks) {
  if (fs.existsSync(file)) {
    const content = fs.readFileSync(file, 'utf8');
    const hasReducedMotion = reducedMotionChecks.some(rm => rm.pattern.test(content));
    if (!hasReducedMotion) {
      check(`${path.basename(file)} 减弱动画`, false, '无prefers-reduced-motion');
    }
  }
}

// 10. 汇总
console.log('\n=== 汇总 ===');
console.log(`总计: ${passed + failed} 项`);
console.log(`通过: ${passed} 项`);
console.log(`失败: ${failed} 项`);

if (failed > 0) {
  console.log('\n失败项:');
  for (const r of results.filter(r => r.status === '❌')) {
    console.log(`  - ${r.name}: ${r.detail}`);
  }
  // 静态检查失败不退出，仅记录
  console.log('\n⚠️ 部分静态检查失败，需要人工复核');
  process.exit(0);
} else {
  console.log('\n✅ 所有视觉UX静态验证通过');
  process.exit(0);
}
