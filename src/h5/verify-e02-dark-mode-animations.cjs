#!/usr/bin/env node
/**
 * E02 验证脚本：暗色模式及5动画配置/持久化/降级/结果一致
 * 验收标准：
 * 1. 暗色模式CSS变量完整（[data-theme='dark']）
 * 2. theme.js工具模块存在且导出完整
 * 3. animations.js工具模块存在且导出完整
 * 4. 5种动画配置完整
 * 5. 持久化功能（localStorage键）
 * 6. 系统偏好检测（prefers-color-scheme）
 * 7. 减少动画降级（prefers-reduced-motion）
 * 8. 不改变原版默认（默认亮色模式）
 * 9. main.js集成初始化
 */

const fs = require('fs');
const path = require('path');

const H5_ROOT = path.resolve(__dirname);
const SRC_ROOT = path.join(H5_ROOT, 'src');

let passed = 0;
let failed = 0;
const results = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    results.push({ status: 'PASS', name });
  } catch (e) {
    failed++;
    results.push({ status: 'FAIL', name, error: e.message });
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readFile(filePath) {
  const fullPath = path.join(SRC_ROOT, filePath);
  return fs.readFileSync(fullPath, 'utf-8');
}

// ========== 1. 暗色模式CSS变量 ==========
test('tokens.css 包含 [data-theme="dark"] 暗色模式变量', () => {
  const css = readFile('styles/tokens.css');
  assert(css.includes("[data-theme='dark']") || css.includes('[data-theme="dark"]'),
    'tokens.css 缺少 [data-theme="dark"] 暗色模式变量');
});

test('暗色模式覆盖文本颜色变量', () => {
  const css = readFile('styles/tokens.css');
  const darkSection = css.match(/\[data-theme=['"]dark['"]\]\s*\{([\s\S]*?)\}/);
  assert(darkSection, '无法提取暗色模式变量块');
  assert(darkSection[1].includes('--text-primary'), '暗色模式缺少 --text-primary');
  assert(darkSection[1].includes('--text-secondary'), '暗色模式缺少 --text-secondary');
  assert(darkSection[1].includes('--text-placeholder'), '暗色模式缺少 --text-placeholder');
});

test('暗色模式覆盖背景颜色变量', () => {
  const css = readFile('styles/tokens.css');
  const darkSection = css.match(/\[data-theme=['"]dark['"]\]\s*\{([\s\S]*?)\}/);
  assert(darkSection, '无法提取暗色模式变量块');
  assert(darkSection[1].includes('--bg-page'), '暗色模式缺少 --bg-page');
  assert(darkSection[1].includes('--bg-card'), '暗色模式缺少 --bg-card');
  assert(darkSection[1].includes('--bg-card-solid'), '暗色模式缺少 --bg-card-solid');
  assert(darkSection[1].includes('--bg-muted'), '暗色模式缺少 --bg-muted');
});

test('暗色模式覆盖边框和阴影变量', () => {
  const css = readFile('styles/tokens.css');
  const darkSection = css.match(/\[data-theme=['"]dark['"]\]\s*\{([\s\S]*?)\}/);
  assert(darkSection, '无法提取暗色模式变量块');
  assert(darkSection[1].includes('--border-color'), '暗色模式缺少 --border-color');
  assert(darkSection[1].includes('--shadow-card'), '暗色模式缺少 --shadow-card');
  assert(darkSection[1].includes('--shadow-float'), '暗色模式缺少 --shadow-float');
});

// ========== 2. theme.js 工具模块 ==========
test('theme.js 文件存在', () => {
  const filePath = path.join(SRC_ROOT, 'utils/theme.js');
  assert(fs.existsSync(filePath), 'utils/theme.js 不存在');
});

test('theme.js 导出 getTheme 函数', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('export function getTheme') || js.includes('export const getTheme'),
    'theme.js 缺少 getTheme 导出');
});

test('theme.js 导出 setTheme 函数', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('export function setTheme') || js.includes('export const setTheme'),
    'theme.js 缺少 setTheme 导出');
});

test('theme.js 导出 toggleTheme 函数', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('export function toggleTheme') || js.includes('export const toggleTheme'),
    'theme.js 缺少 toggleTheme 导出');
});

test('theme.js 导出 detectSystemTheme 函数', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('export function detectSystemTheme') || js.includes('export const detectSystemTheme'),
    'theme.js 缺少 detectSystemTheme 导出');
});

test('theme.js 导出 initTheme 函数', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('export function initTheme') || js.includes('export const initTheme'),
    'theme.js 缺少 initTheme 导出');
});

test('theme.js 导出 watchSystemTheme 函数', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('export function watchSystemTheme') || js.includes('export const watchSystemTheme'),
    'theme.js 缺少 watchSystemTheme 导出');
});

test('theme.js 使用 localStorage 持久化', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('localStorage'), 'theme.js 未使用 localStorage 持久化');
  assert(js.includes('v6_theme'), 'theme.js 未使用 v6_theme 存储键');
});

test('theme.js 设置 data-theme 属性', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('data-theme'), 'theme.js 未设置 data-theme 属性');
});

