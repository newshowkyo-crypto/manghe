// E18：CO sandbox 全链走查（quote→dLocal 回调→COP 入账→开盒→回收→cashout→approved→paid/rejected）
// 与 e2e-smoke 13a-13i 互补：本脚本补 cashout→admin 状态机段（e2e 卡 E12 前只到回收）
// 用法：MX_DB_PATH=… node scripts/sandbox-walkthrough-e18.js → docs/reports/LOOP-E/sandbox-walkthrough.txt
process.env.MX_DB_PATH = process.env.MX_DB_PATH || 'database/blindbox-mx.db';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const crypto = require('crypto');
const out = [];
function step(n, name, ok, detail) { out.push(`${ok ? 'PASS' : 'FAIL'} ${n} ${name}${detail ? ' — ' + detail : ''}`); console.log(`${ok ? '✔' : '✘'} ${n} ${name}`); }

function memDb() {
  const Database = require('better-sqlite3');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, invite_code TEXT UNIQUE, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX', currency_code TEXT DEFAULT 'MXN', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE currency_rate (id INTEGER PRIMARY KEY, from_code TEXT, to_code TEXT, rate REAL, updated_at TEXT)`);
  db.exec(`CREATE TABLE campaign_config (key TEXT PRIMARY KEY, name TEXT, category TEXT, enabled INTEGER DEFAULT 1, config TEXT, budget_total BIGINT DEFAULT 0, budget_used BIGINT DEFAULT 0, updated_at TEXT)`);
  db.exec(`CREATE TABLE campaign_participation (id INTEGER PRIMARY KEY, config_key TEXT, member_id INTEGER, device_fp TEXT, joined_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE campaign_reward_log (id INTEGER PRIMARY KEY, config_key TEXT, member_id INTEGER, amount BIGINT, pool TEXT, biz_ref TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE fair_open_record (id INTEGER PRIMARY KEY, open_id TEXT, member_id INTEGER, box_id INTEGER, server_seed_id INTEGER, client_seed TEXT, nonce INTEGER, ticket TEXT, goods_id INTEGER, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE fair_seed (id INTEGER PRIMARY KEY, server_seed TEXT, seed_hash TEXT, status TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.exec(`CREATE TABLE fair_guarantee_state (id INTEGER PRIMARY KEY, member_id INTEGER, box_id INTEGER, draw_count INTEGER DEFAULT 0, updated_at TEXT)`);
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/007_mx_kyc')(db);
  require('../migrations/019_mxpay_currency')(db);
  require('../migrations/021_country_price')(db);
  require('../migrations/022_commission_currency')(db);
  require('../migrations/023_cashout_country')(db);
  // CO 夹具：盒 8001 COP 64000；两品 64000/64000；COP 汇率
  db.prepare(`INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8001, 'Caja CO', 299, 1, '{"mx":{"price_cents":29900}}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (1, 8001, 'A', null, 'SR', 1, '{"odds_bps":5000,"value_cents":29900,"fulfill_type":"digital","cashout_rate_bps":9200}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, status, mx_meta) VALUES (2, 8001, 'B', null, 'SSR', 1, '{"odds_bps":5000,"value_cents":30000,"fulfill_type":"stock","cashout_rate_bps":9200}')`).run();
  require('../migrations/021_country_price')(db);
  db.prepare("INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('COP', 'USD', 3950, datetime('now'))").run();
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used) VALUES ('first_cashout_boost','Primer retiro','extension',1,'{"bonus_cents":2000}',0,0)`).run();
  db.prepare("INSERT INTO member (id, mobile, balance_mx, prize_cash, status, country_code, currency_code) VALUES (1, '18877770001', 10000000, 0, 1, 'CO', 'COP')").run();
  db.prepare("INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, country_code, currency, created_at, expires_at) VALUES ('PSBX1', 1, 'pse', 64000, 0, 'pending', 'CO', 'COP', datetime('now'), datetime('now','+30 minutes'))").run();
  db.prepare("INSERT INTO fair_seed (server_seed, seed_hash, status, created_at) VALUES ('s1','h','active',datetime('now'))").run();
  return db;
}

