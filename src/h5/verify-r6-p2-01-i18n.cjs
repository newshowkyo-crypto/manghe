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

// 1. 检查locale文件存在且格式正确
const locales = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'ja-JP'];
const localeData = {};

for (const locale of locales) {
  const filePath = path.resolve(__dirname, 'src/locales/' + locale + '.json');
  test(`${locale}.json 存在`, fs.existsSync(filePath));
  
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    localeData[locale] = data;
    test(`${locale}.json 格式正确`, true);
  } catch (e) {
    test(`${locale}.json 格式正确`, false, e.message);
  }
}

// 2. 检查所有locale的键一致性
const zhCN = localeData['zh-CN'];
const zhCNKeys = new Set();
function collectKeys(obj, prefix) {
  for (const k in obj) {
    const fullKey = prefix ? prefix + '.' + k : k;
    if (typeof obj[k] === 'object' && obj[k] !== null) {
      collectKeys(obj[k], fullKey);
    } else {
      zhCNKeys.add(fullKey);
    }
  }
}
collectKeys(zhCN, '');

for (const locale of locales.slice(1)) {
  const data = localeData[locale];
  const localeKeys = new Set();
  function collectLocaleKeys(obj, prefix) {
    for (const k in obj) {
      const fullKey = prefix ? prefix + '.' + k : k;
      if (typeof obj[k] === 'object' && obj[k] !== null) {
        collectLocaleKeys(obj[k], fullKey);
      } else {
        localeKeys.add(fullKey);
      }
    }
  }
  collectLocaleKeys(data, '');
  
  const missing = [...zhCNKeys].filter(k => !localeKeys.has(k));
  test(`${locale} 键与 zh-CN 一致`, missing.length === 0, missing.length > 0 ? '缺失: ' + missing.slice(0, 5).join(', ') : '');
}

// 3. 检查H5源码中使用的i18n键都有定义
function getFiles(dir, exts) {
  const results = [];
  for (const f of fs.readdirSync(dir)) {
    const fp = path.join(dir, f);
    const stat = fs.statSync(fp);
    if (stat.isDirectory()) {
      results.push(...getFiles(fp, exts));
    } else if (exts.some(e => f.endsWith(e))) {
      results.push(fp);
    }
  }
  return results;
}

const h5SrcDir = path.resolve(__dirname, 'src');
const files = getFiles(h5SrcDir, ['.vue', '.js']);
const usedKeys = new Set();

// 排除的非i18n键（事件名、方法名等）
const excludedKeys = new Set(['click', 'input', 'change', 'focus', 'blur', 'submit', 'reset', 'scroll', 'touchstart', 'touchmove', 'touchend', 'tap', 'longpress']);

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  // 匹配 $t('key') 或 t('key')（避免匹配 component('xxx') 等）
  const regex = /(?:\$t|(?<![a-zA-Z0-9_])t)\(['"]([a-zA-Z0-9_.]+)['"]/g;
  let m;
  while ((m = regex.exec(content)) !== null) {
    if (!excludedKeys.has(m[1])) {
      usedKeys.add(m[1]);
    }
  }
}

const undefinedKeys = [...usedKeys].filter(k => !zhCNKeys.has(k));
test('H5使用的i18n键都有定义', undefinedKeys.length === 0, undefinedKeys.length > 0 ? '未定义: ' + undefinedKeys.slice(0, 10).join(', ') : '使用' + usedKeys.size + '个键');

// 4. 检查BoxDetail.vue和Warehouse.vue的键使用
const bdVue = fs.readFileSync(path.resolve(__dirname, 'src/views/BoxDetail.vue'), 'utf8');
const whVue = fs.readFileSync(path.resolve(__dirname, 'src/views/Warehouse.vue'), 'utf8');

// BoxDetail键
const bdKeys = ['boxDetails.title', 'boxDetails.no_desc', 'boxDetails.on_sale', 'boxDetails.off_sale', 
                'boxDetails.stock', 'boxDetails.stock_infinite', 'boxDetails.prize_pool', 
                'boxDetails.rate', 'boxDetails.view_snapshot', 'boxDetails.draw_now'];
for (const key of bdKeys) {
  const parts = key.split('.');
  const val = zhCN[parts[0]]?.[parts[1]];
  test(`BoxDetail使用 ${key} 已定义`, val !== undefined);
}

// Warehouse键
const whKeys = ['Warehouse.status_in_stock', 'Warehouse.status_exchanged', 'Warehouse.status_shipped',
                'Warehouse.status_received', 'Warehouse.status_unknown', 'Warehouse.load_failed',
                'Warehouse.exchange_success_template', 'Warehouse.exchange_failed', 'Warehouse.no_address',
                'Warehouse.select_address', 'Warehouse.deliver_applied', 'Warehouse.deliver_failed',
                'Warehouse.receipt_confirmed', 'Warehouse.receipt_failed', 'Warehouse.to_safe_box_success',
                'Warehouse.out_safe_box_success', 'Warehouse.safe_box_failed', 'Warehouse.target_user_required',
                'Warehouse.transfer_success', 'Warehouse.transfer_failed'];
for (const key of whKeys) {
  const parts = key.split('.');
  const val = zhCN[parts[0]]?.[parts[1]];
  test(`Warehouse使用 ${key} 已定义`, val !== undefined);
}

// 5. 检查无硬编码中文
let hardcodedCount = 0;
for (const file of getFiles(path.resolve(__dirname, 'src/views'), ['.vue'])) {
  const content = fs.readFileSync(file, 'utf8');
  const templateMatch = content.match(/<template>([\s\S]*?)<\/template>/);
  if (!templateMatch) continue;
  const template = templateMatch[1];
  const noComments = template.replace(/<!--[\s\S]*?-->/g, '');
  const chineseRegex = /[\u4e00-\u9fa5]+/g;
  const matches = noComments.match(chineseRegex);
  if (matches) hardcodedCount += matches.length;
}
test('H5页面无硬编码中文', hardcodedCount === 0, hardcodedCount > 0 ? '还有' + hardcodedCount + '处' : '');

// 6. 检查五语翻译质量（基本检查：非空、长度合理）
for (const locale of locales) {
  const data = localeData[locale];
  let emptyCount = 0;
  let tooLongCount = 0;
  
  function checkValues(obj, prefix) {
    for (const k in obj) {
      const fullKey = prefix ? prefix + '.' + k : k;
      if (typeof obj[k] === 'object' && obj[k] !== null) {
        checkValues(obj[k], fullKey);
      } else {
        const val = obj[k];
        if (!val || val.trim() === '') emptyCount++;
        if (val && val.length > 500) tooLongCount++;
      }
    }
  }
  checkValues(data, '');
  
  test(`${locale} 无空值`, emptyCount === 0, emptyCount > 0 ? emptyCount + '个空值' : '');
  test(`${locale} 无超长值`, tooLongCount === 0, tooLongCount > 0 ? tooLongCount + '个超长值' : '');
}

// 输出结果
console.log('\\n=== R6-P2-01 验证结果 ===');
console.log('通过: ' + passed);
console.log('失败: ' + failed);
console.log('总计: ' + (passed + failed));

if (failed > 0) {
  console.log('\\n失败项:');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log('  ✗ ' + r.name);
    if (r.details) console.log('    ' + r.details);
  });
  process.exit(1);
} else {
  console.log('\\n✓ 所有验证通过');
}
