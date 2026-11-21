#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R11 金额契约验证
 * 验证：CNY→JPY 汇率 20 时，129 CNY 盒子应扣 2580 JPY；提现 100 JPY 应扣/冻 100
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const DB_PATH = r13TestContext.dbPath;
const API_URL = r13TestContext.apiUrl;
const SOURCE_DB = path.resolve(__dirname, '../../../database/v6max.db');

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
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': data ? Buffer.byteLength(data) : 0,
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers,
    }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); }
        catch { resolve({ status: res.statusCode, body: buf }); }
      });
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

  // 准备：确保 BOX86 有库存（普通盲盒）
  const box = db.prepare('SELECT id, price FROM blind_box WHERE id = 86').get();
  if (!box) throw new Error('BOX86 not found');
  const goods = db.prepare('SELECT id, stock FROM blind_box_goods WHERE box_id = 86 AND status = 1').all();
  const available = goods.filter(g => g.stock !== 0);
  check('BOX86 有可用库存', available.length > 0, `可用 ${available.length}/${goods.length}`);
  if (available.length === 0) {
    db.prepare('UPDATE blind_box_goods SET stock = 10 WHERE box_id = 86 AND status = 1').run();
    console.log('已恢复 BOX86 库存');
  }

  // 确保汇率配置 CNY→JPY=20
  const rate = db.prepare('SELECT rate FROM currency_rate WHERE from_code = ? AND to_code = ?').get('CNY', 'JPY');
  check('CNY→JPY 汇率存在', !!rate, `rate=${rate?.rate}`);
  if (!rate) {
    db.prepare('INSERT INTO currency_rate (from_code, to_code, rate) VALUES (?, ?, ?)').run('CNY', 'JPY', 20);
    console.log('已添加 CNY→JPY=20');
  } else if (rate.rate !== 20) {
    db.prepare('UPDATE currency_rate SET rate = 20 WHERE from_code = ? AND to_code = ?').run('CNY', 'JPY');
    console.log('已更新 CNY→JPY=20');
  }

  // 创建 JPY 会员
  let jpyMember = db.prepare("SELECT id FROM member WHERE email = 'r11jpy@test.local'").get();
  if (!jpyMember) {
    const bcrypt = require('bcryptjs');
    const password = 'test123456';
    const hash = bcrypt.hashSync(password, 10);
    db.prepare("INSERT INTO member (email, password, nickname, currency_code, balance, integral, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))")
      .run('r11jpy@test.local', hash, 'R11JPY', 'JPY', 100000, 0);
    jpyMember = db.prepare("SELECT id FROM member WHERE email = 'r11jpy@test.local'").get();
  }
  const jpyId = jpyMember.id;
  // 重置 JPY 会员余额到 100000（清除之前测试的影响）
  db.prepare('UPDATE member SET balance = 100000, freeze_balance = 0 WHERE id = ?').run(jpyId);
  const jpyBefore = db.prepare('SELECT balance, freeze_balance FROM member WHERE id = ?').get(jpyId);
  check('JPY 会员余额初始', jpyBefore.balance === 100000, `balance=${jpyBefore.balance}`);

  // 场景 1：JPY 会员购买 129 CNY 盒子，汇率 20，应扣 2580 JPY
  const { token: jpyToken } = await login(db, 'r11jpy@test.local');
  check('JPY 会员登录成功', !!jpyToken);

const orderRes = await request('POST', '/api/order/create', { box_id: 86, buy_count: 1 }, jpyToken);
check('JPY 下单成功', orderRes.body?.code === 200, `code=${orderRes.body?.code}, msg=${orderRes.body?.msg}`);
const jpyOrder = orderRes.body?.data;
check('JPY 订单金额=600 最小单位', jpyOrder?.total_price_cents === 600, `actual=${jpyOrder?.total_price_cents}, expected=600`);

