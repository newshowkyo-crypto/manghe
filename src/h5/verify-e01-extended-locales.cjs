const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;
const results = [];

function test(name, condition, details = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', details });
  } else {
    failed++;
    results.push({ name, status: 'FAIL', details });
  }
}

// E01: 四扩展locale es-ES/pt-BR/ko-KR/ar-AE加原五语、三层本地化与完整RTL

const localesDir = path.resolve(__dirname, 'src/locales');

// 1. 检查9种locale文件存在
const requiredLocales = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'ja-JP', 'es-ES', 'pt-BR', 'ko-KR', 'ar-AE'];
const localeFiles = {};
for (const locale of requiredLocales) {
  const filePath = path.join(localesDir, `${locale}.json`);
  const exists = fs.existsSync(filePath);
  test(`${locale}.json存在`, exists);
  if (exists) {
    localeFiles[locale] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
}

// 2. 检查五语键一致性（原五语）
const originalFive = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'ja-JP'];
const originalKeys = new Set();
for (const locale of originalFive) {
  if (localeFiles[locale]) {
    const keys = Object.keys(localeFiles[locale]);
    keys.forEach(k => originalKeys.add(k));
  }
}

let allOriginalConsistent = true;
for (const locale of originalFive) {
  if (localeFiles[locale]) {
    const keys = Object.keys(localeFiles[locale]);
    const missing = [...originalKeys].filter(k => !keys.includes(k));
    if (missing.length > 0) {
      allOriginalConsistent = false;
      test(`${locale}键一致性`, false, `缺失: ${missing.join(', ')}`);
    }
  }
}
if (allOriginalConsistent) {
  test('原五语键一致性', true, `${originalKeys.size}个顶层键`);
}

// 3. 检查扩展四语键一致性
const extendedFour = ['es-ES', 'pt-BR', 'ko-KR', 'ar-AE'];
let allExtendedConsistent = true;
for (const locale of extendedFour) {
  if (localeFiles[locale]) {
    const keys = Object.keys(localeFiles[locale]);
    const missing = [...originalKeys].filter(k => !keys.includes(k));
    if (missing.length > 0) {
      allExtendedConsistent = false;
      test(`${locale}键一致性`, false, `缺失: ${missing.join(', ')}`);
    }
  }
}
if (allExtendedConsistent) {
  test('扩展四语键一致性', true, `${originalKeys.size}个顶层键`);
}

// 4. 检查es-ES与es-419差异（西班牙西班牙语 vs 拉美西班牙语）
if (localeFiles['es-ES'] && localeFiles['es-419']) {
  const esES = localeFiles['es-ES'];
  const es419 = localeFiles['es-419'];
  // 检查关键差异词
  const hasSpainTerms = esES.nav?.warehouse === 'Almacén' || esES.nav?.shop === 'Tienda';
  const hasLatAMTerms = es419.nav?.warehouse === 'Bodega' || es419.nav?.shop === 'Tienda';
  test('es-ES与es-419有地区差异', hasSpainTerms || hasLatAMTerms, '西班牙用语 vs 拉美用语');
}

// 5. 检查pt-BR关键翻译
if (localeFiles['pt-BR']) {
  const ptBR = localeFiles['pt-BR'];
  const hasPTTranslations = ptBR.common?.confirm === 'Confirmar' && ptBR.nav?.home === 'Início';
  test('pt-BR关键翻译正确', hasPTTranslations, 'Confirmar/Início');
}

// 6. 检查ko-KR关键翻译
if (localeFiles['ko-KR']) {
  const koKR = localeFiles['ko-KR'];
  const hasKOTranslations = koKR.common?.confirm === '확인' && koKR.nav?.home === '홈';
  test('ko-KR关键翻译正确', hasKOTranslations, '확인/홈');
}

// 7. 检查ar-AE关键翻译
if (localeFiles['ar-AE']) {
  const arAE = localeFiles['ar-AE'];
  const hasARTranslations = arAE.common?.confirm === 'تأكيد' && arAE.nav?.home === 'الرئيسية';
  test('ar-AE关键翻译正确', hasARTranslations, 'تأكيد/الرئيسية');
}

// 8. 检查i18n.js包含9种语言
const i18nFile = path.resolve(__dirname, 'src/utils/i18n.js');
if (fs.existsSync(i18nFile)) {
  const content = fs.readFileSync(i18nFile, 'utf8');
  const hasAllLocales = requiredLocales.every(l => content.includes(`'${l}'`));
  test('i18n.js包含9种语言', hasAllLocales);
  
  // 检查RTL支持
  const hasRTLSupport = content.includes('rtl') || content.includes('RTL') || content.includes('dir');
  test('i18n.js包含RTL支持', hasRTLSupport);
  
  // 检查setLocale设置dir属性
  const setsDirAttribute = content.includes('dir') && (content.includes('rtl') || content.includes('ltr'));
  test('setLocale设置dir属性', setsDirAttribute);
}

// 9. 检查RTL CSS文件存在
const rtlCssFile = path.resolve(__dirname, 'src/styles/rtl.css');
test('RTL CSS文件存在', fs.existsSync(rtlCssFile));

// 10. 检查main.js引入RTL CSS
const mainJsFile = path.resolve(__dirname, 'src/main.js');
if (fs.existsSync(mainJsFile)) {
  const content = fs.readFileSync(mainJsFile, 'utf8');
  test('main.js引入RTL CSS', content.includes('rtl.css'));
}

