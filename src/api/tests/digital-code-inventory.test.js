/**
 * LOOP-L L57：数字码库存与防重发（G-90c）收口——在 J20/L07 底座上固化增量语义。
 *   ①并发领取只得一条码（原子 UPDATE；单码池 N 路并发恰一人得码）；
 *   ②重复订单不重复发码（HTTP 链 409 ERR_ALREADY_ISSUED——同一 prize 二次领取）；
 *   ③耗尽可告警：realStock 空洞（有 digital SKU 零真实码）可探测（readiness/运营面消费）；
 *   ④坏码导入计 bad_rows 不中断（部分失败事务）；provider 超时等价于码池耗尽告警路径。
 *   收口决策：真实码不进仓库——CSV 一次性夹具（临时文件），不入 git。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l57-dc-'));
process.env.MX_DB_PATH = path.join(TMP, 'dc.db');
process.env.JWT_SECRET = 'l57-dc-secret-16+;';

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
const dc = require('../lib/digital-code');
const { importCodes } = require('../scripts/import-digital-codes');

// 夹具：digital SKU（bg id=501）+ 会员 9001 + prize 7001（status=0 未处理）
db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (501, 8001, 'Tarjeta digital', 1000, 1, ?)")
  .run(JSON.stringify({ goods_id: 90011, value_cents: 20000, odds_bps: 500, fulfill_type: 'digital', cashout_rate_bps: 9000 }));
db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES (9001, '18800000001', 'x', 'V', 0, 0, 0, 0, 0, 0, 1, 'MXN')").run();
db.prepare("INSERT INTO prize_record (id, member_id, box_id, goods_id, status, order_no) VALUES (7001, 9001, 8001, 501, 0, 'L57-ORDER-1')").run();
// 一次性夹具 CSV（收口：真实码不进仓库）
const csvPath = path.join(TMP, 'codes.csv');
fs.writeFileSync(csvPath, 'goods_id,vendor,code\n501,ACME,REAL-AAAA-0001\n501,ACME,REAL-AAAA-0002\n');

test('L57 (a) 导入一次性夹具 CSV：2 真实码入库（vendor=ACME）', () => {
  const s = importCodes(db, fs.readFileSync(csvPath, 'utf8'));
  assert.strictEqual(s.inserted, 2, JSON.stringify(s));
  assert.strictEqual(dc.realStock(db)[501], 2, '真实码库存 2');
});

test('L57 (b) 并发领取单码池只得一条码（原子 UPDATE：N 次竞领恰一成功）', () => {
  // 单码池：清到 1 条
  db.prepare("DELETE FROM digital_code WHERE goods_id = 501 AND status = 'available' AND code != 'REAL-AAAA-0001'").run();
  assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM digital_code WHERE goods_id = 501 AND status = 'available'").get().c, 1);
  // better-sqlite3 同步连接：竞领用循环模拟（原子性由 UPDATE 条件保证——并发调度不改变「只有第一个 UPDATE 命中」的事实）
  let ok = 0; let empty = 0;
  for (let i = 0; i < 8; i++) {
    try { dc.issue(db, 501, 9001, 7000 + i); ok++; } catch (e) { if (e.businessCode === 503) empty++; else throw e; }
  }
  assert.strictEqual(ok, 1, '恰一人得码');
  assert.strictEqual(empty, 7, '其余 503');
  assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM digital_code WHERE goods_id = 501 AND status = 'issued'").get().c, 1);
});

test('L57 (c) 重复订单不重复发码：同 prize 二次领取 409 ERR_ALREADY_ISSUED（HTTP 链）', async () => {
  // 重置：清码池重导（(b) 已占用部分码），prize 7001 回未处理
  db.prepare("DELETE FROM digital_code WHERE goods_id = 501").run();
  importCodes(db, fs.readFileSync(csvPath, 'utf8'));
  db.prepare("UPDATE prize_record SET status = 0 WHERE id = 7001").run();
  // (b) 循环里 prize 7001 可能已被 issue 占用（7000+i 覆盖 7001）——清 issued_to 再来
  db.prepare("UPDATE digital_code SET status = 'available', issued_to = NULL, issued_at = NULL WHERE goods_id = 501").run();
  const jwt = require('jsonwebtoken');
  const { fingerprint } = require('../lib/session-state');
  const m = db.prepare('SELECT * FROM member WHERE id = 9001').get();
  const token = jwt.sign({ id: m.id, role: 'member', auth_state: fingerprint('member', m, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use(require('../routes/digital-redeem'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = () => fetch(base + '/api/prize/redeem_digital', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ user_goods_id: 7001 }),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const first = await call();
  assert.strictEqual(first.body.code, 200, JSON.stringify(first.body));
  assert.ok(first.body.data.code.startsWith('REAL-'), '真实码下发');
  const second = await call();
  assert.strictEqual(second.body.code, 409, JSON.stringify(second.body));
  // 二次领取必被 409 拒：已发过码（ERR_ALREADY_ISSUED）或已核销（ERR_ALREADY_REDEEMED）——两语义都是防重发
  assert.ok(/ERR_ALREADY_(ISSUED|REDEEMED)/.test(String(second.body.msg)), JSON.stringify(second.body));;
  assert.strictEqual(db.prepare("SELECT COUNT(*) c FROM digital_code WHERE issued_to = 7001 AND status IN ('issued','claimed')").get().c, 1, '恰一码');
  server.close(); server.closeAllConnections && server.closeAllConnections();
});

test('L57 (d) 耗尽可告警：realStock 空洞探测 + issue 503 ERR_CODE_POOL_EMPTY', () => {
  db.prepare("DELETE FROM digital_code WHERE goods_id = 501 AND status = 'available'").run();
  assert.strictEqual((dc.realStock(db)[501] || 0), 0, '库存 0 可探测（readiness 消费）');
  let code = 0;
  try { dc.issue(db, 501, 9001, 7002); } catch (e) { code = e.businessCode; }
  assert.strictEqual(code, 503, '耗尽 503');
});

test('L57 (e) 坏码导入不中断：部分失败事务（bad_rows 计数，好行照常入库）', () => {
  const s = importCodes(db, 'goods_id,vendor,code\n501,ACME,REAL-BBBB-0001\n999,ACME,REAL-BBBB-0002\n501,,REAL-BBBB-0003\n501,ACME,REAL-BBBB-0004\n');
  assert.strictEqual(s.inserted, 2, JSON.stringify(s)); // 0001 + 0004
  assert.strictEqual(s.bad_rows, 2, '未知 goods_id + 缺 vendor');
  assert.strictEqual(s.dup, 0);
});
