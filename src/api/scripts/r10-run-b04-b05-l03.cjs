#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R10 重开项本地验证：B04/B05/L03。
 * 必须显式提供 DB_PATH/TEST_API_URL/RUN_ID；拒绝主库；所有写请求使用合成 fixture。
 * 执行顺序：B04 并发签到 → B05 两主体有效并发下单/开盒 → L03 独立会员零小数币种链。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { getApiUrl, getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');
const money = require('../lib/money');

const API_URL = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
const RUN_ID = r13TestContext.runId;
assertNotMainDb(DB_PATH);
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
const OUT_DIR = path.dirname(DB_PATH);
const results = [];
const snapshot = (name, value) => results.push({ name, value });

function check(name, cond, detail = '') {
  results.push({ name, status: cond ? 'PASS' : 'FAIL', detail });
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
  return cond;
}

function request(method, urlPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_URL);
    const req = http.request({
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json', ...headers },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try { resolve({ http: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ http: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function login(account, password) {
  const r = await request('POST', '/api/login/account_login', { account, password });
  return r.body?.data?.token;
}

function dbOpen() {
  return new Database(DB_PATH, { readonly: true });
}

function setup(db) {
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync('R10Test@2026', 10);
  const suffix = Date.now().toString();
  const m1 = db.prepare('SELECT id FROM member WHERE id = 1001').get();
  const m2 = db.prepare('SELECT id FROM member WHERE id = 1002').get();
  const m3 = db.prepare('SELECT id FROM member WHERE id = 1003').get();
  const mobileA = `139${suffix.slice(-8)}`;
  const mobileB = `138${suffix.slice(-8)}`;
  const mobileC = `137${suffix.slice(-8)}`;
  if (!m1) db.prepare(`INSERT INTO member (id,mobile,password,nickname,balance,freeze_balance,integral,status,currency_code,country_code) VALUES (1001,?,?,?,?,?,0,1,'CNY','CN')`).run(mobileA, hash, 'R10 Member A', 100000, 0);
  else db.prepare(`UPDATE member SET mobile=?,password=?,balance=100000,freeze_balance=0,status=1,currency_code='CNY',country_code='CN' WHERE id=1001`).run(mobileA, hash);
  if (!m2) db.prepare(`INSERT INTO member (id,mobile,password,nickname,balance,freeze_balance,integral,status,currency_code,country_code) VALUES (1002,?,?,?,?,?,0,1,'CNY','CN')`).run(mobileB, hash, 'R10 Member B', 500000, 0);
  else db.prepare(`UPDATE member SET mobile=?,password=?,balance=500000,freeze_balance=0,status=1,currency_code='CNY',country_code='CN' WHERE id=1002`).run(mobileB, hash);
  if (!m3) db.prepare(`INSERT INTO member (id,mobile,password,nickname,balance,freeze_balance,integral,status,currency_code,country_code) VALUES (1003,?,?,?,?,?,0,1,'JPY','JP')`).run(mobileC, hash, 'R10 Member C', 100000, 0);
  else db.prepare(`UPDATE member SET mobile=?,password=?,balance=100000,freeze_balance=0,status=1,currency_code='JPY',country_code='JP' WHERE id=1003`).run(mobileC, hash);
  db.prepare('DELETE FROM member_qiandao_log WHERE member_id IN (1001,1002,1003)').run();
  db.prepare('DELETE FROM money_log WHERE member_id IN (1001,1002,1003)').run();
  db.prepare('DELETE FROM idempotency_log WHERE member_id IN (1001,1002,1003)').run();
  db.prepare(`INSERT OR REPLACE INTO config_qiandao(day,reward) VALUES (1,50),(2,60),(3,70),(4,80),(5,90),(6,100),(7,200)`).run();
  const box = db.prepare('SELECT id, price, odds_group_id FROM blind_box WHERE id=92').get();
  if (!box) throw new Error('BOX92 missing');
  db.prepare('UPDATE blind_box SET price=12900,status=1 WHERE id=92').run();
  const goods = db.prepare('SELECT id, stock, rate, status FROM blind_box_goods WHERE box_id=92 AND status=1 AND rate>0 ORDER BY id').all();
  if (goods.length < 2) throw new Error('BOX92 candidate pool <2');
  db.prepare('UPDATE blind_box_goods SET stock=10,status=1,rate=50 WHERE id=?').run(goods[0].id);
  db.prepare('UPDATE blind_box_goods SET stock=100,status=1,rate=50 WHERE id=?').run(goods[1].id);
  return { m1: { id: 1001, mobile: mobileA }, m2: { id: 1002, mobile: mobileB }, m3: { id: 1003, mobile: mobileC }, box: 92, firstGoodsId: goods[0].id, secondGoodsId: goods[1].id };
}

async function main() {
  const wdb = new Database(DB_PATH);
  const fx = setup(wdb);
  wdb.close();

  const tokenA = await login(fx.m1.mobile, 'R10Test@2026');
  const tokenB = await login(fx.m2.mobile, 'R10Test@2026');
  const tokenC = await login(fx.m3.mobile, 'R10Test@2026');
  check('三个正常有效会员登录', Boolean(tokenA && tokenB && tokenC), `tokenA=${Boolean(tokenA)} tokenB=${Boolean(tokenB)} tokenC=${Boolean(tokenC)}`);
  if (!tokenA || !tokenB || !tokenC) throw new Error('login failed');

  // ---------- B04：先并发签到，验证唯一成功，再验证重复拒绝 ----------
  const b04db = dbOpen();
  const signBefore = {
    member: b04db.prepare('SELECT balance FROM member WHERE id=1001').get(),
    log: b04db.prepare('SELECT COUNT(*) c FROM member_qiandao_log WHERE member_id=1001').get().c,
    money: b04db.prepare("SELECT COUNT(*) c FROM money_log WHERE member_id=1001 AND type='qiandao'").get().c,
  };
  const concurrent = await Promise.all(Array.from({ length: 3 }, () => request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${tokenA}` })));
  const signAfter = {
    member: b04db.prepare('SELECT balance FROM member WHERE id=1001').get(),
    log: b04db.prepare('SELECT COUNT(*) c FROM member_qiandao_log WHERE member_id=1001').get().c,
    money: b04db.prepare("SELECT COUNT(*) c FROM money_log WHERE member_id=1001 AND type='qiandao'").get().c,
    logRow: b04db.prepare('SELECT sign_date,reward_val FROM member_qiandao_log WHERE member_id=1001 ORDER BY id DESC LIMIT 1').get(),
  };
  const sign1 = concurrent.find((r) => r.body?.code === 200) || await request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${tokenA}` });
  const sign2 = await request('POST', '/api/member/qiandao', {}, { Authorization: `Bearer ${tokenA}` });
  check('B04 正常签到成功', sign1.body?.code === 200, JSON.stringify(sign1.body));
  check('B04 奖励等于 config_qiandao day1=50', sign1.body?.data?.reward === 50 && signAfter.logRow.reward_val === 50, JSON.stringify({ resp: sign1.body?.data, db: signAfter.logRow }));
  check('B04 重复签到拒绝', sign2.body?.code === 400, JSON.stringify(sign2.body));
  check('B04 并发签到最多一个成功', concurrent.filter((r) => r.body?.code === 200).length === 1, JSON.stringify(concurrent.map((r) => r.body?.code)));
  check('B04 签到记录恰好新增一条', signAfter.log - signBefore.log === 1, `${signBefore.log} -> ${signAfter.log}`);
  check('B04 余额恰好增加 5000 最小单位', signAfter.member.balance - signBefore.member.balance === 5000, `${signBefore.member.balance} -> ${signAfter.member.balance}`);
  check('B04 流水恰好新增一条', signAfter.money - signBefore.money === 1, `${signBefore.money} -> ${signAfter.money}`);
  b04db.close();

  // ---------- B05：两个不同主体、各自正常余额、同一有效 BOX92 并发下单/开盒 ----------
  const b05db = dbOpen();
  const b05before = {
    a: b05db.prepare('SELECT balance FROM member WHERE id=1001').get(),
    b: b05db.prepare('SELECT balance FROM member WHERE id=1002').get(),
    goods1: b05db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(fx.firstGoodsId),
    box: b05db.prepare('SELECT sales_count FROM blind_box WHERE id=92').get(),
    orders: b05db.prepare("SELECT COUNT(*) c FROM blind_box_order WHERE member_id IN (1001,1002)").get().c,
    logs: b05db.prepare("SELECT COUNT(*) c FROM money_log WHERE member_id IN (1001,1002)").get().c,
    idem: b05db.prepare("SELECT COUNT(*) c FROM idempotency_log WHERE member_id IN (1001,1002)").get().c,
  };
  const [orderA, orderB] = await Promise.all([
    request('POST', '/api/order/create', { box_id: 92, buy_count: 1 }, { Authorization: `Bearer ${tokenA}` }),
    request('POST', '/api/order/create', { box_id: 92, buy_count: 1 }, { Authorization: `Bearer ${tokenB}` }),
  ]);
  check('B05 两正常有效并发下单均成功', orderA.body?.code === 200 && orderB.body?.code === 200, JSON.stringify({ a: orderA.body, b: orderB.body }));
  const [drawB, drawB2] = await Promise.all([
    request('POST', '/api/order/draw', { order_no: orderB.body?.data?.order_no }, { Authorization: `Bearer ${tokenB}` }),
    request('POST', '/api/order/draw', { order_no: orderB.body?.data?.order_no }, { Authorization: `Bearer ${tokenB}` }),
  ]);
  const drawSuccessCount = [drawB.body, drawB2.body].filter((r) => r?.msg === '开盒成功').length;
  const drawReplayCount = [drawB.body, drawB2.body].filter((r) => r?.msg === '已开盒').length;
  check('B05 同一订单两有效并发开盒仅一次真实成功', drawSuccessCount === 1 && drawReplayCount === 1, JSON.stringify([drawB.body, drawB2.body]));
  const b05after = {
    a: b05db.prepare('SELECT balance FROM member WHERE id=1001').get(),
    b: b05db.prepare('SELECT balance FROM member WHERE id=1002').get(),
    goods1: b05db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(fx.firstGoodsId),
    box: b05db.prepare('SELECT sales_count FROM blind_box WHERE id=92').get(),
    orders: b05db.prepare("SELECT COUNT(*) c FROM blind_box_order WHERE member_id IN (1001,1002)").get().c,
    logs: b05db.prepare("SELECT COUNT(*) c FROM money_log WHERE member_id IN (1001,1002)").get().c,
    idem: b05db.prepare("SELECT COUNT(*) c FROM idempotency_log WHERE member_id IN (1001,1002)").get().c,
    prizes: b05db.prepare("SELECT COUNT(*) c FROM prize_record WHERE order_no=?").get(orderB.body?.data?.order_no).c,
  };
  check('B05 并发后余额各扣一次 12900', b05before.a.balance - b05after.a.balance === 12900 && b05before.b.balance - b05after.b.balance === 12900, JSON.stringify({ a: [b05before.a.balance, b05after.a.balance], b: [b05before.b.balance, b05after.b.balance] }));
  check('B05 订单/流水各新增两条', b05after.orders - b05before.orders === 2 && b05after.logs - b05before.logs === 2, JSON.stringify({ orders: [b05before.orders, b05after.orders], logs: [b05before.logs, b05after.logs] }));
  check('B05 库存按成功开盒次数守恒', b05before.goods1.stock - b05after.goods1.stock === b05after.prizes, `${b05before.goods1.stock} -> ${b05after.goods1.stock}, prizes=${b05after.prizes}`);
  check('B05 幂等记录与成功订单语义一致', b05after.idem - b05before.idem === 1, `${b05before.idem} -> ${b05after.idem}`);
  b05db.close();

  // ---------- L03：JPY 零小数币种、独立会员 C 下单/开盒/重复幂等 ----------
  const l03db = dbOpen();
  const before = {
    c: l03db.prepare('SELECT balance,currency_code FROM member WHERE id=1003').get(),
    goods1: l03db.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(fx.firstGoodsId),
    box: l03db.prepare('SELECT sales_count FROM blind_box WHERE id=92').get(),
  };
  const createC = await request('POST', '/api/order/create', { box_id: 92, buy_count: 1, request_id: `r10-l03-c-${Date.now()}` }, { Authorization: `Bearer ${tokenC}` });
  check('L03 JPY 下单业务成功', createC.body?.code === 200 && createC.body?.data?.currency === 'JPY', JSON.stringify(createC.body));
  const orderNoC = createC.body?.data?.order_no;
  const drawC1 = await request('POST', '/api/order/draw', { order_no: orderNoC }, { Authorization: `Bearer ${tokenC}` });
  check('L03 JPY 开盒业务成功', drawC1.body?.code === 200, JSON.stringify(drawC1.body));
  const drawC2 = await request('POST', '/api/order/draw', { order_no: orderNoC }, { Authorization: `Bearer ${tokenC}` });
  check('L03 重复开盒幂等且返回同结果', drawC2.body?.code === 200 && JSON.stringify(drawC2.body.data) === JSON.stringify(drawC1.body.data), `second=${JSON.stringify(drawC2.body)}`);
  const afterC = {
    member: l03db.prepare('SELECT balance FROM member WHERE id=1003').get(),
    order: l03db.prepare('SELECT status,total_price,unit_price FROM blind_box_order WHERE order_no=?').get(orderNoC),
    logs: l03db.prepare('SELECT COUNT(*) c FROM money_log WHERE member_id=1003 AND ref_no=?').get(orderNoC).c,
    prize: l03db.prepare('SELECT COUNT(*) c FROM prize_record WHERE order_no=?').get(orderNoC).c,
    idem: l03db.prepare("SELECT COUNT(*) c FROM idempotency_log WHERE member_id=1003 AND action='draw' AND request_id=?").get(`draw:${orderNoC}`).c,
  };
  check('L03 JPY 余额按 129 最小单位扣减', before.c.balance - afterC.member.balance === 129, `${before.c.balance} -> ${afterC.member.balance}`);
  check('L03 JPY 订单金额按零小数币种记录', createC.body?.data?.total_price_cents === 129, JSON.stringify(createC.body?.data));
  check('L03 订单/流水/奖品/幂等各一条', afterC.order.status === 2 && afterC.logs === 1 && afterC.prize === 1 && afterC.idem === 1, JSON.stringify(afterC));
  l03db.close();

  const out = {
    runId: RUN_ID,
    identity,
    apiUrl: API_URL,
    timestamp: new Date().toISOString(),
    summary: { total: results.length, passed: results.filter((r) => r.status === 'PASS').length, failed: results.filter((r) => r.status === 'FAIL').length },
    results,
  };
  const outPath = path.join(OUT_DIR, 'r10-b04-b05-l03.json');
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(`EVIDENCE=${outPath}`);
  console.log(`SUMMARY=${JSON.stringify(out.summary)}`);
  process.exit(out.summary.failed > 0 ? 1 : 0);
}

main().catch((e) => { console.error('SCRIPT_ERROR', e.stack || e.message); process.exit(2); });
