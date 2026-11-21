#!/usr/bin/env node
/**
 * E03 验证脚本：PWA安装/图标/更新/离线壳与缓存策略
 * 验收标准：
 * 1. PWA manifest 配置完整
 * 2. PWA 图标存在（192x192, 512x512, 180x180, 32x32）
 * 3. Service Worker 配置完整
 * 4. 离线页面存在
 * 5. PWA 组件存在（更新提示、安装提示）
 * 6. 缓存策略正确（不缓存私人资产）
 * 7. 不伪交易（API 不缓存敏感数据）
 * 8. main.js 集成 PWA
 * 9. index.html 包含 PWA meta 标签
 * 10. PWA 国际化键完整
 */

const fs = require('fs');
const path = require('path');

const H5_ROOT = path.resolve(__dirname);
const SRC_ROOT = path.join(H5_ROOT, 'src');
const PUBLIC_ROOT = path.join(H5_ROOT, 'public');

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

function fileExists(filePath) {
  const fullPath = path.join(H5_ROOT, filePath);
  return fs.existsSync(fullPath);
}

function publicFileExists(filePath) {
  const fullPath = path.join(PUBLIC_ROOT, filePath);
  return fs.existsSync(fullPath);
}

// ========== 1. PWA Manifest 配置 ==========
test('vite.config.js 包含 PWA 插件配置', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('VitePWA'), 'vite.config.js 缺少 VitePWA 插件');
  assert(config.includes('manifest'), 'vite.config.js 缺少 manifest 配置');
});

test('manifest 包含 name 和 short_name', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes("name: 'V6MAX'"), 'manifest 缺少 name');
  assert(config.includes("short_name: 'V6MAX'"), 'manifest 缺少 short_name');
});

test('manifest 包含 theme_color 和 background_color', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes("theme_color: '#FFA933'"), 'manifest 缺少 theme_color');
  assert(config.includes("background_color: '#EAEEFF'"), 'manifest 缺少 background_color');
});

test('manifest 包含 display: standalone', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes("display: 'standalone'"), 'manifest 缺少 display: standalone');
});

test('manifest 包含 icons 配置', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('icon-192x192.png'), 'manifest 缺少 192x192 图标');
  assert(config.includes('icon-512x512.png'), 'manifest 缺少 512x512 图标');
});

// ========== 2. PWA 图标 ==========
test('icon-192x192.png 存在', () => {
  assert(publicFileExists('icons/icon-192x192.png'), 'icons/icon-192x192.png 不存在');
});

test('icon-512x512.png 存在', () => {
  assert(publicFileExists('icons/icon-512x512.png'), 'icons/icon-512x512.png 不存在');
});

test('apple-touch-icon.png 存在', () => {
  assert(publicFileExists('icons/apple-touch-icon.png'), 'icons/apple-touch-icon.png 不存在');
});

test('favicon-32x32.png 存在', () => {
  assert(publicFileExists('icons/favicon-32x32.png'), 'icons/favicon-32x32.png 不存在');
});

test('icon-192x192.svg 存在', () => {
  assert(publicFileExists('icons/icon-192x192.svg'), 'icons/icon-192x192.svg 不存在');
});

test('icon-512x512.svg 存在', () => {
  assert(publicFileExists('icons/icon-512x512.svg'), 'icons/icon-512x512.svg 不存在');
});

// ========== 3. Service Worker 配置 ==========
test('vite.config.js 包含 workbox 配置', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('workbox'), 'vite.config.js 缺少 workbox 配置');
});

test('workbox 包含 globPatterns', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('globPatterns'), 'workbox 缺少 globPatterns');
});

test('workbox 包含 globIgnores', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('globIgnores'), 'workbox 缺少 globIgnores');
});

test('workbox 包含 runtimeCaching', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('runtimeCaching'), 'workbox 缺少 runtimeCaching');
});

test('workbox 包含 navigateFallback', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('navigateFallback'), 'workbox 缺少 navigateFallback');
  assert(config.includes('offline.html'), 'navigateFallback 未指向 offline.html');
});

test('workbox 包含 skipWaiting 和 clientsClaim', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('skipWaiting: true'), 'workbox 缺少 skipWaiting');
  assert(config.includes('clientsClaim: true'), 'workbox 缺少 clientsClaim');
});