test('theme.js 检测 prefers-color-scheme', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('prefers-color-scheme'), 'theme.js 未检测 prefers-color-scheme');
});

test('theme.js 默认返回亮色模式', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes("return 'light'"), 'theme.js 默认未返回 light');
});

// ========== 3. animations.js 工具模块 ==========
test('animations.js 文件存在', () => {
  const filePath = path.join(SRC_ROOT, 'utils/animations.js');
  assert(fs.existsSync(filePath), 'utils/animations.js 不存在');
});

test('animations.js 导出 ANIMATIONS 配置对象', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('export const ANIMATIONS') || js.includes('export function getAnimations'),
    'animations.js 缺少 ANIMATIONS 导出');
});

test('animations.js 导出 getAnimationSettings 函数', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('export function getAnimationSettings') || js.includes('export const getAnimationSettings'),
    'animations.js 缺少 getAnimationSettings 导出');
});

test('animations.js 导出 saveAnimationSettings 函数', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('export function saveAnimationSettings') || js.includes('export const saveAnimationSettings'),
    'animations.js 缺少 saveAnimationSettings 导出');
});

test('animations.js 导出 initAnimations 函数', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('export function initAnimations') || js.includes('export const initAnimations'),
    'animations.js 缺少 initAnimations 导出');
});

test('animations.js 导出 prefersReducedMotion 函数', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('export function prefersReducedMotion') || js.includes('export const prefersReducedMotion'),
    'animations.js 缺少 prefersReducedMotion 导出');
});

test('animations.js 使用 localStorage 持久化', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('localStorage'), 'animations.js 未使用 localStorage 持久化');
  assert(js.includes('v6_animations'), 'animations.js 未使用 v6_animations 存储键');
});

test('animations.js 检测 prefers-reduced-motion', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('prefers-reduced-motion'), 'animations.js 未检测 prefers-reduced-motion');
});

// ========== 4. 5种动画配置 ==========
test('animations.js 包含 fadeInUp 动画配置', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('fadeInUp'), 'animations.js 缺少 fadeInUp 动画');
});

test('animations.js 包含 fadeIn 动画配置', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('fadeIn'), 'animations.js 缺少 fadeIn 动画');
});

test('animations.js 包含 popIn 动画配置', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('popIn'), 'animations.js 缺少 popIn 动画');
});

test('animations.js 包含 shimmer 动画配置', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('shimmer'), 'animations.js 缺少 shimmer 动画');
});

test('animations.js 包含 floatUp 动画配置', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('floatUp'), 'animations.js 缺少 floatUp 动画');
});

test('每种动画配置包含 duration 字段', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('duration'), '动画配置缺少 duration 字段');
});

test('每种动画配置包含 easing 字段', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('easing'), '动画配置缺少 easing 字段');
});

// ========== 5. 动画降级 ==========
test('animations.js 支持全局动画禁用', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('disabled'), 'animations.js 不支持全局动画禁用');
});

test('animations.css 包含动画禁用样式', () => {
  const css = readFile('styles/animations.css');
  assert(css.includes("[data-animations='disabled']") || css.includes('[data-animations="disabled"]'),
    'animations.css 缺少动画禁用样式');
});

test('animations.css 包含减少动画偏好样式', () => {
  const css = readFile('styles/animations.css');
  assert(css.includes("[data-motion='reduced']") || css.includes('[data-motion="reduced"]'),
    'animations.css 缺少减少动画偏好样式');
});

test('animations.css 包含 prefers-reduced-motion 媒体查询', () => {
  const css = readFile('styles/animations.css');
  assert(css.includes('@media (prefers-reduced-motion: reduce)'),
    'animations.css 缺少 prefers-reduced-motion 媒体查询');
});

test('animations.css 禁用时设置 opacity: 1', () => {
  const css = readFile('styles/animations.css');
  assert(css.includes("opacity: 1"), '动画禁用时未设置 opacity: 1');
  assert(css.includes("animation: none"), '动画禁用时未设置 animation: none');
});

// ========== 6. 主题CSS ==========
test('theme.css 文件存在', () => {
  const filePath = path.join(SRC_ROOT, 'styles/theme.css');
  assert(fs.existsSync(filePath), 'styles/theme.css 不存在');
});

test('theme.css 包含 Vant 组件暗色适配', () => {
  const css = readFile('styles/theme.css');
  assert(css.includes('.van-nav-bar'), 'theme.css 缺少 van-nav-bar 暗色适配');
  assert(css.includes('.van-tabbar'), 'theme.css 缺少 van-tabbar 暗色适配');
  assert(css.includes('.van-cell'), 'theme.css 缺少 van-cell 暗色适配');
  assert(css.includes('.van-button'), 'theme.css 缺少 van-button 暗色适配');
});

test('theme.css 包含主题切换过渡动画', () => {
  const css = readFile('styles/theme.css');
  assert(css.includes('transition'), 'theme.css 缺少主题切换过渡动画');
});

// ========== 7. main.js 集成 ==========
test('main.js 导入 theme.js', () => {
  const js = readFile('main.js');
  assert(js.includes("import { initTheme } from './utils/theme'"),
    'main.js 未导入 initTheme');
});