const jpyAfterOrder = db.prepare('SELECT balance FROM member WHERE id = ?').get(jpyId);
const jpyDelta = jpyBefore.balance - jpyAfterOrder.balance;
check('JPY 余额扣减=600', jpyDelta === 600, `delta=${jpyDelta}, expected=600`);

  // 场景 2：JPY 会员提现 100 JPY，应扣/冻 100 最小单位
  const wdBefore = db.prepare('SELECT balance, freeze_balance FROM member WHERE id = ?').get(jpyId);
  const jpyBank = db.prepare('SELECT id FROM member_bank WHERE member_id = ? AND is_default = 1').get(jpyId);
  if (!jpyBank) {
    db.prepare("INSERT INTO member_bank (member_id, bank_name, account_name, account_no, bank_code, country, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))").run(jpyId, 'Test Bank', 'Test User', '6222' + String(jpyId).padStart(12, '0'), 'TEST', 'CN');
  }
  const bankId = jpyBank ? jpyBank.id : db.prepare('SELECT id FROM member_bank WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(jpyId)?.id;
  const wdRes = await request('POST', '/api/member/withdrawal', { amount: 100, bank_id: bankId, request_id: 'wd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) }, jpyToken);
  check('JPY 提现成功', wdRes.body?.code === 200, `code=${wdRes.body?.code}, msg=${wdRes.body?.msg}`);
  const wdAfter = db.prepare('SELECT balance, freeze_balance FROM member WHERE id = ?').get(jpyId);
  const wdBalanceDelta = wdBefore.balance - wdAfter.balance;
  const wdFreezeDelta = wdAfter.freeze_balance - wdBefore.freeze_balance;
  check('JPY 提现余额扣减=100', wdBalanceDelta === 100, `delta=${wdBalanceDelta}, expected=100`);
  check('JPY 提现冻结增加=100', wdFreezeDelta === 100, `delta=${wdFreezeDelta}, expected=100`);
  const wdRow = db.prepare('SELECT amount FROM withdrawal WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(jpyId);
  check('JPY 提现记录金额=100', wdRow?.amount === 100, `actual=${wdRow?.amount}, expected=100`);

  // 场景 3：CNY 会员购买同盒，应扣 12900 分
  let cnyMember = db.prepare("SELECT id FROM member WHERE email = 'r11cny@test.local'").get();
if (!cnyMember) {
const bcrypt = require('bcryptjs');
const password = 'test123456';
const hash = bcrypt.hashSync(password, 10);
db.prepare("INSERT INTO member (email, password, nickname, currency_code, balance, integral, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))")
.run('r11cny@test.local', hash, 'R11CNY', 'CNY', 1000000, 0);
cnyMember = db.prepare("SELECT id FROM member WHERE email = 'r11cny@test.local'").get();
}
  const cnyId = cnyMember.id;
  // 重置 CNY 会员余额到 1000000（清除之前测试的影响）
  db.prepare('UPDATE member SET balance = 1000000, freeze_balance = 0 WHERE id = ?').run(cnyId);
  const cnyBefore = db.prepare('SELECT balance FROM member WHERE id = ?').get(cnyId);
  const { token: cnyToken } = await login(db, 'r11cny@test.local');
const cnyOrderRes = await request('POST', '/api/order/create', { box_id: 86, buy_count: 1 }, cnyToken);
check('CNY 下单成功', cnyOrderRes.body?.code === 200, `code=${cnyOrderRes.body?.code}`);
const cnyOrder = cnyOrderRes.body?.data;
check('CNY 订单金额=3000 最小单位', cnyOrder?.total_price_cents === 3000, `actual=${cnyOrder?.total_price_cents}, expected=3000`);
const cnyAfter = db.prepare('SELECT balance FROM member WHERE id = ?').get(cnyId);
const cnyDelta = cnyBefore.balance - cnyAfter.balance;
check('CNY 余额扣减=3000', cnyDelta === 3000, `delta=${cnyDelta}, expected=3000`);

  // 场景 4：JPY 会员正常开奖
  const drawRes = await request('POST', '/api/order/draw', { order_no: jpyOrder?.order_no }, jpyToken);
  check('JPY 开奖成功', drawRes.body?.code === 200, `code=${drawRes.body?.code}, msg=${drawRes.body?.msg}`);

  db.close();

  const summary = { total: passed + failed, passed, failed, results };
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'r11-currency-results.json'), JSON.stringify(summary, null, 2));
  console.log(`\nSUMMARY: ${JSON.stringify({ total: summary.total, passed: summary.passed, failed: summary.failed })}`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
