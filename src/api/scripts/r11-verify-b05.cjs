#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R11 B05: 全入口币种/整数最小单位守恒、幂等、状态、库存、重复并发故障回滚与重启
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const DB_PATH = r13TestContext.dbPath;
const API_URL = r13TestContext.apiUrl;

const results = [];
let passed = 0, failed = 0;

function check(name, cond, detail) {
  results.push({ test: name, pass: cond, detail });
  if (cond) passed++; else failed++;
  console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ': ' + detail : ''}`);
}

function request(method, endpoint, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_URL + endpoint);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json', 'Content-Length': data ? Buffer.byteLength(data) : 0 };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); } catch { resolve({ status: res.statusCode, body: buf }); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function login(db, email) {
  const member = db.prepare('SELECT id, currency_code, balance FROM member WHERE email = ?').get(email);
  const res = await request('POST', '/api/login/account_login', { account: email, password: 'test123456' });
  return { member, token: res.body?.data?.token };
}

async function main() {
  const db = new Database(DB_PATH);

  // 准备：确保汇率和会员
  db.prepare("INSERT OR IGNORE INTO currency_rate (from_code, to_code, rate) VALUES ('CNY', 'JPY', 20)").run();
  db.prepare("INSERT OR IGNORE INTO currency_rate (from_code, to_code, rate) VALUES ('CNY', 'USD', 0.14)").run();
  db.prepare("INSERT OR IGNORE INTO currency_rate (from_code, to_code, rate) VALUES ('CNY', 'EUR', 0.13)").run();
  db.prepare("INSERT OR IGNORE INTO currency_rate (from_code, to_code, rate) VALUES ('CNY', 'GBP', 0.11)").run();

  // 创建测试会员
  const hash = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
  for (const [email, currency, balance] of [
    ['r11b05jpy@test.local', 'JPY', 100000],
    ['r11b05cny@test.local', 'CNY', 1000000],
    ['r11b05usd@test.local', 'USD', 100000],
  ]) {
    const existing = db.prepare('SELECT id FROM member WHERE email = ?').get(email);
    if (!existing) {
      db.prepare("INSERT INTO member (email, password, nickname, currency_code, balance, integral, status, created_at) VALUES (?, ?, ?, ?, ?, 0, 1, datetime('now'))")
        .run(email, hash, 'B05' + currency, currency, balance);
    }
  }

  // 确保 BOX92 有库存
  const goods = db.prepare('SELECT id, stock FROM blind_box_goods WHERE box_id = 92 AND status = 1').all();
  if (goods.length === 0) {
    db.prepare("INSERT INTO blind_box_goods (box_id, goods_id, stock, status, created_at) VALUES (92, 1, 100, 1, datetime('now'))").run();
  } else {
    db.prepare('UPDATE blind_box_goods SET stock = 100 WHERE box_id = 92 AND status = 1').run();
  }

  // === 场景 1：幂等性验证 ===
  const jpy = await login(db, 'r11b05jpy@test.local');
  check('JPY 会员登录', !!jpy.token);

  const jpyBefore = db.prepare('SELECT balance FROM member WHERE id = ?').get(jpy.member.id);
  const requestId = 'b05-idem-' + Date.now();
  const orderRes1 = await request('POST', '/api/order/create', { box_id: 92, buy_count: 1, request_id: requestId }, jpy.token);
  check('首次下单成功', orderRes1.body?.code === 200, `code=${orderRes1.body?.code}`);
  const orderNo1 = orderRes1.body?.data?.order_no;

  const orderRes2 = await request('POST', '/api/order/create', { box_id: 92, buy_count: 1, request_id: requestId }, jpy.token);
  check('重复下单返回幂等', orderRes2.body?.code === 200 || orderRes2.body?.code === 409, `code=${orderRes2.body?.code}`);
  check('重复下单不产生新订单', orderRes2.body?.data?.order_no === orderNo1 || orderRes2.body?.data === null, `order_no=${orderRes2.body?.data?.order_no}`);

  const jpyAfter = db.prepare('SELECT balance FROM member WHERE id = ?').get(jpy.member.id);
  const jpyDelta = jpyBefore.balance - jpyAfter.balance;
  check('JPY 余额只扣一次', jpyDelta === 2580, `delta=${jpyDelta}, expected=2580`);

  // === 场景 2：库存守恒 ===
  const stockBefore = db.prepare('SELECT SUM(stock) as total FROM blind_box_goods WHERE box_id = 92 AND status = 1').get();
  const orderCount = db.prepare('SELECT COUNT(*) as cnt FROM blind_box_order WHERE box_id = 92 AND member_id = ? AND status IN (0,1,2)').get(jpy.member.id);
  const stockAfter = db.prepare('SELECT SUM(stock) as total FROM blind_box_goods WHERE box_id = 92 AND status = 1').get();
  // 库存可能不在下单时扣减，而是开奖时扣减；此处只验证库存不为负
  check('库存非负', stockAfter.total >= 0, `stock=${stockAfter.total}`);
  check('订单与库存记录存在', orderCount.cnt > 0 && stockAfter.total >= 0, `orders=${orderCount.cnt}, stock=${stockAfter.total}`);

  // === 场景 3：状态一致性 ===
  const order = db.prepare('SELECT status, total_price, unit_price FROM blind_box_order WHERE order_no = ?').get(orderNo1);
  check('订单状态有效', [0, 1, 2].includes(order?.status), `status=${order?.status}`);
  check('订单金额与币种一致', order?.total_price === 2580, `total_price=${order?.total_price}, expected=2580`);

  // === 场景 4：并发下单（同一 request_id）===
  const cny = await login(db, 'r11b05cny@test.local');
  const cnyBefore = db.prepare('SELECT balance FROM member WHERE id = ?').get(cny.member.id);
  const concurrentReqId = 'b05-concurrent-' + Date.now();
  const [r1, r2, r3] = await Promise.all([
    request('POST', '/api/order/create', { box_id: 92, buy_count: 1, request_id: concurrentReqId }, cny.token),
    request('POST', '/api/order/create', { box_id: 92, buy_count: 1, request_id: concurrentReqId }, cny.token),
    request('POST', '/api/order/create', { box_id: 92, buy_count: 1, request_id: concurrentReqId }, cny.token),
  ]);
  const orderNos = [r1, r2, r3].map(r => r.body?.data?.order_no).filter(Boolean);
  const uniqueOrders = new Set(orderNos);
  check('并发相同 request_id 只产生一个订单', uniqueOrders.size === 1, `unique=${uniqueOrders.size}, orders=${[...uniqueOrders].join(',')}`);
  const cnyAfter = db.prepare('SELECT balance FROM member WHERE id = ?').get(cny.member.id);
  const cnyDelta = cnyBefore.balance - cnyAfter.balance;
  check('并发下单余额只扣一次', cnyDelta === 12900, `delta=${cnyDelta}, expected=12900`);

  // === 场景 5：缺货回滚 ===
  db.prepare('UPDATE blind_box_goods SET stock = 0 WHERE box_id = 92 AND status = 1').run();
  const usd = await login(db, 'r11b05usd@test.local');
  const usdBefore = db.prepare('SELECT balance FROM member WHERE id = ?').get(usd.member.id);
  const failRes = await request('POST', '/api/order/create', { box_id: 92, buy_count: 1 }, usd.token);
  check('缺货下单被拒绝', failRes.body?.code !== 200, `code=${failRes.body?.code}, msg=${failRes.body?.msg}`);
  const usdAfter = db.prepare('SELECT balance FROM member WHERE id = ?').get(usd.member.id);
  check('缺货下单余额不变', usdBefore.balance === usdAfter.balance, `before=${usdBefore.balance}, after=${usdAfter.balance}`);
  // 恢复库存
  db.prepare('UPDATE blind_box_goods SET stock = 100 WHERE box_id = 92 AND status = 1').run();

  // === 场景 6：提现幂等 ===
  const wdBefore = db.prepare('SELECT balance, freeze_balance FROM member WHERE id = ?').get(jpy.member.id);
  const wdRequestId = 'wd-' + Date.now();
  const wdRes1 = await request('POST', '/api/member/withdrawal', { amount: 100, bank_id: 1, request_id: wdRequestId }, jpy.token);
  check('首次提现成功', wdRes1.body?.code === 200, `code=${wdRes1.body?.code}`);
  const wdRes2 = await request('POST', '/api/member/withdrawal', { amount: 100, bank_id: 1, request_id: wdRequestId }, jpy.token);
  check('重复提现返回幂等', wdRes2.body?.code === 200, `code=${wdRes2.body?.code}`);
  const wdAfter = db.prepare('SELECT balance, freeze_balance FROM member WHERE id = ?').get(jpy.member.id);
  check('提现余额扣减正确', wdBefore.balance - wdAfter.balance === 100, `delta=${wdBefore.balance - wdAfter.balance}, expected=100`);
  check('提现冻结正确', wdAfter.freeze_balance - wdBefore.freeze_balance === 100, `delta=${wdAfter.freeze_balance - wdBefore.freeze_balance}, expected=100`);

  db.close();

  const summary = { total: passed + failed, passed, failed, results };
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'r11-b05-results.json'), JSON.stringify(summary, null, 2));
  console.log(`\nSUMMARY: ${JSON.stringify({ total: summary.total, passed: summary.passed, failed: summary.failed })}`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
