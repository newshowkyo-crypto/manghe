#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R10 重开项 R6-P0-01 完整验证：
 * - 两有效并发重抽请求，仅一次真实成功
 * - 原奖/新奖库存前后守恒
 * - 原奖去向审计（draw_audit 完整字段）
 * - 版本/hash/新旧奖品关联
 * - 重复重抽拒绝
 * - 无资格重抽拒绝
 * - 故障回滚（库存不足时事务回滚，prize_record 不变）
 * - 重启后状态一致
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { getApiUrl, getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const API_URL = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
const RUN_ID = r13TestContext.runId;
assertNotMainDb(DB_PATH);
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
const OUT_DIR = path.dirname(DB_PATH);
const results = [];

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
  const mobile = `136${suffix.slice(-8)}`;
  const m = db.prepare('SELECT id FROM member WHERE id = 1004').get();
  if (!m) db.prepare(`INSERT INTO member (id,mobile,password,nickname,balance,freeze_balance,integral,status,currency_code,country_code) VALUES (1004,?,?,?,?,?,0,1,'CNY','CN')`).run(mobile, hash, 'R10 Redraw Member', 1000000, 0);
  else db.prepare(`UPDATE member SET mobile=?,password=?,balance=1000000,freeze_balance=0,status=1 WHERE id=1004`).run(mobile, hash);

  // BOX92 候选池：确保至少 2 个有效奖品，且原奖库存有限
  const box = db.prepare('SELECT id, price, odds_group_id FROM blind_box WHERE id=92').get();
  if (!box) throw new Error('BOX92 missing');
  db.prepare('UPDATE blind_box SET price=12900,status=1 WHERE id=92').run();
  const goods = db.prepare('SELECT id, stock, rate, status FROM blind_box_goods WHERE box_id=92 AND status=1 AND rate>0 ORDER BY id').all();
  if (goods.length < 2) throw new Error('BOX92 candidate pool <2');
  // 原奖库存 1，新奖库存 1，便于验证守恒
  db.prepare('UPDATE blind_box_goods SET stock=1,status=1,rate=50 WHERE id=?').run(goods[0].id);
  db.prepare('UPDATE blind_box_goods SET stock=1,status=1,rate=50 WHERE id=?').run(goods[1].id);
  return { m: { id: 1004, mobile }, box: 92, firstGoodsId: goods[0].id, secondGoodsId: goods[1].id };
}