test('main.js 导入 animations.js', () => {
  const js = readFile('main.js');
  assert(js.includes("import { initAnimations } from './utils/animations'"),
    'main.js 未导入 initAnimations');
});

test('main.js 导入 theme.css', () => {
  const js = readFile('main.js');
  assert(js.includes("import './styles/theme.css'"),
    'main.js 未导入 theme.css');
});

test('main.js 导入 animations.css', () => {
  const js = readFile('main.js');
  assert(js.includes("import './styles/animations.css'"),
    'main.js 未导入 animations.css');
});

test('main.js 调用 initTheme()', () => {
  const js = readFile('main.js');
  assert(js.includes('initTheme()'), 'main.js 未调用 initTheme()');
});

test('main.js 调用 initAnimations()', () => {
  const js = readFile('main.js');
  assert(js.includes('initAnimations()'), 'main.js 未调用 initAnimations()');
});

test('main.js 在 app.mount 之前初始化主题和动画', () => {
  const js = readFile('main.js');
  const initThemeIndex = js.indexOf('initTheme()');
  const initAnimationsIndex = js.indexOf('initAnimations()');
  const mountIndex = js.indexOf("app.mount('#app')");
  assert(initThemeIndex < mountIndex, 'initTheme() 未在 app.mount 之前调用');
  assert(initAnimationsIndex < mountIndex, 'initAnimations() 未在 app.mount 之前调用');
});

// ========== 8. 不改变原版默认 ==========
test('tokens.css 默认（:root）保持亮色模式', () => {
  const css = readFile('styles/tokens.css');
  const rootSection = css.match(/:root\s*\{([\s\S]*?)\}/);
  assert(rootSection, '无法提取 :root 变量块');
  assert(rootSection[1].includes('--text-primary: #303133'), '默认 --text-primary 被修改');
  assert(rootSection[1].includes('--bg-page: #EAEEFF'), '默认 --bg-page 被修改');
});

test('theme.js 默认不设置暗色模式', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes("return 'light'"), 'theme.js 默认未返回 light');
});

test('animations.js 默认不禁用动画', () => {
  const js = readFile('utils/animations.js');
  const getDefaultMatch = js.match(/function getDefaultSettings\(\)\s*\{([\s\S]*?)\}/);
  assert(getDefaultMatch, '无法提取 getDefaultSettings 函数');
  assert(getDefaultMatch[1].includes("fadeInUp: true"), '默认 fadeInUp 被禁用');
  assert(getDefaultMatch[1].includes("fadeIn: true"), '默认 fadeIn 被禁用');
  assert(getDefaultMatch[1].includes("popIn: true"), '默认 popIn 被禁用');
  assert(getDefaultMatch[1].includes("shimmer: true"), '默认 shimmer 被禁用');
  assert(getDefaultMatch[1].includes("floatUp: true"), '默认 floatUp 被禁用');
});

// ========== 9. 结果一致性 ==========
test('theme.js 处理 localStorage 异常', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('try') && js.includes('catch'), 'theme.js 未处理 localStorage 异常');
});

test('animations.js 处理 localStorage 异常', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('try') && js.includes('catch'), 'animations.js 未处理 localStorage 异常');
});

test('theme.js 处理 window 不存在的情况', () => {
  const js = readFile('utils/theme.js');
  assert(js.includes('typeof window'), 'theme.js 未处理 window 不存在的情况');
});

test('animations.js 处理 window 不存在的情况', () => {
  const js = readFile('utils/animations.js');
  assert(js.includes('typeof window'), 'animations.js 未处理 window 不存在的情况');
});

// ========== 10. 动画CSS完整性 ==========
test('animations.css 包含所有5种动画的禁用样式', () => {
  const css = readFile('styles/animations.css');
  assert(css.includes('.animate-fade-up'), '缺少 .animate-fade-up 禁用样式');
  assert(css.includes('.animate-fade'), '缺少 .animate-fade 禁用样式');
  assert(css.includes('.animate-pop'), '缺少 .animate-pop 禁用样式');
  assert(css.includes('.skeleton'), '缺少 .skeleton 禁用样式');
});

test('animations.css 包含动画性能优化', () => {
  const css = readFile('styles/animations.css');
  assert(css.includes('will-change'), '缺少 will-change 性能优化');
  assert(css.includes('backface-visibility'), '缺少 backface-visibility 性能优化');
});

// ========== 输出结果 ==========
console.log('\n========== E02 暗色模式及动画配置验证 ==========\n');
for (const r of results) {
  const icon = r.status === 'PASS' ? '✅' : '❌';
  console.log(`${icon} ${r.name}`);
  if (r.error) console.log(`   └─ ${r.error}`);
}
console.log(`\n========== 结果: ${passed}/${passed + failed} 通过 ==========\n`);

if (failed > 0) {
  console.log('失败项：');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log(`  - ${r.name}: ${r.error}`);
  });
  process.exit(1);
}

console.log('✅ E02 全部验证通过');
process.exit(0);