async function main() {
  const db = memDb();
  const member = db.prepare("SELECT * FROM member WHERE id=1").get();
  step(1, 'CO 会员夹具（currency=COP, balance=10000000 COP minor）', member.currency_code === 'COP');

  // 2. CO 盒价（country_price 表）
  const pricing = require('../lib/pricing');
  const coPrice = pricing.boxPrice(db, 8001, 'CO');
  step(2, 'CO 盒价表价 64000', coPrice === 64000, `price=${coPrice}`);

  // 3. dLocal MOCK 回调入账（原子事务+幂等）
  const { handleCallback } = require('../routes/callback-dlocal');
  const raw = JSON.stringify({ order_id: 'PSBX1', payment_id: 'DL-SBX-1', status: 'PAID', currency: 'COP', amount: 64000 });
  const date = String(Date.now());
  const hash = crypto.createHmac('sha256', 'dev-dlocal-secret').update('||' + date).digest('hex');
  const res = { status(s) { this.statusCode = s; return this; }, statusCode: 200, json(b) { this.body = b; return this; } };
  await handleCallback(db, { rawBody: Buffer.from(raw), headers: { 'x-date': date, 'x-hash': hash, 'x-login': '', 'x-trans-key': '' } }, res);
  step(3, 'dLocal 回调入账 64000 COP', res.body && res.body.data && res.body.data.credited === 64000 && db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx === 10000000 + 64000, JSON.stringify(res.body && res.body.data));
  const dupRes = { status(s) { return this; }, json(b) { this.body = b; return this; } };
  await handleCallback(db, { rawBody: Buffer.from(raw), headers: { 'x-date': date, 'x-hash': hash, 'x-login': '', 'x-trans-key': '' } }, dupRes);
  step(4, '重推 dup 幂等', dupRes.body && dupRes.body.data && dupRes.body.data.dup === true);

  // 5. 开 CO 盒（本币扣款+本币 value_basis）
  const openService = require('../services/fair/open-service');
  const opened = openService.openBox(db, 1, 8001, 'sb-co-seed', 1, 'CO');
  step(5, 'CO 开盒扣款 64000', opened.spent === 64000, `spent=${opened.spent}`);
  const prize = db.prepare('SELECT id, value_basis, status FROM prize_record WHERE member_id=1 ORDER BY id DESC LIMIT 1').get();
  step(6, 'prize value_basis 本币 64000', prize && prize.value_basis === 64000, JSON.stringify(prize && prize.value_basis));

  // 7. 回收 → prize_cash（COP）
  const recycleLib = require('../lib/recycle');
  const rec = recycleLib.recycle(db, 1, [{ user_goods_id: prize.id }]);
  const recLine = rec.lines[0];
  step(7, 'CO 回收 prize_cash>0（9200bps）', recLine && recLine.cashout === Math.floor(64000 * 0.92), `cashout=${recLine && recLine.cashout}`);
  const pc = db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash;
  step(8, 'prize_cash=COP 回收额', pc === recLine.cashout, `prize_cash=${pc}`);

  // 8. CO cashout 申请（nequi 手机）→ review
  const wallet = require('../lib/wallet');
  const cashoutLib = require('../lib/cashout');
  const ccLib = require('../lib/cashout-country');
  const policy = ccLib.effectivePolicy(db, 'CO');
  const amount = policy.min; // 最低额 COP 2000000？prize_cash 只有 ~58880 → 调低 min 用覆盖层
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('cashout_country', '{"CO":{"fee":1000,"min":50000}}', datetime('now'))`).run();
  const pol2 = ccLib.effectivePolicy(db, 'CO');
  const acctErr = ccLib.validateAccount('CO', '3001234567');
  step(9, 'CO 账号校验+覆盖层 min=50000', acctErr === null && pol2.min === 50000, JSON.stringify(pol2));
  const cashoutId = 'CSBX1';
  db.transaction(() => {
    wallet.debit(db, 1, amount0 = pol2.min + pol2.fee, 'prize_cash', 'cashout', cashoutId);
    db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, country, currency, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 'review', 'CO', 'COP', datetime('now'), datetime('now'))`).run(cashoutId, 1, pol2.min, pol2.fee, '3001234567', 'Test CO', );
  })();
  step(10, 'CO cashout 建单 review（country/currency 落列）', (() => { const r = db.prepare("SELECT status, country, currency FROM cashout WHERE cashout_id='CSBX1'").get(); return r && r.status === 'review' && r.country === 'CO' && r.currency === 'COP'; })());

  // 9. admin approved→paid（MOCK_NEQUI）
  cashoutLib.transition(db, 'CSBX1', 'approved', { admin_id: 1 });
  const paid = cashoutLib.transition(db, 'CSBX1', 'paid', { admin_id: 1 });
  step(11, 'paid MOCK_NEQUI 前缀 NEQ', paid.status === 'paid' && paid.spei_ref.startsWith('NEQ'), `spei_ref=${paid.spei_ref} provider=${paid.provider}`);

  // 10. rejected 路径（第二单）
  db.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, country, currency, created_at, updated_at) VALUES ('CSBX2', 1, 5000, 1000, '3001234567', 'Test', 'review', 'CO', 'COP', datetime('now'), datetime('now'))").run();
  wallet.debit(db, 1, 6000, 'prize_cash', 'cashout', 'CSBX2');
  cashoutLib.transition(db, 'CSBX2', 'rejected', { admin_id: 1, note: 'clabe mismatch' });
  const pcAfter = db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash;
  step(12, 'rejected 全额退回（cashout_refund）', pcAfter === pc - (pol2.min + pol2.fee), `prize_cash=${pcAfter}（CSBX1 paid 后余额不变，CSBX2 扣 6000 退回）`);

  // 报告
  const fs = require('fs');
  const path = require('path');
  const dir = path.resolve(__dirname, '../../../../docs/reports/LOOP-E');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'sandbox-walkthrough.txt'),
    `# sandbox-walkthrough（CO 全链，dLocal MOCK 态）${new Date().toISOString()}\n` + out.join('\n'));
  console.log(`\n[sandbox] ${out.filter((l) => l.startsWith('PASS')).length}/${out.length} PASS → docs/reports/LOOP-E/sandbox-walkthrough.txt`);
  process.exit(out.every((l) => l.startsWith('PASS')) ? 0 : 1);
}
let amount0;
main().catch((e) => { console.error('[sandbox] FATAL', e.message); process.exit(1); });
