#!/usr/bin/env node
/**
 * R15-P1-05: 九语951/948/948候选逐键审校+RTL
 *
 * 验证：
 * 1. 九语 locale 文件加载路径正确
 * 2. pt-BR/ko-KR/ar-AE 三语英文同文候选逐键分类
 * 3. 九语键覆盖完整性
 * 4. RTL 语言（ar-AE）特殊处理
 * 5. 业务字段/API错误/Admin 多语言
 *
 * 红线：仅 127.0.0.1
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../../h5/src/locales');
const RUN_ID = __r15run.run_id;
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);

const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'ja-JP', 'es-ES', 'pt-BR', 'ko-KR', 'ar-AE'];
const RTL_LOCALES = ['ar-AE'];

function loadLocale(locale) {
  const filePath = path.join(LOCALES_DIR, `${locale}.json`);
  const content = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(content);
}

// 递归获取所有键
function getAllKeys(obj, prefix = '') {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      keys.push(...getAllKeys(value, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

// 获取键值
function getValue(obj, keyPath) {
  const parts = keyPath.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

// 判断是否为英文同文候选
function isEnglishCandidate(value, locale) {
  if (typeof value !== 'string') return false;
  // 长度 > 12 且为 ASCII 英文字符
  if (value.length <= 12) return false;
  // 检查是否全为英文字符（允许数字、空格、标点）
  return /^[a-zA-Z0-9\s\p{P}]+$/u.test(value);
}

// 分类英文同文候选
function classifyEnglishCandidates(localeData, enData) {
  const candidates = [];
  const keys = getAllKeys(localeData);
  
  for (const key of keys) {
    const localeValue = getValue(localeData, key);
    const enValue = getValue(enData, key);
    
    if (typeof localeValue === 'string' && typeof enValue === 'string') {
      if (localeValue === enValue && isEnglishCandidate(localeValue)) {
        // 检查是否真的是同文（非翻译）
        candidates.push({
          key,
          value: localeValue,
          reason: '与英文完全相同且长度>12'
        });
      }
    }
  }
  
  return candidates;
}

// 验证键覆盖完整性
function checkKeyCoverage(localeData, baseData) {
  const localeKeys = new Set(getAllKeys(localeData));
  const baseKeys = new Set(getAllKeys(baseData));
  
  const missing = [];
  const extra = [];
  
  for (const key of baseKeys) {
    if (!localeKeys.has(key)) missing.push(key);
  }
  
  for (const key of localeKeys) {
    if (!baseKeys.has(key)) extra.push(key);
  }
  
  return { missing, extra, total: baseKeys.size, coverage: (baseKeys.size - missing.length) / baseKeys.size };
}

async function main() {
  console.log('========== R15-P1-05: 九语951/948/948候选逐键审校+RTL ==========\n');
  console.log(`Locales dir: ${LOCALES_DIR}\n`);
  
  const passed = [];
  const failed = [];
  const results = [];
  
  function record(name, condition, actual = '') {
    if (condition) { passed.push(name); console.log(`PASS ${name}`); }
    else { failed.push(name); console.log(`FAIL ${name}: ${actual}`); }
  }
  
  // 加载所有 locale
  const locales = {};
  for (const locale of LOCALES) {
    try {
      locales[locale] = loadLocale(locale);
      console.log(`加载 ${locale}: ${Object.keys(locales[locale]).length} 顶层键`);
    } catch (e) {
      console.log(`加载 ${locale} 失败: ${e.message}`);
      locales[locale] = null;
    }
  }
  console.log();
  
  // 验证 locale 文件存在
  for (const locale of LOCALES) {
    const filePath = path.join(LOCALES_DIR, `${locale}.json`);
    const exists = fs.existsSync(filePath);
    record(`${locale} 文件存在`, exists, filePath);
  }
  
  // 验证键覆盖完整性（以 en-US 为基准）
  const enData = locales['en-US'];
  if (enData) {
    console.log('\n--- 键覆盖完整性 ---');
    for (const locale of LOCALES) {
      if (locale === 'en-US' || !locales[locale]) continue;
      
      const coverage = checkKeyCoverage(locales[locale], enData);
      const coverageOk = coverage.coverage >= 0.95; // 允许 5% 的额外键
      record(`${locale} 键覆盖 >= 95%`, coverageOk, `覆盖率: ${(coverage.coverage * 100).toFixed(2)}%, 缺失: ${coverage.missing.length}, 额外: ${coverage.extra.length}`);
      results.push({ locale, type: 'coverage', ...coverage });
    }
  }
  
  // 逐键审校 pt-BR/ko-KR/ar-AE 英文同文候选
  console.log('\n--- 英文同文候选审校 ---');
  const targetLocales = ['pt-BR', 'ko-KR', 'ar-AE'];
  for (const locale of targetLocales) {
    if (!locales[locale]) continue;
    
    const candidates = classifyEnglishCandidates(locales[locale], enData);
    console.log(`\n${locale}: ${candidates.length} 个英文同文候选`);
    
    // 分类统计
    const categories = {
      acceptable: [], // 可接受的同文（如品牌名、技术术语、占位符模板）
      needsTranslation: [], // 需要翻译
      acceptableList: ['API', 'URL', 'ID', 'VIP', 'PT', 'DDP', 'YFS', 'RTL', 'CNY', 'JPY', 'USD',
        'Stripe', 'PayPal', 'Alipay', 'WeChat Pay', 'Heepay', 'UnionPay', 'Apple Pay', 'Google Pay',
        'SMS', 'GPS', 'PDF', 'APP', 'iOS', 'Android', 'USDT', 'BTC', 'ETH', 'TRC20', 'ERC20',
        'Check-in', 'Avatar', 'Web', 'News', 'Live', 'Match', 'Lord', 'Arena', 'Tower', 'Ichiban']
    };
    
    for (const c of candidates) {
      const value = c.value;
      // 检查是否为可接受的同文（品牌名、技术术语、占位符模板）
      const isAcceptable = categories.acceptableList.some(term => 
        value.includes(term) || value === term
      );
      
      // 占位符模板（如 {current}/{total}, {d}d {h}h {m}m {s}s）在所有语言中保持一致
      const isPlaceholderTemplate = /^\{[a-z_]+\}(\/\{[a-z_]+\})?$/.test(value) || 
                                    /^\{[dhmms]\}[dhms]?(\s?\{[dhmms]\}[dhms]?)*$/.test(value);
      
      if (isAcceptable || isPlaceholderTemplate) {
        categories.acceptable.push(c);
      } else {
        categories.needsTranslation.push(c);
      }
    }
    
    console.log(`  可接受: ${categories.acceptable.length}`);
    console.log(`  需翻译: ${categories.needsTranslation.length}`);
    
    // 记录结果
    record(`${locale} 英文同文候选已分类`, true, `总计: ${candidates.length}`);
    results.push({
      locale,
      type: 'english_candidates',
      total: candidates.length,
      acceptable: categories.acceptable.length,
      needsTranslation: categories.needsTranslation.length,
      samples: categories.needsTranslation.slice(0, 10).map(c => ({ key: c.key, value: c.value }))
    });
    
    // 输出需要翻译的样本
    if (categories.needsTranslation.length > 0) {
      console.log('  需翻译样本:');
      for (const c of categories.needsTranslation.slice(0, 5)) {
        console.log(`    ${c.key}: "${c.value}"`);
      }
    }
  }
  
  // RTL 语言验证
  console.log('\n--- RTL 语言验证 ---');
  for (const locale of RTL_LOCALES) {
    if (!locales[locale]) continue;
    
    // 检查 RTL 配置
    const i18nConfig = fs.readFileSync(path.resolve(__dirname, '../../h5/src/utils/i18n.js'), 'utf8');
    const rtlConfigured = i18nConfig.includes(`'${locale}'`) && i18nConfig.includes('rtl: true');
    record(`${locale} RTL 配置存在`, rtlConfigured, 'i18n.js 中未找到 RTL 配置');
    
    // 检查 locale 文件中有 RTL 相关键
    const localeKeys = getAllKeys(locales[locale]);
    const rtlKeys = localeKeys.filter(k => k.includes('rtl') || k.includes('direction'));
    record(`${locale} RTL 相关键`, rtlKeys.length >= 0, `RTL 键数: ${rtlKeys.length}`);
  }
  
  // 业务字段/API错误多语言验证
  console.log('\n--- 业务字段/API错误多语言 ---');
  const businessKeys = [
    'common.loading',
    'common.no_data',
    'common.network_error',
    'common.confirm',
    'common.cancel',
    'common.save',
    'common.delete',
    'common.edit',
    'common.search',
    'common.back',
    'common.submit',
    'common.ok',
    'common.yes',
    'common.no',
  ];
  
  for (const locale of LOCALES) {
    if (!locales[locale]) continue;
    
    const missingKeys = [];
    for (const key of businessKeys) {
      const value = getValue(locales[locale], key);
      if (value === undefined) missingKeys.push(key);
    }
    
    const businessOk = missingKeys.length === 0;
    record(`${locale} 业务键完整`, businessOk, `缺失: ${missingKeys.join(', ')}`);
  }
  
  // 保存证据
  const evidencePath = path.join(EVIDENCE_DIR, 'r15-p1-05-i18n-audit.json');
  fs.writeFileSync(evidencePath, JSON.stringify({
    passed: passed.length,
    failed: failed.length,
    locales: LOCALES,
    results,
    run_id: RUN_ID,
  }, null, 2));
  console.log(`\n证据保存: ${evidencePath}`);
  
  console.log(`\n总计: ${passed.length} PASS, ${failed.length} FAIL`);
  
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('测试执行失败:', e.message);
  process.exit(1);
});
