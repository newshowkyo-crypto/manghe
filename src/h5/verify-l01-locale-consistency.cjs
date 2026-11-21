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

// L01: UI/业务字段/服务端错误/格式三层locale一致

const locales = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'ja-JP'];
const localeData = {};

for (const locale of locales) {
  const filePath = path.resolve(__dirname, 'src/locales/' + locale + '.json');
  localeData[locale] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

// 1. 收集所有命名空间和键
function collectAllKeys(obj, prefix, keys) {
  for (const k in obj) {
    const fullKey = prefix ? prefix + '.' + k : k;
    if (typeof obj[k] === 'object' && obj[k] !== null) {
      collectAllKeys(obj[k], fullKey, keys);
    } else {
      keys.add(fullKey);
    }
  }
}

const zhCNKeys = new Set();
collectAllKeys(localeData['zh-CN'], '', zhCNKeys);

// 2. 检查五语键一致性
for (const locale of locales.slice(1)) {
  const localeKeys = new Set();
  collectAllKeys(localeData[locale], '', localeKeys);
  
  const missing = [...zhCNKeys].filter(k => !localeKeys.has(k));
  const extra = [...localeKeys].filter(k => !zhCNKeys.has(k));
  
  test(`${locale} 键与 zh-CN 完全一致`, missing.length === 0 && extra.length === 0, 
       missing.length > 0 ? '缺失' + missing.length + '个: ' + missing.slice(0, 5).join(', ') : 
       extra.length > 0 ? '多余' + extra.length + '个: ' + extra.slice(0, 5).join(', ') : '');
}

// 3. UI层关键键存在（基于实际locale结构）
const uiKeys = [
  'nav.home', 'nav.shop', 'nav.welfare', 'nav.warehouse', 'nav.my',
  'common.confirm', 'common.cancel', 'common.save', 'common.delete', 'common.edit',
  'common.loading', 'common.no_data', 'common.submit', 'common.back',
  'common.load_more', 'common.more', 'common.retry', 'common.close', 'common.yes', 'common.no',
  'login.title', 'login.welcome', 'login.phone_placeholder', 'login.account_placeholder',
  'my.not_logged_in', 'my.balance', 'my.points', 'my.orders', 'my.address',
  'order.select_address', 'order.receiver_label', 'order.goods_total', 'order.total_label',
  'shop.all', 'shop.category', 'shop.price', 'shop.buy_now', 'shop.stock_out',
  'warehouse.my_prizes', 'warehouse.empty', 'warehouse.select_all', 'warehouse.pickup'
];

for (const key of uiKeys) {
  const parts = key.split('.');
  const ns = parts[0];
  const k = parts.slice(1).join('.');
  const val = localeData['zh-CN'][ns]?.[k];
  test(`UI键 ${key} 存在`, val !== undefined);
}

// 4. 业务字段键（基于实际locale结构）
const businessKeys = [
  'address.fullname_label', 'address.mobile_label', 'address.country_label',
  'address.state_label', 'address.city_label', 'address.postal_code_label',
  'address.address_line1_label', 'address.detail_label',
  'payment.method_stripe', 'payment.method_paypal', 'payment.method_balance',
  'payment.method_wechat', 'payment.method_alipay', 'payment.balance_label_with_amount',
  'order.order_no', 'order.order_time', 'order.pay_method',
  'orderDetails.status_in_transit', 'orderDetails.status_delivering', 'orderDetails.status_signed'
];

for (const key of businessKeys) {
  const parts = key.split('.');
  const ns = parts[0];
  const k = parts.slice(1).join('.');
  const val = localeData['zh-CN'][ns]?.[k];
  test(`业务字段 ${key} 存在`, val !== undefined);
}

// 5. 服务端错误消息键（基于实际error命名空间）
const errorNs = localeData['zh-CN'].error || {};
const errorKeys = Object.keys(errorNs);
test('error命名空间存在且有键', errorKeys.length > 0, errorKeys.length + '个键: ' + errorKeys.join(', '));

// 检查常见错误类型覆盖
const requiredErrors = ['auth_failed', 'no_permission', 'not_found', 'unknown', 'session_expired', 'timeout', 'request_failed'];
for (const ek of requiredErrors) {
  test(`错误消息 error.${ek} 存在`, errorNs[ek] !== undefined);
}

// 6. 格式相关键（检查各命名空间中的格式/时间相关键）
const timeRelatedKeys = [];
for (const ns in localeData['zh-CN']) {
  const keys = Object.keys(localeData['zh-CN'][ns]).filter(k => 
    k.includes('time') || k.includes('date') || k.includes('format')
  );
  keys.forEach(k => timeRelatedKeys.push(ns + '.' + k));
}
test('locale包含时间/格式相关键', timeRelatedKeys.length > 0, 
     timeRelatedKeys.length > 0 ? timeRelatedKeys.slice(0, 10).join(', ') : '未找到');

// 7. 检查五语错误消息翻译完整性
for (const locale of locales.slice(1)) {
  const localeErrorNs = localeData[locale].error || {};
  const missingErrors = requiredErrors.filter(ek => localeErrorNs[ek] === undefined);
  test(`${locale} 错误消息完整`, missingErrors.length === 0, 
       missingErrors.length > 0 ? '缺失: ' + missingErrors.join(', ') : '');
}

// 8. 检查五语UI键翻译完整性
for (const locale of locales.slice(1)) {
  let missingUI = 0;
  for (const key of uiKeys) {
    const parts = key.split('.');
    const ns = parts[0];
    const k = parts.slice(1).join('.');
    if (localeData[locale][ns]?.[k] === undefined) {
      missingUI++;
    }
  }
  test(`${locale} UI键完整`, missingUI === 0, missingUI > 0 ? '缺失' + missingUI + '个' : '');
}

// 输出结果
console.log('\n=== L01 三层locale一致性验证结果 ===');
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
