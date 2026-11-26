// E10：佣金/活动多币种（跨币解冻折算 / amounts_by_country）
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const agency = require('../lib/agency');
const engine = require('../lib/campaign-engine');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, invite_code TEXT UNIQUE, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX', currency_code TEXT DEFAULT 'MXN', updated_at TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  db.exec(`CREATE TABLE currency_rate (id INTEGER PRIMARY KEY, from_code TEXT, to_code TEXT, rate REAL, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_image TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  require('../migrations/022_commission_currency')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  db.prepare("INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('MXN', 'USD', 18.5, datetime('now'))").run();
  db.prepare("INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('COP', 'USD', 3950, datetime('now'))").run();
  db.prepare("INSERT INTO currency_rate (from_code, to_code, rate, updated_at) VALUES ('CLP', 'USD', 950, datetime('now'))").run();
  const ins = db.prepare('INSERT INTO member (id, invite_code, balance, currency_code, status) VALUES (?, ?, 0, ?, 1)');
  ins.run(1, 'AGT-A', 'MXN'); // 上级 A（MXN）
  ins.run(2, 'STA-B', 'MXN');
  ins.run(3, 'PLY-C', 'MXN');
  ins.run(4, 'PLY-D', 'COP'); // 下级 D（COP，哥伦比亚）
  agency.bindRelation(db, 2, 'AGT-A'); // B←A
  agency.bindRelation(db, 3, 'STA-B'); // C←B
  agency.bindRelation(db, 4, 'PLY-C'); // D←C
  return db;
}

test('E10：佣金按下级币种记账（COP 台账行）+ MX 同币回归', () => {
  const db = memDb();
  const rows = agency.onNetDeposit(db, 4, 10000000, 'COP'); // D 充值 COP 1000 万
  assert.strictEqual(rows.length, 3);
  const ledger = db.prepare("SELECT DISTINCT currency FROM commission_ledger_mx WHERE from_member_id=4").get();
  assert.strictEqual(ledger.currency, 'COP', '台账币种=下级充值币种');
  assert.strictEqual(rows[0].commission, 3000000, 'L1 30% bps 不变（本币口径）');
  const r2 = agency.onNetDeposit(db, 3, 100000, 'MXN');
  const cur2 = db.prepare("SELECT DISTINCT currency FROM commission_ledger_mx WHERE from_member_id=3").get();
  assert.strictEqual(cur2.currency, 'MXN');
  assert.strictEqual(r2[0].commission, 30000);
});

test('E10：跨币解冻——COP 佣金折算 MXN 上级 floor 入账', () => {
  const db = memDb();
  agency.onNetDeposit(db, 4, 10000000, 'COP'); // L1=C（C 是 MXN）
  // 300 万 COP（minor/整币）= USD 759.4937 → ×18.5 = 14050.6329 MXN major → ×100 minor → floor 1405063
  db.prepare("UPDATE commission_ledger_mx SET unfreeze_at = datetime('now','-25 hours')").run();
  const r = agency.unlockDue(db);
  assert.strictEqual(r.settled, 3);
  const cBal = db.prepare("SELECT balance_mx FROM member WHERE id=3").get().balance_mx;
  assert.strictEqual(cBal, 1405063, `seed 汇率折算 floor（实际 ${cBal}）`);
});

test('E10：amounts_by_country 国别金额覆盖（无配置走原值）', () => {
  const db = memDb();
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used)
              VALUES ('day7_t','Test','extension',1,'{"day7_cash_cents":5000,"amounts_by_country":{"CO":60000}}',0,0)`).run();
  const gMX = engine.grant(db, 'day7_t', 1, 5000, { country: 'MX' });
  assert.strictEqual(gMX.granted, 5000, '无 CO 配置国走原值');
  const gCO = engine.grant(db, 'day7_t', 2, 5000, { country: 'CO' });
  assert.strictEqual(gCO.granted, 60000, 'CO 覆盖金额');
  const gNO = engine.grant(db, 'day7_t', 3, 5000, {});
  assert.strictEqual(gNO.granted, 5000, '不传 country 走原值');
});
