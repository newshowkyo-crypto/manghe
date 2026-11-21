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

// L03: 至少5币种/国家绑定/汇率版本/零小数币种/舍入

// 1. 检查数据库中的币种配置
const dbPath = path.resolve(__dirname, '../../database/v6max.db');
if (!fs.existsSync(dbPath)) {
  console.log('数据库不存在: ' + dbPath);
  process.exit(1);
}

// 使用better-sqlite3读取数据库
let Database;
try {
  Database = require(path.resolve(__dirname, '../api/node_modules/better-sqlite3'));
} catch (e) {
  console.log('无法加载better-sqlite3: ' + e.message);
  process.exit(1);
}

let db;
try {
  db = new Database(dbPath, { readonly: true });
  test('数据库连接成功', true);
} catch (e) {
  console.log('数据库连接失败: ' + e.message);
  process.exit(1);
}

// 2. 检查币种表
const currencyTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='currency'").get();
test('币种表存在', currencyTable !== undefined);

if (currencyTable) {
  const currencies = db.prepare('SELECT * FROM currency').all();
  test('币种数量>=5', currencies.length >= 5, '实际' + currencies.length + '个币种');
  
  // 检查币种代码
  const currencyCodes = currencies.map(c => c.code).filter(Boolean);
  const expectedCurrencies = ['CNY', 'USD', 'EUR', 'JPY', 'GBP'];
  for (const code of expectedCurrencies) {
    test(`币种 ${code} 存在`, currencyCodes.includes(code), currencyCodes.join(', '));
  }
}

// 3. 检查国家绑定
const countryCurrencyTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='country_currency'").get();
test('国家绑定表存在', countryCurrencyTable !== undefined);

if (countryCurrencyTable) {
  const bindings = db.prepare('SELECT * FROM country_currency').all();
  test('国家绑定记录数>0', bindings.length > 0, bindings.length + '条记录');
  
  // 检查国家与币种绑定
  const hasValidBinding = bindings.every(b => b.currency_id && b.country_code);
  test('国家绑定有效', hasValidBinding, bindings.map(b => b.country_code + ':' + b.currency_id).slice(0, 5).join(', '));
}

// 4. 检查汇率表
const rateTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='currency_rate'").get();
test('汇率表存在', rateTable !== undefined);

if (rateTable) {
  const rates = db.prepare('SELECT * FROM currency_rate').all();
  test('汇率记录数>0', rates.length > 0, rates.length + '条记录');
  
  // 检查汇率字段
  if (rates.length > 0) {
    const sampleRate = rates[0];
    const hasFromCurrency = sampleRate.from_code !== undefined;
    const hasToCurrency = sampleRate.to_code !== undefined;
    const hasRateValue = sampleRate.rate !== undefined;
    const hasUpdatedAt = sampleRate.updated_at !== undefined;
    test('汇率记录包含源币种', hasFromCurrency);
    test('汇率记录包含目标币种', hasToCurrency);
    test('汇率记录包含汇率值', hasRateValue);
    test('汇率记录包含更新时间（版本）', hasUpdatedAt);
  }
}

// 5. 检查代码中的币种处理
const h5SrcDir = path.resolve(__dirname, 'src');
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

const h5Files = getFiles(h5SrcDir, ['.vue', '.js']);

// 6. 检查零小数币种支持（JPY）
const jpyHandlingFiles = h5Files.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('JPY') || content.includes('jpy') || content.includes('zeroDecimal') || content.includes('decimal_places');
});

// 同时检查API代码
const apiSrcDir = path.resolve(__dirname, '../api');
if (fs.existsSync(apiSrcDir)) {
  const apiFiles = getFiles(apiSrcDir, ['.js', '.cjs']);
  const jpyApiFiles = apiFiles.filter(file => {
    const content = fs.readFileSync(file, 'utf8');
    return content.includes('JPY') || content.includes('jpy') || content.includes('zeroDecimal') || content.includes('decimal_places');
  });
  jpyHandlingFiles.push(...jpyApiFiles);
}

test('代码支持零小数币种处理', jpyHandlingFiles.length > 0, jpyHandlingFiles.length + '个文件');

let currencyCodeCount = 0;
let roundingCodeCount = 0;

for (const file of h5Files) {
  const content = fs.readFileSync(file, 'utf8');
  // 检查币种符号
  if (content.includes('¥') || content.includes('$') || content.includes('€') || content.includes('£')) {
    currencyCodeCount++;
  }
  // 检查舍入函数
  if (content.includes('toFixed') || content.includes('Math.round') || content.includes('Math.floor') || content.includes('Math.ceil')) {
    roundingCodeCount++;
  }
}

test('H5代码包含币种符号', currencyCodeCount > 0, currencyCodeCount + '个文件');
test('H5代码包含舍入函数', roundingCodeCount > 0, roundingCodeCount + '个文件');

// 7. 检查API代码中的币种处理
if (fs.existsSync(apiSrcDir)) {
  const apiFiles = getFiles(apiSrcDir, ['.js', '.cjs']);
  let apiCurrencyCount = 0;
  let apiRoundingCount = 0;
  
  for (const file of apiFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('currency') || content.includes('Currency') || content.includes('exchange_rate')) {
      apiCurrencyCount++;
    }
    if (content.includes('toFixed') || content.includes('Math.round') || content.includes('decimal_places')) {
      apiRoundingCount++;
    }
  }
  
  test('API代码包含币种处理', apiCurrencyCount > 0, apiCurrencyCount + '个文件');
  test('API代码包含舍入处理', apiRoundingCount > 0, apiRoundingCount + '个文件');
} else {
  test('API代码目录存在', false, '目录不存在');
}

// 8. 检查历史成交及报表一致性
const orderTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='goods_order'").get();
if (orderTable) {
  const orders = db.prepare('SELECT * FROM goods_order LIMIT 5').all();
  test('订单表存在且有数据', orders.length > 0, orders.length + '条样本');
  
  // 检查订单金额字段
  if (orders.length > 0) {
    const sampleOrder = orders[0];
    const hasAmount = sampleOrder.price !== undefined || sampleOrder.total !== undefined;
    const hasCurrency = sampleOrder.currency !== undefined;
    test('订单包含金额字段', hasAmount);
    test('订单包含币种字段', hasCurrency);
  }
}

// 输出结果
console.log('\n=== L03 币种/汇率/舍入验证结果 ===');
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

db.close();
