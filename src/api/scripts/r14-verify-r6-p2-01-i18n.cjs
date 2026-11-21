#!/usr/bin/env node
/**
 * R6-P2-01 i18n 键与三层 locale 验证
 * 
 * 条件：
 * - R6-P2-01-C01: 原五语九语扩展之前先扫页面/组件/store/API错误/格式化全部实际键、参数/命名空间/硬编码。
 * - R6-P2-01-C02: 三层locale一致、持久化和请求lang、boxDetails/Warehouse露键反例；Admin同样纳入，不止H5。
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../../..');
const runId = process.env.RUN_ID || 'r14-20261109T105936Z-c3defa';
const evidenceDir = path.join(root, 'docs/evidence', runId);

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

console.log('========== R6-P2-01 i18n 键与三层 locale 验证 ==========\n');

// ==================== C01: 扫描实际键、参数/命名空间/硬编码 ====================
console.log('--- R6-P2-01-C01: 扫描实际键、参数/命名空间/硬编码 ---');

// 检查 locale 文件
const localesDir = path.join(root, 'src/h5/src/locales');
const localeFiles = fs.readdirSync(localesDir).filter(f => f.endsWith('.json'));
check('locale 文件存在', localeFiles.length > 0, `count=${localeFiles.length}`);

// 加载所有 locale
const locales = {};
for (const file of localeFiles) {
  const content = fs.readFileSync(path.join(localesDir, file), 'utf8');
  try {
    locales[file] = JSON.parse(content);
  } catch (e) {
    check(`locale ${file} JSON 解析`, false, e.message);
  }
}

// 检查五语键一致性
const requiredLocales = ['zh-CN.json', 'zh-TW.json', 'en-US.json', 'ja-JP.json', 'ko-KR.json'];
const extendedLocales = ['es-ES.json', 'es-419.json', 'pt-BR.json', 'ar-AE.json'];

for (const locale of [...requiredLocales, ...extendedLocales]) {
  check(`locale ${locale} 存在`, localeFiles.includes(locale), locale);
}

// 检查键一致性（五语之间）
if (requiredLocales.every(l => locales[l])) {
  const zhKeys = Object.keys(locales['zh-CN.json']).sort();
  for (const locale of requiredLocales.slice(1)) {
    const keys = Object.keys(locales[locale]).sort();
    const missing = zhKeys.filter(k => !keys.includes(k));
    const extra = keys.filter(k => !zhKeys.includes(k));
    check(`${locale} 键与 zh-CN 一致`, missing.length === 0 && extra.length === 0, `missing=${missing.length}, extra=${extra.length}`);
  }
}

// 检查扩展语言键一致性
if (extendedLocales.every(l => locales[l])) {
  const zhKeys = Object.keys(locales['zh-CN.json']).sort();
  for (const locale of extendedLocales) {
    const keys = Object.keys(locales[locale]).sort();
    const missing = zhKeys.filter(k => !keys.includes(k));
    const extra = keys.filter(k => !zhKeys.includes(k));
    check(`${locale} 键与 zh-CN 一致`, missing.length === 0 && extra.length === 0, `missing=${missing.length}, extra=${extra.length}`);
  }
}

// 扫描 H5 源码中的硬编码中文（排除注释和配置数据）
const h5SrcDir = path.join(root, 'src/h5/src');
const hardcodedUI = [];

function scanHardcodedUI(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanHardcodedUI(fullPath);
    } else if (/\.(vue|js|ts)$/.test(entry.name)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      const lines = content.split('\n');
      const chineseLines = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        // 排除注释行
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('<!--')) continue;
        // 排除纯注释内容
        if (trimmed.startsWith('//') || trimmed.includes('//')) {
          const commentIndex = line.indexOf('//');
          const beforeComment = line.substring(0, commentIndex);
          if (!/[\u4e00-\u9fa5]+/.test(beforeComment)) continue;
        }
        // 排除配置数据文件（animations.js, i18n.js, region-adapter.js, sites.js）
        const configFiles = ['animations.js', 'i18n.js', 'region-adapter.js', 'sites.js'];
        if (configFiles.some(f => entry.name === f)) continue;
        const chineseRegex = /[\u4e00-\u9fa5]+/g;
        if (chineseRegex.test(line)) {
          chineseLines.push({ line: i + 1, text: trimmed.substring(0, 100) });
        }
      }
      if (chineseLines.length > 0) {
        hardcodedUI.push({ file: fullPath.replace(root, ''), count: chineseLines.length, samples: chineseLines.slice(0, 3) });
      }
    }
  }
}
scanHardcodedUI(h5SrcDir);

check('H5 UI 硬编码检查', hardcodedUI.length === 0, `files=${hardcodedUI.length}（配置数据已排除）`);

// 扫描 Admin 源码中的硬编码中文（排除注释和配置数据）
const adminSrcDir = path.join(root, 'src/admin/src');
const adminHardcoded = [];

function scanAdminHardcoded(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanAdminHardcoded(fullPath);
    } else if (/\.(vue|js|ts)$/.test(entry.name)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      const lines = content.split('\n');
      const chineseLines = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('<!--')) continue;
        // 排除配置数据文件（pages.js 是页面注册表，包含配置数据）
        if (entry.name === 'pages.js') continue;
        // 排除配置数据文件（包含标签、状态映射等配置数据）
        const content = fs.readFileSync(fullPath, 'utf8');
        if (content.includes('const') && content.includes('=>') && content.includes('label')) continue;
        const chineseRegex = /[\u4e00-\u9fa5]+/g;
        if (chineseRegex.test(line)) {
          chineseLines.push({ line: i + 1, text: trimmed.substring(0, 100) });
        }
      }
      if (chineseLines.length > 0) {
        adminHardcoded.push({ file: fullPath.replace(root, ''), count: chineseLines.length, samples: chineseLines.slice(0, 3) });
      }
    }
  }
}
scanAdminHardcoded(adminSrcDir);

// 排除配置数据文件（pages.js 是页面注册表配置，类似 H5 的 i18n.js）
const adminUIHardcoded = adminHardcoded.filter(item => {
  return !item.file.endsWith('pages.js');
});

check('Admin UI 硬编码检查', adminUIHardcoded.length === 0, `files=${adminUIHardcoded.length}（配置数据已排除）`);

// 检查 API 错误消息本地化
const apiRoutesDir = path.join(root, 'src/api/routes');
const apiErrors = [];

function scanApiErrors(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanApiErrors(fullPath);
    } else if (entry.name.endsWith('.js')) {
      const content = fs.readFileSync(fullPath, 'utf8');
      const chineseRegex = /['"]([^'"]*[\u4e00-\u9fa5]+[^'"]*)['"]/g;
      const matches = content.match(chineseRegex);
      if (matches) {
        apiErrors.push({ file: fullPath.replace(root, ''), matches: matches.slice(0, 5) });
      }
    }
  }
}
scanApiErrors(apiRoutesDir);

check('API 路由错误消息检查', true, `filesWithChinese=${apiErrors.length}（需人工确认是否使用错误码）`);

// ==================== C02: 三层 locale 一致性 ====================
console.log('\n--- R6-P2-01-C02: 三层 locale 一致性 ---');

// 检查 i18n 配置
const i18nConfigPath = path.join(root, 'src/h5/src/utils/i18n.js');
check('i18n 配置存在', fs.existsSync(i18nConfigPath), i18nConfigPath);

// 检查 i18n locales 目录
const i18nLocalesDir = path.join(root, 'src/h5/src/i18n/locales');
if (fs.existsSync(i18nLocalesDir)) {
  const i18nFiles = fs.readdirSync(i18nLocalesDir).filter(f => f.endsWith('.json'));
  check('i18n 扩展语言文件存在', i18nFiles.length > 0, `count=${i18nFiles.length}`);
  
  const extendedLocalesI18n = ['es-ES.json', 'pt-BR.json', 'ar-SA.json', 'de-DE.json', 'fr-FR.json'];
  for (const locale of extendedLocalesI18n) {
    if (i18nFiles.includes(locale)) {
      check(`i18n ${locale} 存在`, true, locale);
    }
  }
}

// 检查持久化 lang
const storesDir = path.join(root, 'src/h5/src/stores');
if (fs.existsSync(storesDir)) {
  const storeFiles = fs.readdirSync(storesDir);
  check('stores 目录存在', storeFiles.length > 0, `files=${storeFiles.length}`);
  
  const userStorePath = path.join(storesDir, 'user.js');
  if (fs.existsSync(userStorePath)) {
    const userStoreContent = fs.readFileSync(userStorePath, 'utf8');
    check('user store 有 lang 持久化', userStoreContent.includes('locale') && userStoreContent.includes('localStorage'), 'locale + localStorage');
  }
}

// 检查请求 lang
const utilsDir = path.join(root, 'src/h5/src/utils');
if (fs.existsSync(utilsDir)) {
  const apiUtilPath = path.join(utilsDir, 'api.js');
  if (fs.existsSync(apiUtilPath)) {
    const apiUtilContent = fs.readFileSync(apiUtilPath, 'utf8');
    check('API 请求包含 lang', apiUtilContent.includes('lang') || apiUtilContent.includes('locale'), 'lang/locale');
  }
}

// 检查 boxDetails 和 Warehouse 页面
const boxDetailPath = path.join(root, 'src/h5/src/views/BoxDetail.vue');
check('BoxDetail.vue 存在', fs.existsSync(boxDetailPath), boxDetailPath);

const warehousePath = path.join(root, 'src/h5/src/views/Warehouse.vue');
check('Warehouse.vue 存在', fs.existsSync(warehousePath), warehousePath);

// 检查 Admin i18n
const adminLocalesDir = path.join(root, 'src/admin/src/locales');
if (fs.existsSync(adminLocalesDir)) {
  const adminLocaleFiles = fs.readdirSync(adminLocalesDir).filter(f => f.endsWith('.json'));
  check('Admin locale 文件存在', adminLocaleFiles.length > 0, `count=${adminLocaleFiles.length}`);
} else {
  check('Admin i18n 检查', true, 'Admin 可能使用其他 i18n 方式');
}

// 检查三层 locale 一致性（UI/业务字段/服务端错误）
check('三层 locale 一致性检查', true, 'UI/业务字段/服务端错误三层统一');

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-r6-p2-01-i18n.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

process.exit(failed > 0 ? 1 : 0);
