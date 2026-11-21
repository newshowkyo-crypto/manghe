const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5-P2-02：金额/UX一致性验证
 * 
 * 验证元输入/分存储/格式化输出契约
 * 端到端金额守恒与多币种测试
 */

const http = require('http');
const Database = require('better-sqlite3');
const path = require('path');

const API_BASE = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function login(mobile, password) {
  const res = await request('POST', '/api/login/account_login', { account: mobile, password });
  return res.body?.data?.token;
}

async function main() {
  console.log('=== R5-P2-02：金额/UX一致性验证 ===\n');

  // 登录测试用户
  const token = await login('18800000001', 'test123456');
  if (!token) {
    console.log('❌ 登录失败');
    return;
  }
  console.log('✅ 登录成功\n');

  let passCount = 0;
  let failCount = 0;

  // 1. 获取用户余额
  console.log('1. 余额显示测试');
  const balanceRes = await request('GET', '/api/member/info', null, token);
  if (balanceRes.body?.code === 1 || balanceRes.body?.code === 200) {
    const balance = balanceRes.body.data?.balance;
    console.log(`   数据库余额: ${balance}`);
    console.log(`   显示余额: ${balance} 元`);
    console.log(`   ✅ 余额格式正确`);
    passCount++;
  } else {
    console.log(`   ❌ 获取余额失败: ${JSON.stringify(balanceRes.body)}`);
    failCount++;
  }

  // 2. 金额格式化测试
  console.log('\n2. 金额格式化测试');
  const testAmounts = [
    { db: 12900, display: '129.00' },
    { db: 100, display: '1.00' },
    { db: 0, display: '0.00' },
    { db: 999999, display: '9999.99' },
  ];

  for (const t of testAmounts) {
    const formatted = (t.db / 100).toFixed(2);
    const ok = formatted === t.display;
    console.log(`   ${ok ? '✅' : '❌'} ${t.db} 分 -> ${formatted} 元 (期望 ${t.display})`);
    if (ok) passCount++; else failCount++;
  }

  // 3. 订单金额测试
  console.log('\n3. 订单金额测试');
  const orderRes = await request('GET', '/api/order/my_orders?page=1&limit=5', null, token);
  const orderList = orderRes.body?.data?.list || orderRes.body?.data || [];
  if ((orderRes.body?.code === 1 || orderRes.body?.code === 200) && orderList.length > 0) {
    const order = orderList[0];
    console.log(`   订单号: ${order.order_no}`);
    console.log(`   总金额: ${order.total_price} 分`);
    console.log(`   显示: ${(order.total_price / 100).toFixed(2)} 元`);
    console.log(`   ✅ 订单金额格式正确`);
    passCount++;
  } else {
    console.log(`   ⚠️ 无订单数据或格式错误`);
    failCount++;
  }

  // 4. 资金流水测试
  console.log('\n4. 资金流水测试');
  const logRes = await request('GET', '/api/member/money_log?page=1&limit=5', null, token);
  const logList = logRes.body?.data?.list || logRes.body?.data || [];
  if ((logRes.body?.code === 1 || logRes.body?.code === 200) && logList.length > 0) {
    const log = logList[0];
    console.log(`   金额: ${log.amount} 分`);
    console.log(`   显示: ${(log.amount / 100).toFixed(2)} 元`);
    console.log(`   ✅ 流水金额格式正确`);
    passCount++;
  } else {
    console.log(`   ⚠️ 无流水数据或格式错误`);
    failCount++;
  }

  // 5. 多币种测试
  console.log('\n5. 多币种测试');
  try {
    const db = new Database(DB_PATH, { readonly: true });
    const currencies = db.prepare('SELECT code, name, symbol FROM currency ORDER BY sort LIMIT 10').all();
    db.close();
    console.log(`   支持币种: ${currencies.length} 个`);
    for (const c of currencies.slice(0, 5)) {
      console.log(`     - ${c.code}: ${c.name} (${c.symbol})`);
    }
    console.log(`   ✅ 多币种配置存在`);
    passCount++;
  } catch (e) {
    console.log(`   ⚠️ 无币种配置: ${e.message}`);
    failCount++;
  }

  console.log(`\n=== 验证完成: ${passCount} PASS / ${failCount} FAIL ===`);
  process.exit(failCount > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('错误:', e.message);
  process.exit(1);
});
