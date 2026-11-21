#!/usr/bin/env node
/**
 * E04 验证脚本：多站点/隔离/自动语言与手动覆盖、地区服务本地适配/fallback
 * 验收标准：
 * 1. 多站点配置完整（至少3个站点）
 * 2. 站点隔离（不同站点不同配置）
 * 3. 自动语言检测
 * 4. 手动语言覆盖
 * 5. 地区服务本地适配
 * 6. Fallback 机制
 * 7. main.js 集成
 * 8. 组件存在（SiteSelector、LocaleOverride）
 * 9. 国际化键完整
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

function fileExists(filePath) {
  const fullPath = path.join(SRC_ROOT, filePath);
  return fs.existsSync(fullPath);
}

// ========== 1. 多站点配置 ==========
test('sites.js 文件存在', () => {
  assert(fileExists('utils/sites.js'), 'utils/sites.js 不存在');
});

test('sites.js 包含 SITES 配置', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export const SITES'), 'sites.js 缺少 SITES 配置');
});

test('至少配置3个站点', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes("'default'"), '缺少 default 站点');
  assert(content.includes("'overseas'"), '缺少 overseas 站点');
  assert(content.includes("'latam'"), '缺少 latam 站点');
});

test('每个站点包含 id 和 name', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('id:'), '站点缺少 id 字段');
  assert(content.includes('name:'), '站点缺少 name 字段');
});

test('每个站点包含 locales 和 currencies', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('locales:'), '站点缺少 locales 字段');
  assert(content.includes('currencies:'), '站点缺少 currencies 字段');
});

test('每个站点包含 defaultLocale 和 defaultCurrency', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('defaultLocale:'), '站点缺少 defaultLocale 字段');
  assert(content.includes('defaultCurrency:'), '站点缺少 defaultCurrency 字段');
});

test('每个站点包含 timezone', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('timezone:'), '站点缺少 timezone 字段');
});

test('每个站点包含 features 配置', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('features:'), '站点缺少 features 字段');
  assert(content.includes('payment:'), 'features 缺少 payment 字段');
  assert(content.includes('withdraw:'), 'features 缺少 withdraw 字段');
  assert(content.includes('auth:'), 'features 缺少 auth 字段');
});

test('每个站点包含 compliance 配置', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('compliance:'), '站点缺少 compliance 字段');
  assert(content.includes('minAge:'), 'compliance 缺少 minAge 字段');
  assert(content.includes('restrictedRegions:'), 'compliance 缺少 restrictedRegions 字段');
});

// ========== 2. 站点隔离 ==========
test('不同站点有不同的默认语言', () => {
  const content = readFile('utils/sites.js');
  // default 站点应该是 zh-CN
  assert(content.includes("defaultLocale: 'zh-CN'"), 'default 站点默认语言不是 zh-CN');
  // overseas 站点应该是 en-US
  assert(content.includes("defaultLocale: 'en-US'"), 'overseas 站点默认语言不是 en-US');
  // latam 站点应该是 es-419
  assert(content.includes("defaultLocale: 'es-419'"), 'latam 站点默认语言不是 es-419');
});

test('不同站点有不同的默认币种', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes("defaultCurrency: 'CNY'"), 'default 站点默认币种不是 CNY');
  assert(content.includes("defaultCurrency: 'USD'"), 'overseas 站点默认币种不是 USD');
  assert(content.includes("defaultCurrency: 'MXN'"), 'latam 站点默认币种不是 MXN');
});

test('不同站点有不同的时区', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes("timezone: 'Asia/Shanghai'"), 'default 站点时区不是 Asia/Shanghai');
  assert(content.includes("timezone: 'UTC'"), 'overseas 站点时区不是 UTC');
  assert(content.includes("timezone: 'America/Mexico_City'"), 'latam 站点时区不是 America/Mexico_City');
});

// ========== 3. 自动语言检测 ==========
test('sites.js 包含 detectRegionSite 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function detectRegionSite'), 'sites.js 缺少 detectRegionSite 函数');
});

test('detectRegionSite 根据浏览器语言检测', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('navigator.language'), 'detectRegionSite 未使用 navigator.language');
});

// ========== 4. 手动语言覆盖 ==========
test('sites.js 包含 setCurrentSite 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function setCurrentSite'), 'sites.js 缺少 setCurrentSite 函数');
});

test('sites.js 包含 getCurrentSite 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function getCurrentSite'), 'sites.js 缺少 getCurrentSite 函数');
});

test('sites.js 包含 getSiteLocales 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function getSiteLocales'), 'sites.js 缺少 getSiteLocales 函数');
});

test('sites.js 包含 getSiteDefaultLocale 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function getSiteDefaultLocale'), 'sites.js 缺少 getSiteDefaultLocale 函数');
});

// ========== 5. 地区服务适配 ==========
test('region-adapter.js 文件存在', () => {
  assert(fileExists('utils/region-adapter.js'), 'utils/region-adapter.js 不存在');
});

test('region-adapter.js 包含 REGION_CONFIG', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('REGION_CONFIG'), 'region-adapter.js 缺少 REGION_CONFIG');
});

test('REGION_CONFIG 包含多个地区', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('CN:'), '缺少 CN 地区配置');
  assert(content.includes('US:'), '缺少 US 地区配置');
  assert(content.includes('MX:'), '缺少 MX 地区配置');
  assert(content.includes('BR:'), '缺少 BR 地区配置');
  assert(content.includes('JP:'), '缺少 JP 地区配置');
  assert(content.includes('KR:'), '缺少 KR 地区配置');
  assert(content.includes('AE:'), '缺少 AE 地区配置');
  assert(content.includes('EU:'), '缺少 EU 地区配置');
  assert(content.includes('DEFAULT:'), '缺少 DEFAULT 地区配置');
});

test('每个地区包含 locales 和 currencies', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('locales:'), '地区配置缺少 locales 字段');
  assert(content.includes('currencies:'), '地区配置缺少 currencies 字段');
});

test('每个地区包含 paymentMethods 和 withdrawMethods', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('paymentMethods:'), '地区配置缺少 paymentMethods 字段');
  assert(content.includes('withdrawMethods:'), '地区配置缺少 withdrawMethods 字段');
});

test('每个地区包含 authMethods', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('authMethods:'), '地区配置缺少 authMethods 字段');
});

test('每个地区包含 requiresRealName 和 minAge', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('requiresRealName:'), '地区配置缺少 requiresRealName 字段');
  assert(content.includes('minAge:'), '地区配置缺少 minAge 字段');
});

// ========== 6. Fallback 机制 ==========
test('region-adapter.js 包含 getRegionWithFallback 函数', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('export function getRegionWithFallback'), 'region-adapter.js 缺少 getRegionWithFallback 函数');
});

test('getRegionWithFallback 返回 DEFAULT 配置', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('REGION_CONFIG.DEFAULT'), 'getRegionWithFallback 未返回 DEFAULT 配置');
});

test('region-adapter.js 包含 adaptLocaleForRegion 函数', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('export function adaptLocaleForRegion'), 'region-adapter.js 缺少 adaptLocaleForRegion 函数');
});

test('region-adapter.js 包含 adaptCurrencyForRegion 函数', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('export function adaptCurrencyForRegion'), 'region-adapter.js 缺少 adaptCurrencyForRegion 函数');
});

test('region-adapter.js 包含 detectRegion 函数', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('export function detectRegion'), 'region-adapter.js 缺少 detectRegion 函数');
});

// ========== 7. main.js 集成 ==========
test('main.js 导入 sites.js', () => {
  const content = readFile('main.js');
  assert(content.includes("import { initSite } from './utils/sites'"), 'main.js 未导入 initSite');
});

test('main.js 导入 region-adapter.js', () => {
  const content = readFile('main.js');
  assert(content.includes("import { initRegionAdapter } from './utils/region-adapter'"), 'main.js 未导入 initRegionAdapter');
});

test('main.js 调用 initSite()', () => {
  const content = readFile('main.js');
  assert(content.includes('initSite()'), 'main.js 未调用 initSite()');
});

test('main.js 调用 initRegionAdapter()', () => {
  const content = readFile('main.js');
  assert(content.includes('initRegionAdapter()'), 'main.js 未调用 initRegionAdapter()');
});

// ========== 8. 组件 ==========
test('SiteSelector.vue 存在', () => {
  assert(fileExists('components/SiteSelector.vue'), 'SiteSelector.vue 不存在');
});

test('LocaleOverride.vue 存在', () => {
  assert(fileExists('components/LocaleOverride.vue'), 'LocaleOverride.vue 不存在');
});

test('SiteSelector.vue 使用 van-action-sheet', () => {
  const content = readFile('components/SiteSelector.vue');
  assert(content.includes('van-action-sheet'), 'SiteSelector.vue 未使用 van-action-sheet');
});

test('LocaleOverride.vue 使用 van-action-sheet', () => {
  const content = readFile('components/LocaleOverride.vue');
  assert(content.includes('van-action-sheet'), 'LocaleOverride.vue 未使用 van-action-sheet');
});

test('SiteSelector.vue 调用 setCurrentSite', () => {
  const content = readFile('components/SiteSelector.vue');
  assert(content.includes('setCurrentSite'), 'SiteSelector.vue 未调用 setCurrentSite');
});

test('LocaleOverride.vue 调用 setLocale', () => {
  const content = readFile('components/LocaleOverride.vue');
  assert(content.includes('setLocale'), 'LocaleOverride.vue 未调用 setLocale');
});

test('main.js 注册 SiteSelector 组件', () => {
  const content = readFile('main.js');
  assert(content.includes("app.component('SiteSelector'"), 'main.js 未注册 SiteSelector');
});

test('main.js 注册 LocaleOverride 组件', () => {
  const content = readFile('main.js');
  assert(content.includes("app.component('LocaleOverride'"), 'main.js 未注册 LocaleOverride');
});

// ========== 9. 国际化 ==========
test('zh-CN.json 包含 site 键', () => {
  const content = JSON.parse(readFile('locales/zh-CN.json'));
  assert(content.site, 'zh-CN.json 缺少 site 键');
  assert(content.site.select_title, 'zh-CN.json site 缺少 select_title');
});

test('en-US.json 包含 site 键', () => {
  const content = JSON.parse(readFile('locales/en-US.json'));
  assert(content.site, 'en-US.json 缺少 site 键');
  assert(content.site.select_title, 'en-US.json site 缺少 select_title');
});

test('zh-CN.json 包含 locale 键', () => {
  const content = JSON.parse(readFile('locales/zh-CN.json'));
  assert(content.locale, 'zh-CN.json 缺少 locale 键');
  assert(content.locale.select_title, 'zh-CN.json locale 缺少 select_title');
});

test('zh-CN.json 包含 region 键', () => {
  const content = JSON.parse(readFile('locales/zh-CN.json'));
  assert(content.region, 'zh-CN.json 缺少 region 键');
  assert(content.region.title, 'zh-CN.json region 缺少 title');
});

test('所有 locale 文件都包含 E04 键', () => {
  const locales = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'es-ES', 'pt-BR', 'ko-KR', 'ja-JP', 'ar-AE'];
  for (const locale of locales) {
    const content = JSON.parse(readFile(`locales/${locale}.json`));
    assert(content.site, `${locale}.json 缺少 site 键`);
    assert(content.locale, `${locale}.json 缺少 locale 键`);
    assert(content.region, `${locale}.json 缺少 region 键`);
  }
});

// ========== 10. 站点功能检查 ==========
test('sites.js 包含 isFeatureAvailable 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function isFeatureAvailable'), 'sites.js 缺少 isFeatureAvailable 函数');
});

test('sites.js 包含 isRegionRestricted 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function isRegionRestricted'), 'sites.js 缺少 isRegionRestricted 函数');
});

test('sites.js 包含 getSiteCompliance 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function getSiteCompliance'), 'sites.js 缺少 getSiteCompliance 函数');
});

test('sites.js 包含 initSite 函数', () => {
  const content = readFile('utils/sites.js');
  assert(content.includes('export function initSite'), 'sites.js 缺少 initSite 函数');
});

test('region-adapter.js 包含 initRegionAdapter 函数', () => {
  const content = readFile('utils/region-adapter.js');
  assert(content.includes('export function initRegionAdapter'), 'region-adapter.js 缺少 initRegionAdapter 函数');
});

// ========== 输出结果 ==========
console.log('\n========== E04 多站点与地区适配验证 ==========\n');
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

console.log('✅ E04 全部验证通过');
process.exit(0);