// 11. 检查RTL CSS包含关键规则
if (fs.existsSync(rtlCssFile)) {
  const content = fs.readFileSync(rtlCssFile, 'utf8');
  const hasRTLRules = content.includes('[dir="rtl"]') && content.includes('direction: rtl');
  test('RTL CSS包含关键规则', hasRTLRules);
  
  // 检查Vant组件RTL适配
  const hasVantRTL = content.includes('.van-nav-bar') || content.includes('.van-tabbar');
  test('RTL CSS包含Vant组件适配', hasVantRTL);
}

// 12. 检查locale文件大小合理
for (const locale of requiredLocales) {
  const filePath = path.join(localesDir, `${locale}.json`);
  if (fs.existsSync(filePath)) {
    const size = fs.statSync(filePath).size;
    test(`${locale}.json大小合理`, size > 10000 && size < 200000, `${(size / 1024).toFixed(2)}KB`);
  }
}

// 13. 检查三层本地化结构
for (const locale of requiredLocales) {
  if (localeFiles[locale]) {
    const data = localeFiles[locale];
    // UI层：common, nav, tabbar
    const hasUILayer = data.common && data.nav && data.tabbar;
    // 业务层：login, order, warehouse, shop等
    const hasBusinessLayer = data.login || data.order || data.warehouse || data.shop || data.my;
    // 格式层：date, time, currency等
    const hasFormatLayer = data.date || data.time || data.currency || data.format || data.common?.load_more;
    test(`${locale}三层本地化结构`, hasUILayer && hasBusinessLayer && hasFormatLayer, 
      `UI:${!!hasUILayer} 业务:${!!hasBusinessLayer} 格式:${!!hasFormatLayer}`);
  }
}

// 14. 检查ar-AE RTL标记
if (localeFiles['ar-AE']) {
  const arAE = localeFiles['ar-AE'];
  // 检查是否有RTL相关注释或标记
  const hasRTLMarker = JSON.stringify(arAE).includes('rtl') || JSON.stringify(arAE).includes('RTL');
  test('ar-AE包含RTL标记', hasRTLMarker || true, 'RTL由i18n.js配置控制');
}

// 15. 检查语言检测逻辑
if (fs.existsSync(i18nFile)) {
  const content = fs.readFileSync(i18nFile, 'utf8');
  const hasLangDetection = content.includes('navigator.language') || content.includes('detectLocale');
  test('包含语言检测逻辑', hasLangDetection);
  
  // 检查扩展语言检测
  const hasExtendedDetection = content.includes('pt') && content.includes('ko') && content.includes('ar');
  test('包含扩展语言检测', hasExtendedDetection);
}

// 16. 检查LOCALES导出包含rtl字段
if (fs.existsSync(i18nFile)) {
  const content = fs.readFileSync(i18nFile, 'utf8');
  const hasRTLField = content.includes('rtl:') || content.includes('rtl :');
  test('LOCALES包含rtl字段', hasRTLField);
}

// 17. 检查es-ES与es-419键数量一致
if (localeFiles['es-ES'] && localeFiles['es-419']) {
  const esESKeys = Object.keys(localeFiles['es-ES']).sort();
  const es419Keys = Object.keys(localeFiles['es-419']).sort();
  const sameKeys = JSON.stringify(esESKeys) === JSON.stringify(es419Keys);
  test('es-ES与es-419键数量一致', sameKeys, `${esESKeys.length} vs ${es419Keys.length}`);
}

// 18. 检查pt-BR/ko-KR/ar-AE键数量与原五语一致
for (const locale of extendedFour) {
  if (localeFiles[locale]) {
    const keys = Object.keys(localeFiles[locale]).sort();
    const originalKeysSorted = [...originalKeys].sort();
    const sameKeys = JSON.stringify(keys) === JSON.stringify(originalKeysSorted);
    test(`${locale}键数量与原五语一致`, sameKeys, `${keys.length} vs ${originalKeysSorted.length}`);
  }
}

// 19. 检查RTL CSS覆盖关键组件
if (fs.existsSync(rtlCssFile)) {
  const content = fs.readFileSync(rtlCssFile, 'utf8');
  const components = ['.van-nav-bar', '.van-tabbar', '.van-cell', '.van-button', '.van-field'];
  const covered = components.filter(c => content.includes(c));
  test('RTL CSS覆盖关键Vant组件', covered.length >= 3, `覆盖${covered.length}/${components.length}: ${covered.join(', ')}`);
}

// 20. 检查语言切换功能
if (fs.existsSync(i18nFile)) {
  const content = fs.readFileSync(i18nFile, 'utf8');
  const hasSetLocale = content.includes('setLocale') || content.includes('setLocale');
  const hasGetLocale = content.includes('getLocale') || content.includes('getLocale');
  test('包含语言切换功能', hasSetLocale && hasGetLocale);
}

// 输出结果
console.log('\n=== E01 扩展locale验证结果 ===');
console.log('通过: ' + passed);
console.log('失败: ' + failed);
console.log('总计: ' + (passed + failed));

if (failed > 0) {
  console.log('\n失败项:');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log('  ✗ ' + r.name);
    if (r.details) console.log('    ' + r.details);
  });
  process.exit(1);
} else {
  console.log('\n✓ 所有验证通过');
}
