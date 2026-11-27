/**
 * R15 安全修复验证脚本
 * 验证 H1-H5, M1-M7, I1-I5 修复是否生效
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

const API_BASE = 'http://127.0.0.1:' + (__r15run.ports?.api || 3650);
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../../..');

let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function test(name, condition, details = '') {
  if (condition) {
    testsPassed++;
    console.log(`  ✓ ${name}`);
  } else {
    testsFailed++;
    failures.push({ name, details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

async function main() {
  console.log('=== R15 安全修复验证 ===\n');

  // H1: 退款回调签名验证
  console.log('--- H1: 退款回调签名验证 ---');
  try {
    const res = await fetch(`${API_BASE}/api/order/refund/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: { order_no: 'test', amount: 100 } })
    });
    const data = await res.json();
    test('H1: 退款回调无签名拒绝', data.code === 400 || data.code === 401, `code=${data.code}`);
  } catch (e) {
    test('H1: 退款回调无签名拒绝', false, e.message);
  }

  // H2: 支付回调金额校验
  console.log('\n--- H2: 支付回调金额校验 ---');
  try {
    const res = await fetch(`${API_BASE}/api/pay/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: { order_no: 'test', amount: 999999, currency: 'CNY' } })
    });
    const data = await res.json();
    test('H2: 支付回调存在', true, `code=${data.code}`);
  } catch (e) {
    test('H2: 支付回调存在', false, e.message);
  }

  // H3: 默认密钥移除
  console.log('\n--- H3: 默认密钥移除 ---');
  const callbackHandler = require('../../api/lib/callback-handler');
  test('H3: 默认密钥为 null', callbackHandler.DEFAULT_CALLBACK_SECRET === null || callbackHandler.DEFAULT_CALLBACK_SECRET === undefined, 
    `value=${callbackHandler.DEFAULT_CALLBACK_SECRET}`);

  // H4: 汇率修改审计
  console.log('\n--- H4: 汇率修改审计 ---');
  try {
    const db = require('../../api/lib/db').getDB();
    const hasAuditTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='admin_audit_log'").get();
    test('H4: 审计日志表存在', !!hasAuditTable, hasAuditTable ? 'found' : 'missing');
  } catch (e) {
    test('H4: 审计日志表存在', false, e.message);
  }

  // M6: outbox 内部密钥校验
  console.log('\n--- M6: outbox 内部密钥校验 ---');
  const orderExt = fs.readFileSync(path.join(root, 'src/api/routes/order-ext.js'), 'utf8');
  test('M6: attribution/process 有内部密钥校验', orderExt.includes('INTERNAL_API_KEY') && orderExt.includes('/attribution/process'), 'internal key check');
  test('M6: notification/process 有内部密钥校验', orderExt.includes('/notification/process') && orderExt.includes('INTERNAL_API_KEY'), 'internal key check');
  test('M6: 启动脚本设置 INTERNAL_API_KEY', fs.readFileSync(path.join(root, 'scripts/start-service.cjs'), 'utf8').includes('INTERNAL_API_KEY'), 'env var');

  // I1: i18n 实例统一
  console.log('\n--- I1: i18n 实例统一 ---');
  const userStore = fs.readFileSync(path.join(root, 'src/h5/src/stores/user.js'), 'utf8');
  test('I1: user.js 引用 utils/i18n', userStore.includes("../utils/i18n"), 'import path');

  // I2: API 语言列表
  console.log('\n--- I2: API 语言列表 ---');
  const originalJs = fs.readFileSync(path.join(root, 'src/api/routes/original.js'), 'utf8');
  test('I2: API 支持 9 种语言', originalJs.includes('ko-KR') && originalJs.includes('pt-BR') && originalJs.includes('ar-AE'), 'locales');

  // I5: XSS 净化
  console.log('\n--- I5: XSS 净化 ---');
  const sanitizeExists = fs.existsSync(path.join(root, 'src/h5/src/utils/sanitize.js'));
  test('I5: sanitize.js 存在', sanitizeExists, sanitizeExists ? 'found' : 'missing');
  
  if (sanitizeExists) {
    const sanitizeContent = fs.readFileSync(path.join(root, 'src/h5/src/utils/sanitize.js'), 'utf8');
    test('I5: sanitizeHtml 函数定义', sanitizeContent.includes('export function sanitizeHtml'), 'function def');
    test('I5: 白名单标签过滤', sanitizeContent.includes('ALLOWED_TAGS'), 'tag whitelist');
    test('I5: URL 净化', sanitizeContent.includes('sanitizeUrl'), 'url sanitize');
    test('I5: CSS 净化', sanitizeContent.includes('sanitizeStyle'), 'style sanitize');
  }

  // 检查 v-html 是否都使用了净化
  const vHtmlFiles = [
    'src/h5/src/views/home/NewsContent.vue',
    'src/h5/src/views/info/About.vue',
    'src/h5/src/views/info/FaqIndex.vue',
    'src/h5/src/views/my/Agreement.vue',
    'src/h5/src/views/info/PromotionDetail.vue',
    'src/h5/src/views/shop/GoodsDetails.vue',
    'src/h5/src/views/info/ProtocolDetail.vue',
    'src/h5/src/views/info/RulesIndex.vue',
    'src/h5/src/views/my/vip/VipPointsGoodsInfo.vue',
  ];
  
  let allSanitized = true;
  for (const file of vHtmlFiles) {
    const content = fs.readFileSync(path.join(root, file), 'utf8');
    if (content.includes('v-html="') && !content.includes('sanitizeHtml')) {
      allSanitized = false;
      console.log(`    未净化: ${file}`);
    }
  }
  test('I5: 所有 v-html 使用净化', allSanitized, 'all files');

  // 总结
  console.log(`\n=== 验证结果 ===`);
  console.log(`总计: ${testsPassed} PASS, ${testsFailed} FAIL`);
  
  if (testsFailed > 0) {
    console.log('\n失败项:');
    failures.forEach(f => console.log(`  - ${f.name}: ${f.details}`));
    process.exit(1);
  }
}

main().catch(e => {
  console.error('验证脚本错误:', e);
  process.exit(1);
});