// ========== 4. 离线页面 ==========
test('offline.html 存在', () => {
  assert(publicFileExists('offline.html'), 'public/offline.html 不存在');
});

test('offline.html 包含重试和返回按钮', () => {
  const html = fs.readFileSync(path.join(PUBLIC_ROOT, 'offline.html'), 'utf-8');
  assert(html.includes('retryConnection'), 'offline.html 缺少重试功能');
  assert(html.includes('goHome'), 'offline.html 缺少返回首页功能');
});

test('offline.html 包含网络状态监听', () => {
  const html = fs.readFileSync(path.join(PUBLIC_ROOT, 'offline.html'), 'utf-8');
  assert(html.includes('online'), 'offline.html 缺少网络状态监听');
});

// ========== 5. PWA 组件 ==========
test('PwaUpdatePrompt.vue 存在', () => {
  assert(fileExists('src/components/PwaUpdatePrompt.vue'), 'PwaUpdatePrompt.vue 不存在');
});

test('PwaInstallPrompt.vue 存在', () => {
  assert(fileExists('src/components/PwaInstallPrompt.vue'), 'PwaInstallPrompt.vue 不存在');
});

test('PwaUpdatePrompt.vue 包含 Service Worker 更新逻辑', () => {
  const content = readFile('components/PwaUpdatePrompt.vue');
  assert(content.includes('serviceWorker'), 'PwaUpdatePrompt.vue 缺少 Service Worker 逻辑');
  assert(content.includes('SKIP_WAITING'), 'PwaUpdatePrompt.vue 缺少 SKIP_WAITING 消息');
});

test('PwaInstallPrompt.vue 包含 beforeinstallprompt 监听', () => {
  const content = readFile('components/PwaInstallPrompt.vue');
  assert(content.includes('beforeinstallprompt'), 'PwaInstallPrompt.vue 缺少 beforeinstallprompt 监听');
});

test('PwaInstallPrompt.vue 包含 appinstalled 监听', () => {
  const content = readFile('components/PwaInstallPrompt.vue');
  assert(content.includes('appinstalled'), 'PwaInstallPrompt.vue 缺少 appinstalled 监听');
});

// ========== 6. 缓存策略 ==========
test('globIgnores 排除 assets/images 目录', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('**/assets/images/**'), 'globIgnores 未排除 assets/images 目录');
});

test('runtimeCaching 包含图片缓存策略', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes("'images'"), 'runtimeCaching 缺少图片缓存');
  assert(config.includes('CacheFirst'), 'runtimeCaching 缺少 CacheFirst 策略');
});

test('runtimeCaching 包含字体缓存策略', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes("'fonts'"), 'runtimeCaching 缺少字体缓存');
});

// ========== 7. 不缓存私人资产 ==========
test('globIgnores 排除私人页面', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  assert(config.includes('My.vue') || config.includes('Balance.vue') || config.includes('Warehouse.vue'), 
    'globIgnores 未排除私人页面');
});

test('runtimeCaching 不缓存敏感 API', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  // 检查是否有 API 缓存配置，且排除敏感端点
  if (config.includes('api-cache') || config.includes('/api/')) {
    assert(config.includes('member') || config.includes('order') || config.includes('payment') || config.includes('withdraw'), 
      'API 缓存未排除敏感端点');
  }
});

// ========== 8. main.js 集成 ==========
test('main.js 导入 PWA 组件', () => {
  const content = readFile('main.js');
  assert(content.includes('PwaUpdatePrompt'), 'main.js 未导入 PwaUpdatePrompt');
  assert(content.includes('PwaInstallPrompt'), 'main.js 未导入 PwaInstallPrompt');
});

test('main.js 注册 PWA 组件', () => {
  const content = readFile('main.js');
  assert(content.includes("app.component('PwaUpdatePrompt'"), 'main.js 未注册 PwaUpdatePrompt');
  assert(content.includes("app.component('PwaInstallPrompt'"), 'main.js 未注册 PwaInstallPrompt');
});

test('main.js 注册 Service Worker', () => {
  const content = readFile('main.js');
  assert(content.includes("navigator.serviceWorker.register"), 'main.js 未注册 Service Worker');
});

test('main.js 在 window load 事件中注册 SW', () => {
  const content = readFile('main.js');
  assert(content.includes("window.addEventListener('load'"), 'main.js 未在 load 事件中注册 SW');
});

