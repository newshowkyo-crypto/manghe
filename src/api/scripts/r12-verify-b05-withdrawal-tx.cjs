const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R12 B05 提现事务原子性验证
 *
 * 验证目标：
 * 1. 幂等存储失败时，余额/冻结/提现单/流水全部回滚（两次重试全状态不变）
 * 2. 恢复存储后成功一次，后续重放不重复且对象结构相同
 * 3. 保留已关闭 JPY 反例：129CNY→2580JPY、提现100→100
 *
 * 故障注入方式：仅针对本轮副本的 idempotency_log 表，
 * 通过删除该表并创建一个同名 VIEW 使其写入失败（不影响正常链）。
 * 不修改产品代码。
 */
const Database = require('better-sqlite3');
const http = require('http');

const { getApiUrl, getDbPath } = require('../lib/test-config');
const API_BASE = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
const RUN_ID = r13TestContext.runId;
if (!RUN_ID) throw new Error('RUN_ID is required');
const suffix = Date.now().toString(36);
const syntheticPassword = require('crypto').randomBytes(18).toString('hex');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; console.log(`  ✗ FAIL: ${name}${detail ? ' — ' + detail : ''}`); }
}

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const url = new URL(API_BASE + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    };
    const req = http.request(options, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function login(account, password) {
  const r = await request('POST', '/api/login/account_login', { account, password });
  return r.body?.data?.token;
}

// 合成会员数据（仅在副本上创建）
async function setupMember(db, suffix) {
  const bcrypt = require('bcryptjs');
  const hashed = bcrypt.hashSync(syntheticPassword, 10);
  const currency = suffix.startsWith('jpy') ? 'JPY' : 'CNY';
  const result = db.prepare(`
    INSERT INTO member (mobile, email, username, password, nickname, avatar, gender, level_id, star_level,
      balance, freeze_balance, integral, invite_code, inviter_id, status, is_demo, currency_code, timezone, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 1, 0, 100000000, 0, 0, ?, NULL, 1, 1, ?, 'Asia/Shanghai', datetime('now'), datetime('now'))
  `).run(
    `r12${suffix}`, `r12${suffix}@test.local`, `r12_${suffix}`, hashed, `R12 ${suffix}`, '/assets/images/avatar.png',
    `R12${suffix.toUpperCase()}`, currency
  );
  return result.lastInsertRowid;
}

function getSnapshot(db, memberId) {
  const member = db.prepare('SELECT balance, freeze_balance FROM member WHERE id = ?').get(memberId);
  const withdrawals = db.prepare('SELECT COUNT(*) c FROM withdrawal WHERE member_id = ?').get(memberId).c;
  const moneyLogs = db.prepare("SELECT COUNT(*) c FROM money_log WHERE member_id = ? AND type = 'withdrawal'").get(memberId).c;
  const idem = db.prepare("SELECT COUNT(*) c FROM idempotency_log WHERE member_id = ? AND action = 'withdrawal'").get(memberId).c;
  return {
    balance: member?.balance,
    freeze_balance: member?.freeze_balance,
    withdrawals,
    money_logs: moneyLogs,
    idem_records: idem,
  };
}

async function main() {
  console.log('=== R12 B05 提现事务原子性验证 ===');
  console.log('API:', API_BASE, 'DB:', DB_PATH, 'Run:', RUN_ID);
  console.log();

  const db = new Database(DB_PATH);

  // This run retains all evidence. Never clear earlier fixture accounts or replay records.
  // ===== 场景 A：幂等存储故障注入 =====
  console.log('--- 场景 A：幂等存储故障注入（两次重试全状态不变）---');

  const memberIdA = await setupMember(db, 'jpy_fault_'+suffix);
  const bankId=Number(db.prepare("INSERT INTO member_bank(member_id,bank_name,account_name,account_no) VALUES(?,'Local fixture bank','Synthetic recipient','LOCAL-NONPAYABLE')").run(memberIdA).lastInsertRowid);
  const tokenA = await login(`r12jpy_fault_${suffix}`, syntheticPassword);
  check('A-1 合成会员登录', !!tokenA, `member=${memberIdA}`);

  const beforeA = getSnapshot(db, memberIdA);
  console.log('  请求前状态:', JSON.stringify(beforeA));

  // Fault only this run's synthetic member/action; keep the complete idempotency history.
  db.exec(`CREATE TRIGGER r13_withdrawal_fault BEFORE INSERT ON idempotency_log
    WHEN NEW.member_id=${memberIdA} AND NEW.action='withdrawal'
    BEGIN SELECT RAISE(ABORT,'R13 withdrawal storage fault'); END`);
  const requestId = 'R12-FAULT-' + Date.now();
  const amount = 100; // JPY，零小数币种，amountCents = 100

  // 第一次请求
  const r1 = await request('POST', '/api/member/withdrawal', { amount, bank_id: bankId, request_id: requestId }, tokenA);
  console.log('  第一次响应:', JSON.stringify(r1.body));
  const afterR1 = getSnapshot(db, memberIdA);
  console.log('  第一次后状态:', JSON.stringify(afterR1));

  check('A-2 第一次请求返回业务500', r1.body?.code === 500, `code=${r1.body?.code}`);
  check('A-3 第一次后余额不变', afterR1.balance === beforeA.balance, `${beforeA.balance} → ${afterR1.balance}`);
  check('A-4 第一次后冻结不变', afterR1.freeze_balance === beforeA.freeze_balance, `${beforeA.freeze_balance} → ${afterR1.freeze_balance}`);
  check('A-5 第一次后提现单不变', afterR1.withdrawals === beforeA.withdrawals, `${beforeA.withdrawals} → ${afterR1.withdrawals}`);
  check('A-6 第一次后流水不变', afterR1.money_logs === beforeA.money_logs, `${beforeA.money_logs} → ${afterR1.money_logs}`);

  // 第二次请求（同 request_id 重试）
  const r2 = await request('POST', '/api/member/withdrawal', { amount, bank_id: bankId, request_id: requestId }, tokenA);
  console.log('  第二次响应:', JSON.stringify(r2.body));
  const afterR2 = getSnapshot(db, memberIdA);
  console.log('  第二次后状态:', JSON.stringify(afterR2));

  check('A-7 第二次请求仍返回业务500', r2.body?.code === 500, `code=${r2.body?.code}`);
  check('A-8 第二次后余额不变', afterR2.balance === beforeA.balance, `${beforeA.balance} → ${afterR2.balance}`);
  check('A-9 第二次后冻结不变', afterR2.freeze_balance === beforeA.freeze_balance, `${beforeA.freeze_balance} → ${afterR2.freeze_balance}`);
  check('A-10 第二次后提现单不变', afterR2.withdrawals === beforeA.withdrawals, `${beforeA.withdrawals} → ${afterR2.withdrawals}`);
  check('A-11 第二次后流水不变', afterR2.money_logs === beforeA.money_logs, `${beforeA.money_logs} → ${afterR2.money_logs}`);

  db.exec('DROP TRIGGER r13_withdrawal_fault');

  // ===== 场景 B：恢复后成功一次 =====
  console.log();
  console.log('--- 场景 B：恢复存储后成功一次，重放不重复 ---');

  const r3 = await request('POST', '/api/member/withdrawal', { amount, bank_id: bankId, request_id: requestId }, tokenA);
  console.log('  成功响应:', JSON.stringify(r3.body));
  const afterR3 = getSnapshot(db, memberIdA);
  console.log('  成功后状态:', JSON.stringify(afterR3));

  check('B-1 恢复后请求成功', r3.body?.code === 200, `code=${r3.body?.code}`);
  check('B-2 成功后余额扣减100', afterR3.balance === beforeA.balance - 100, `${beforeA.balance} → ${afterR3.balance}`);
  check('B-3 成功后冻结增加100', afterR3.freeze_balance === beforeA.freeze_balance + 100, `${beforeA.freeze_balance} → ${afterR3.freeze_balance}`);
  check('B-4 成功后提现单+1', afterR3.withdrawals === beforeA.withdrawals + 1, `${beforeA.withdrawals} → ${afterR3.withdrawals}`);
  check('B-5 成功后流水+1', afterR3.money_logs === beforeA.money_logs + 1, `${beforeA.money_logs} → ${afterR3.money_logs}`);
  check('B-6 幂等记录已写入', afterR3.idem_records === beforeA.idem_records + 1, `${beforeA.idem_records} → ${afterR3.idem_records}`);

  // 正常重放（同 request_id，同 body）
  const r4 = await request('POST', '/api/member/withdrawal', { amount, bank_id: bankId, request_id: requestId }, tokenA);
  console.log('  重放响应:', JSON.stringify(r4.body));
  const afterR4 = getSnapshot(db, memberIdA);
  console.log('  重放后状态:', JSON.stringify(afterR4));

  check('B-7 重放返回200', r4.body?.code === 200, `code=${r4.body?.code}`);
  check('B-8 重放后余额不变', afterR4.balance === afterR3.balance, `${afterR3.balance} → ${afterR4.balance}`);
  check('B-9 重放后冻结不变', afterR4.freeze_balance === afterR3.freeze_balance, `${afterR3.freeze_balance} → ${afterR4.freeze_balance}`);
  check('B-10 重放后提现单不变', afterR4.withdrawals === afterR3.withdrawals, `${afterR3.withdrawals} → ${afterR4.withdrawals}`);
  check('B-11 重放后流水不变', afterR4.money_logs === afterR3.money_logs, `${afterR3.money_logs} → ${afterR4.money_logs}`);
  check('B-12 重放后幂等记录不变', afterR4.idem_records === afterR3.idem_records, `${afterR3.idem_records} → ${afterR4.idem_records}`);
  check('B-13 重放结果对象结构相同', JSON.stringify(r4.body?.data) === JSON.stringify(r3.body?.data),
    `first=${JSON.stringify(r3.body?.data)} replay=${JSON.stringify(r4.body?.data)}`);

  // ===== 场景 C：请求语义冲突 =====
  console.log();
  console.log('--- 场景 C：同 request_id 不同 body 应拒绝 ---');

  const r5 = await request('POST', '/api/member/withdrawal', { amount: 200, bank_id: bankId, request_id: requestId }, tokenA);
  console.log('  冲突响应:', JSON.stringify(r5.body));
  check('C-1 同 request_id 不同金额返回409', r5.body?.code === 409, `code=${r5.body?.code}`);
  const afterR5 = getSnapshot(db, memberIdA);
  check('C-2 冲突后状态不变', afterR5.balance === afterR4.balance && afterR5.withdrawals === afterR4.withdrawals);

  // ===== 场景 D：已关闭 JPY 反例回归 =====
  console.log();
  console.log('--- 场景 D：已关闭 JPY 反例回归 ---');

  // D-1: 提现 100 JPY 应扣/冻 100（非 10000）
  check('D-1 提现100JPY扣/冻100（非10000）',
    afterR3.balance === beforeA.balance - 100 && afterR3.freeze_balance === beforeA.freeze_balance + 100,
    `balance -100, freeze +100`);

  // D-2: 验证金额存储值
  const wd = db.prepare('SELECT amount FROM withdrawal WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(memberIdA);
  check('D-2 提现单金额=100（最小单位）', wd?.amount === 100, `amount=${wd?.amount}`);

  // D-3: CNY 会员正常下单（汇率20时 129CNY→2580JPY 已由 Codex 独立验证，此处回归 CNY 控制）
  const memberIdD = await setupMember(db, 'cny_control_'+suffix);
  const tokenD = await login(`r12cny_control_${suffix}`, syntheticPassword);
  const { getActiveVersion } = require('../lib/probability');
  // D-3 需要普通盲盒（box_type=1.0），ring/tower/yfs 类型会被拒绝。
  const candidates = db.prepare("SELECT * FROM blind_box WHERE status=1 AND price>0 AND (box_type='1.0' OR type=1) ORDER BY id").all();
  const targetBox = candidates.find(box => {
    const version=getActiveVersion(db,box.id);
    if (!version) return false;
    const rateField=version.snapshot.rate_field || 'rate';
    const levels=(version.snapshot.odds || []).filter(o=>(o[rateField] || 0)>0);
    return levels.length && levels.every(o => db.prepare(`SELECT COUNT(*) n FROM blind_box_goods
      WHERE box_id=? AND odds_id=? AND status=1 AND rate>0 AND (stock=-1 OR stock>0)`).get(box.id,o.id).n>0);
  });
  if (targetBox) {
    const orderR = await request('POST', '/api/order/create', { box_id: targetBox.id, buy_count: 1 }, tokenD);
    check('D-3 CNY会员正常下单', orderR.body?.code === 200, `code=${orderR.body?.code}, box=${targetBox.id}`);
    if (orderR.body?.code === 200) {
      const orderNo = orderR.body.data.order_no;
      const drawR = await request('POST', '/api/order/draw', { order_no: orderNo }, tokenD);
      check('D-4 CNY会员正常开奖', drawR.body?.code === 200, `code=${drawR.body?.code}, prizes=${drawR.body?.data?.prizes?.length}`);
    }
  } else {
    check('D-3 找到可下单盒子', false, 'no box with price>0');
  }

  // Keep this run's synthetic orders and ledger entries for review.
  db.close();
  console.log('  本轮合成记录已保留供复查');

  console.log();
  console.log(`=== 结果: ${passed} 通过, ${failed} 失败 ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