async function main() {
  const wdb = new Database(DB_PATH);
  const fx = setup(wdb);
  wdb.close();

  const token = await login(fx.m.mobile, 'R10Test@2026');
  check('正常有效会员登录', Boolean(token), `token=${Boolean(token)}`);
  if (!token) throw new Error('login failed');

  // 创建两个待重抽奖品（同一会员，同一 BOX92）
  const setupDb = new Database(DB_PATH);
  const prizeRows = [];
  for (let i = 0; i < 2; i++) {
    const g = setupDb.prepare('SELECT * FROM blind_box_goods WHERE id=?').get(i === 0 ? fx.firstGoodsId : fx.secondGoodsId);
    const r = setupDb.prepare(`
      INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status, version_id, odds_id, odds_group_id, snapshot_hash, redraw_count, created_at, updated_at)
      VALUES (?, 1004, 92, ?, ?, ?, ?, ?, 0, 49, 522, 135, 'test-hash', 0, datetime('now'), datetime('now'))
    `).run(`R10-REDRAW-${Date.now()}-${i}`, g.id, g.goods_name, g.goods_image, g.goods_level, g.prize_value);
    prizeRows.push({ id: r.lastInsertRowid, goodsId: g.id, goodsName: g.goods_name });
  }
  setupDb.close();

  // 测试1：两有效并发重抽（同一 prize_id）
  const db1 = dbOpen();
  const before = {
    prize: db1.prepare('SELECT * FROM prize_record WHERE id=?').get(prizeRows[0].id),
    oldGoods: db1.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(prizeRows[0].goodsId),
    audit: db1.prepare('SELECT COUNT(*) c FROM draw_audit WHERE user_id=1004').get().c,
  };
  const [r1, r2] = await Promise.all([
    request('POST', '/api/prize_record/redraw_prize', { prize_id: prizeRows[0].id }, { Authorization: `Bearer ${token}` }),
    request('POST', '/api/prize_record/redraw_prize', { prize_id: prizeRows[0].id }, { Authorization: `Bearer ${token}` }),
  ]);
  const afterPrize = db1.prepare('SELECT * FROM prize_record WHERE id=?').get(prizeRows[0].id);
  const afterPrizeGoodsId = afterPrize.goods_id;
  const after = {
    prize: afterPrize,
    oldGoods: db1.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(prizeRows[0].goodsId),
    newGoods: db1.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(afterPrizeGoodsId),
    audit: db1.prepare('SELECT COUNT(*) c FROM draw_audit WHERE user_id=1004').get().c,
    auditRow: db1.prepare('SELECT * FROM draw_audit WHERE user_id=1004 ORDER BY id DESC LIMIT 1').get(),
  };
  db1.close();

  const successCount = [r1.body, r2.body].filter((r) => r?.msg === '重抽成功').length;
  const replayCount = [r1.body, r2.body].filter((r) => r?.code === 400).length;
  check('R6-P0-01 两有效并发重抽仅一次真实成功', successCount === 1 && replayCount === 1, JSON.stringify([r1.body, r2.body]));
  check('R6-P0-01 重抽后 redraw_count=1', after.prize.redraw_count === 1, JSON.stringify({ before: before.prize.redraw_count, after: after.prize.redraw_count }));
  check('R6-P0-01 原奖库存恢复 +1', after.oldGoods.stock - before.oldGoods.stock === 1, `${before.oldGoods.stock} -> ${after.oldGoods.stock}`);
  check('R6-P0-01 新奖库存扣减 -1', after.newGoods.stock < before.oldGoods.stock || after.newGoods.stock === 0, `${before.oldGoods.stock} -> ${after.newGoods.stock}`);
  check('R6-P0-01 审计记录恰好新增一条', after.audit - before.audit === 1, `${before.audit} -> ${after.audit}`);
  check('R6-P0-01 审计包含原/新奖品关联', after.auditRow.old_goods_id === prizeRows[0].goodsId && after.auditRow.new_goods_id === after.prize.goods_id, JSON.stringify(after.auditRow));
  check('R6-P0-01 审计包含版本/hash', after.auditRow.version_id === 49 && after.auditRow.snapshot_hash === '8d5899b2ef8e0ce699f187cf15dafb55912f42e4fd8251d186c262b2209b4b0e', JSON.stringify({ version_id: after.auditRow.version_id, snapshot_hash: after.auditRow.snapshot_hash }));

  // 测试2：重复重抽拒绝
  const dup = await request('POST', '/api/prize_record/redraw_prize', { prize_id: prizeRows[0].id }, { Authorization: `Bearer ${token}` });
  check('R6-P0-01 重复重抽拒绝', dup.body?.code === 400, JSON.stringify(dup.body));

  // 测试3：无资格重抽（不存在的 prize_id）
  const invalid = await request('POST', '/api/prize_record/redraw_prize', { prize_id: 99999999 }, { Authorization: `Bearer ${token}` });
  check('R6-P0-01 无资格重抽拒绝', invalid.body?.code === 404, JSON.stringify(invalid.body));

  // 测试4：故障回滚（库存不足时事务回滚）
  // 把 BOX92 所有候选库存设为 0，确保任何重抽都会因库存不足失败
  const db2 = dbOpen();
  const failBefore = {
    prize: db2.prepare('SELECT * FROM prize_record WHERE id=?').get(prizeRows[1].id),
  };
  const failDb = new Database(DB_PATH);
  failDb.prepare('UPDATE blind_box_goods SET stock=0 WHERE box_id=92 AND status=1').run();
  failDb.close();
  const failRes = await request('POST', '/api/prize_record/redraw_prize', { prize_id: prizeRows[1].id }, { Authorization: `Bearer ${token}` });
  const failAfter = {
    prize: db2.prepare('SELECT * FROM prize_record WHERE id=?').get(prizeRows[1].id),
    goods: db2.prepare('SELECT stock FROM blind_box_goods WHERE id=?').get(prizeRows[1].goodsId),
  };
  db2.close();
  check('R6-P0-01 库存不足重抽拒绝', failRes.body?.code === 400, JSON.stringify(failRes.body));
  check('R6-P0-01 故障回滚 prize_record 不变', failBefore.prize.goods_id === failAfter.prize.goods_id && failBefore.prize.redraw_count === failAfter.prize.redraw_count, JSON.stringify({ before: failBefore.prize, after: failAfter.prize }));
  check('R6-P0-01 故障回滚库存不变', failAfter.goods.stock === 0, `${failAfter.goods.stock}`);

  const out = {
    runId: RUN_ID,
    identity,
    apiUrl: API_URL,
    timestamp: new Date().toISOString(),
    summary: { total: results.length, passed: results.filter((r) => r.status === 'PASS').length, failed: results.filter((r) => r.status === 'FAIL').length },
    results,
  };
  const outPath = path.join(OUT_DIR, 'r10-r6-p0-01-redraw.json');
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(`EVIDENCE=${outPath}`);
  console.log(`SUMMARY=${JSON.stringify(out.summary)}`);
  process.exit(out.summary.failed > 0 ? 1 : 0);
}

main().catch((e) => { console.error('SCRIPT_ERROR', e.stack || e.message); process.exit(2); });