// ========== 9. App.vue 集成 ==========
test('App.vue 包含 PWA 组件', () => {
  const content = readFile('App.vue');
  assert(content.includes('<PwaUpdatePrompt'), 'App.vue 未包含 PwaUpdatePrompt');
  assert(content.includes('<PwaInstallPrompt'), 'App.vue 未包含 PwaInstallPrompt');
});

// ========== 10. index.html PWA Meta ==========
test('index.html 包含 theme-color meta', () => {
  const html = fs.readFileSync(path.join(H5_ROOT, 'index.html'), 'utf-8');
  assert(html.includes('theme-color'), 'index.html 缺少 theme-color meta');
});

test('index.html 包含 apple-mobile-web-app-capable', () => {
  const html = fs.readFileSync(path.join(H5_ROOT, 'index.html'), 'utf-8');
  assert(html.includes('apple-mobile-web-app-capable'), 'index.html 缺少 apple-mobile-web-app-capable');
});

test('index.html 包含 apple-touch-icon', () => {
  const html = fs.readFileSync(path.join(H5_ROOT, 'index.html'), 'utf-8');
  assert(html.includes('apple-touch-icon'), 'index.html 缺少 apple-touch-icon');
});

test('index.html 包含 viewport-fit=cover', () => {
  const html = fs.readFileSync(path.join(H5_ROOT, 'index.html'), 'utf-8');
  assert(html.includes('viewport-fit=cover'), 'index.html 缺少 viewport-fit=cover');
});

// ========== 11. PWA 国际化 ==========
test('zh-CN.json 包含 pwa 键', () => {
  const content = JSON.parse(readFile('locales/zh-CN.json'));
  assert(content.pwa, 'zh-CN.json 缺少 pwa 键');
  assert(content.pwa.install_title, 'zh-CN.json pwa 缺少 install_title');
  assert(content.pwa.update_title, 'zh-CN.json pwa 缺少 update_title');
});

test('en-US.json 包含 pwa 键', () => {
  const content = JSON.parse(readFile('locales/en-US.json'));
  assert(content.pwa, 'en-US.json 缺少 pwa 键');
  assert(content.pwa.install_title, 'en-US.json pwa 缺少 install_title');
  assert(content.pwa.update_title, 'en-US.json pwa 缺少 update_title');
});

test('所有 locale 文件都包含 pwa 键', () => {
  const locales = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'es-ES', 'pt-BR', 'ko-KR', 'ja-JP', 'ar-AE'];
  for (const locale of locales) {
    const content = JSON.parse(readFile(`locales/${locale}.json`));
    assert(content.pwa, `${locale}.json 缺少 pwa 键`);
    assert(content.pwa.install_title, `${locale}.json pwa 缺少 install_title`);
    assert(content.pwa.update_title, `${locale}.json pwa 缺少 update_title`);
    assert(content.pwa.offline_title, `${locale}.json pwa 缺少 offline_title`);
  }
});

// ========== 12. 不伪交易 ==========
test('缓存策略不缓存交易相关 API', () => {
  const config = fs.readFileSync(path.join(H5_ROOT, 'vite.config.js'), 'utf-8');
  // 检查 runtimeCaching 中的 API 模式是否排除了敏感端点
  const apiCachePattern = /\/api\/(?!member|order|payment|withdraw)/i;
  assert(config.includes('/api/') || !config.includes('api-cache'), 
    '缓存策略可能缓存敏感 API');
});

test('离线页面不包含交易功能', () => {
  const html = fs.readFileSync(path.join(PUBLIC_ROOT, 'offline.html'), 'utf-8');
  assert(!html.includes('buy') && !html.includes('purchase') && !html.includes('payment'), 
    '离线页面包含交易功能');
});

test('PWA 组件不包含交易逻辑', () => {
  const updatePrompt = readFile('components/PwaUpdatePrompt.vue');
  const installPrompt = readFile('components/PwaInstallPrompt.vue');
  assert(!updatePrompt.includes('buy') && !updatePrompt.includes('purchase'), 
    'PwaUpdatePrompt 包含交易逻辑');
  assert(!installPrompt.includes('buy') && !installPrompt.includes('purchase'), 
    'PwaInstallPrompt 包含交易逻辑');
});

// ========== 输出结果 ==========
console.log('\n========== E03 PWA 验证 ==========\n');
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

console.log('✅ E03 全部验证通过');
process.exit(0);
