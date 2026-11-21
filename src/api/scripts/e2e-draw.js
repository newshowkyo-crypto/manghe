const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * 端到端抽奖验证脚本
 *
 * R6-P1-05: 显式配置 TEST_API_URL 和 DB_PATH
 * R7: 验证服务库身份
 *
 * 用法：
 *   TEST_API_URL=<API地址> DB_PATH=<隔离库> RUN_ID=<run-id> node scripts/e2e-draw.js [box_id] [次数]
 */
const { getApiUrl, getDbPath, verifyDbIdentity } = require('../lib/test-config');

// 写脚本必须显式配置
const BASE = getApiUrl(true);
const DB_PATH = r13TestContext.dbPath;
const RUN_ID = r13TestContext.runId;

// 验证库身份
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes, ${identity.mtime})`);
if (identity.runId) {
  console.log(`[R7] run-id: ${identity.runId}`);
}

async function post(p, body, token) {
  const r = await fetch(BASE + p, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return r.json();
}
async function get(p, token) {
  const r = await fetch(BASE + p, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return r.json();
}

async function main(){
const r13Actors=require('../lib/fixture-actors').createActors();
const boxId = Number(process.argv[2] || 92);
const times = Number(process.argv[3] || 10);

if(!Number.isSafeInteger(boxId) || boxId<1 || !Number.isSafeInteger(times) || times<1 || times>50)throw new Error('Invalid box or nonempty sample count');
const login = await post('/api/auth/login',{mobile:r13Actors.primary.mobile,password:r13Actors.primary.password});
const token = login.data?.token;
if (!token) { console.log('登录失败', JSON.stringify(login)); process.exit(1); }
console.log('✅ 登录成功');

const before = await get('/api/member/balance', token);
console.log(`余额: ${before.data.balance}`);

const detail = await get(`/api/box/detail/${boxId}`);
const boxName = detail.data?.name || detail.data?.blind_box?.name;
console.log(`盲盒: BOX${boxId} ${boxName} ¥${detail.data?.price}`);
console.log('奖品池:');
for (const g of (detail.data?.goods || [])) {
  console.log(`   ${(g.goods_name || '').slice(0, 20).padEnd(22)} lvl=${String(g.goods_level || '').slice(0, 8).padEnd(9)} rate=${g.rate}`);
}

const counts = new Map();
let fail = 0;
for (let i = 0; i < times; i++) {
  const created = await post('/api/order/create', {
    box_id: boxId, buy_count: 1, request_id: `e2e-${Date.now()}-${i}`,
  }, token);
  if (created.code !== 200) { console.log('  创建订单失败:', created.msg); fail++; continue; }
  const drawn = await post('/api/order/draw', { order_no: created.data.order_no }, token);
  if (drawn.code !== 200) { console.log('  开盒失败:', drawn.msg); fail++; continue; }
  const p = drawn.data.prizes[0];
  counts.set(p.goods_level || '?', (counts.get(p.goods_level || '?') || 0) + 1);
  console.log(`  #${String(i + 1).padStart(2)} ${(p.goods_name || '').padEnd(20)} | ${p.goods_level} | ${p.goods_image?.slice(0, 46) || '无图'}`);
}

console.log('\n等级分布:');
for (const [k, v] of [...counts].sort((a, b) => b[1] - a[1])) {
  console.log(`   ${k.padEnd(10)} ${v} 次  ${(v / times * 100).toFixed(1)}%`);
}

const after = await get('/api/member/balance', token);
console.log(`\n余额: ${before.data.balance} → ${after.data.balance} (扣 ${before.data.balance - after.data.balance})`);

const logs = await get('/api/member/money_log?limit=3', token);
console.log('资金日志:');
for (const l of (logs.data?.list || []).slice(0, 3)) {
  console.log(`   ${l.type} ${l.amount} → ${l.after_bal} (${l.remark || ''})`);
}

const orders = await get('/api/order/my_orders?limit=3', token);
console.log(`订单数: ${orders.data?.list?.length} | 失败: ${fail}`);
console.log(fail === 0 ? '\n✅ 端到端抽奖全部通过' : `\n❌ ${fail} 次失败`);

const db=new (require('better-sqlite3'))(DB_PATH,{readonly:true});
const orderCount=db.prepare('SELECT COUNT(*) n FROM blind_box_order WHERE member_id=?').get(r13Actors.primary.id).n;
const prizeCount=db.prepare('SELECT COUNT(*) n FROM prize_record WHERE member_id=?').get(r13Actors.primary.id).n;
db.close();
const expectedDebit=Number(detail.data?.price)*times;
if(orderCount!==times || prizeCount!==times || before.data.balance-after.data.balance!==expectedDebit)fail++;
require('node:fs').writeFileSync(require('node:path').join(r13ScriptEvidenceDir,'e2e-result.json'),JSON.stringify({boxId,times,orderCount,prizeCount,expectedDebit,actualDebit:before.data.balance-after.data.balance,failed:fail},null,2));
if(fail)process.exitCode=1;
}
main().catch(()=>{console.error('E2E validation failed');process.exitCode=1;});
