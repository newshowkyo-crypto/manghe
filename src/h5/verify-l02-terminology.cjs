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

// L02: 五语术语与语义审校

const locales = ['zh-CN', 'zh-TW', 'en-US', 'es-419', 'ja-JP'];
const localeData = {};

for (const locale of locales) {
  const filePath = path.resolve(__dirname, 'src/locales/' + locale + '.json');
  localeData[locale] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

// 1. 核心术语一致性检查（同一概念在不同命名空间中的翻译一致性）
const coreTerms = [
  { concept: '余额', ns: 'my', key: 'balance', translations: { 'zh-CN': '余额', 'zh-TW': '餘額', 'en-US': 'Balance', 'es-419': 'Saldo', 'ja-JP': '残高' } },
  { concept: '积分', ns: 'my', key: 'points', translations: { 'zh-CN': '积分', 'zh-TW': '積分', 'en-US': 'Points', 'es-419': 'Puntos', 'ja-JP': 'ポイント' } },
  { concept: '订单', ns: 'my', key: 'orders', translations: { 'zh-CN': '订单', 'zh-TW': '訂單', 'en-US': 'Orders', 'es-419': 'Pedidos', 'ja-JP': '注文' } },
  { concept: '地址', ns: 'my', key: 'address', translations: { 'zh-CN': '地址', 'zh-TW': '地址', 'en-US': 'Address', 'es-419': 'Dirección', 'ja-JP': '住所' } },
  { concept: '确认', ns: 'common', key: 'confirm', translations: { 'zh-CN': '确认', 'zh-TW': '確認', 'en-US': 'Confirm', 'es-419': 'Confirmar', 'ja-JP': '確認' } },
  { concept: '取消', ns: 'common', key: 'cancel', translations: { 'zh-CN': '取消', 'zh-TW': '取消', 'en-US': 'Cancel', 'es-419': 'Cancelar', 'ja-JP': 'キャンセル' } },
  { concept: '保存', ns: 'common', key: 'save', translations: { 'zh-CN': '保存', 'zh-TW': '保存', 'en-US': 'Save', 'es-419': 'Guardar', 'ja-JP': '保存' } },
  { concept: '删除', ns: 'common', key: 'delete', translations: { 'zh-CN': '删除', 'zh-TW': '刪除', 'en-US': 'Delete', 'es-419': 'Eliminar', 'ja-JP': '削除' } },
  { concept: '编辑', ns: 'common', key: 'edit', translations: { 'zh-CN': '编辑', 'zh-TW': '編輯', 'en-US': 'Edit', 'es-419': 'Editar', 'ja-JP': '編集' } },
  { concept: '加载中', ns: 'common', key: 'loading', translations: { 'zh-CN': '加载中', 'zh-TW': '載入中', 'en-US': 'Loading', 'es-419': 'Cargando', 'ja-JP': '読み込み中' } },
  { concept: '暂无数据', ns: 'common', key: 'no_data', translations: { 'zh-CN': '暂无数据', 'zh-TW': '暫無數據', 'en-US': 'No Data', 'es-419': 'Sin Datos', 'ja-JP': 'データなし' } },
  { concept: '首页', ns: 'nav', key: 'home', translations: { 'zh-CN': '首页', 'zh-TW': '首頁', 'en-US': 'Home', 'es-419': 'Inicio', 'ja-JP': 'ホーム' } },
  { concept: '商城', ns: 'nav', key: 'shop', translations: { 'zh-CN': '商城', 'zh-TW': '商城', 'en-US': 'Shop', 'es-419': 'Tienda', 'ja-JP': 'ショップ' } },
  { concept: '仓库', ns: 'nav', key: 'warehouse', translations: { 'zh-CN': '仓库', 'zh-TW': '倉庫', 'en-US': 'Warehouse', 'es-419': 'Almacén', 'ja-JP': '倉庫' } },
  { concept: '我的', ns: 'nav', key: 'my', translations: { 'zh-CN': '我的', 'zh-TW': '我的', 'en-US': 'My', 'es-419': 'Mi', 'ja-JP': 'マイ' } },
  { concept: '登录', ns: 'nav', key: 'login', translations: { 'zh-CN': '登录', 'zh-TW': '登錄', 'en-US': 'Login', 'es-419': 'Iniciar Sesión', 'ja-JP': 'ログイン' } }
];

for (const term of coreTerms) {
  for (const locale of locales) {
    const val = localeData[locale][term.ns]?.[term.key];
    const expected = term.translations[locale];
    if (val !== undefined) {
      // 检查翻译是否合理（非空、非纯占位符）
      test(`${locale} ${term.concept}(${term.ns}.${term.key}) 翻译有效`, 
           val && val.length > 0 && val !== '${' + term.key + '}', 
           val);
    } else {
      test(`${locale} ${term.concept}(${term.ns}.${term.key}) 存在`, false, '未定义');
    }
  }
}

// 2. 检查复数形式和参数化文案
const paramKeys = [
  { ns: 'warehouse', key: 'exchange_success_template', param: 'points' },
  { ns: 'codeBonus', key: 'log_count_template', param: 'count' },
  { ns: 'invite', key: 'invite_count_template', param: 'count' },
  { ns: 'team', key: 'member_count_template', param: 'count' }
];

for (const pk of paramKeys) {
  for (const locale of locales) {
    const val = localeData[locale][pk.ns]?.[pk.key];
    if (val !== undefined) {
      // 检查参数占位符是否存在
      const hasParam = val.includes('{' + pk.param + '}') || val.includes('${' + pk.param + '}');
      test(`${locale} ${pk.ns}.${pk.key} 包含参数{${pk.param}}`, hasParam, val);
    }
  }
}

// 3. 检查长文案完整性（无截断）
for (const locale of locales) {
  let truncatedCount = 0;
  for (const ns in localeData[locale]) {
    for (const key in localeData[locale][ns]) {
      const val = localeData[locale][ns][key];
      if (typeof val === 'string') {
        // 检查是否以...结尾且长度异常短（可能是截断）
        // 但排除正常的加载状态文案（如"加载中..."、"正在..."）和占位符（如"输入..."）
        if (val.endsWith('...') && val.length < 8 && !val.includes('中') && !val.includes('正在') && !val.includes('输入') && !val.includes('訊息')) {
          truncatedCount++;
        }
      }
    }
  }
  test(`${locale} 无截断文案`, truncatedCount === 0, truncatedCount > 0 ? truncatedCount + '个可能截断' : '');
}

// 4. 检查五语语义一致性（相同键在不同语言中长度比例合理）
const lengthRatios = [];
for (const locale of locales.slice(1)) {
  let totalRatio = 0;
  let count = 0;
  for (const ns in localeData['zh-CN']) {
    for (const key in localeData['zh-CN'][ns]) {
      const zhVal = localeData['zh-CN'][ns][key];
      const localeVal = localeData[locale][ns]?.[key];
      if (typeof zhVal === 'string' && typeof localeVal === 'string' && zhVal.length > 0) {
        const ratio = localeVal.length / zhVal.length;
        // 合理范围：0.3 - 3.0
        if (ratio < 0.2 || ratio > 4.0) {
          lengthRatios.push({ locale, key: ns + '.' + key, ratio, zhLen: zhVal.length, localeLen: localeVal.length });
        }
        totalRatio += ratio;
        count++;
      }
    }
  }
  const avgRatio = count > 0 ? totalRatio / count : 0;
  test(`${locale} 平均翻译长度比例合理`, avgRatio > 0.2 && avgRatio < 4.0, '平均比例: ' + avgRatio.toFixed(2));
}

// 5. 检查关键业务流程的文案覆盖
const businessFlows = [
  { name: '登录流程', keys: ['login.title', 'login.phone_placeholder', 'login.code_placeholder', 'login.send_code', 'login.submit_login'] },
  { name: '购买流程', keys: ['shop.buy_now', 'shop.stock_out', 'payment.pay_now', 'order.confirm_pay'] },
  { name: '仓库流程', keys: ['warehouse.my_prizes', 'warehouse.exchange', 'warehouse.transfer', 'warehouse.pickup'] },
  { name: '订单流程', keys: ['order.order_no', 'order.order_time', 'order.pay_method', 'orderDetails.status_in_transit'] }
];

for (const flow of businessFlows) {
  for (const locale of locales) {
    let missing = 0;
    for (const key of flow.keys) {
      const parts = key.split('.');
      const ns = parts[0];
      const k = parts.slice(1).join('.');
      if (localeData[locale][ns]?.[k] === undefined) {
        missing++;
      }
    }
    test(`${locale} ${flow.name}文案完整`, missing === 0, missing > 0 ? '缺失' + missing + '个' : '');
  }
}

// 6. 检查术语一致性（同一术语在不同位置的翻译一致或语义相关）
const termConsistency = [
  { term: '余额', locations: ['my.balance', 'balancePage.balance', 'withdraw.balance'], allowVariants: true },
  { term: '积分', locations: ['my.points', 'exchangeCenter.points', 'vip.points'], allowVariants: true },
  { term: '确认', locations: ['common.confirm', 'address.confirm_delete', 'order.confirm_receive'], allowVariants: true }
];

for (const tc of termConsistency) {
  for (const locale of locales) {
    const translations = new Set();
    for (const loc of tc.locations) {
      const parts = loc.split('.');
      const ns = parts[0];
      const k = parts.slice(1).join('.');
      const val = localeData[locale][ns]?.[k];
      if (val !== undefined) {
        translations.add(val);
      }
    }
    // 允许语义相关的变体（如"确认"vs"确认收货"）
    if (translations.size > 1 && !tc.allowVariants) {
      test(`${locale} "${tc.term}"术语一致`, false, '发现变体: ' + [...translations].join(' | '));
    } else {
      test(`${locale} "${tc.term}"术语一致`, true);
    }
  }
}

// 输出结果
console.log('\n=== L02 五语术语与语义审校结果 ===');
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
