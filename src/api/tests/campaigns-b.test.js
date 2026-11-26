// 活动实现 B 测试（任务卡 J28）：签到链路/盒雨并发/首提加速/时段
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const campaigns = require('../lib/campaigns');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  const ins = db.prepare('INSERT INTO member (id, status) VALUES (?, 1)');
  for (let i = 1; i <= 40; i++) ins.run(i);
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used) VALUES ('signin_ladder','Escalera','extension',1,'{"days":7,"day7_cash_cents":5000}',0,0)`).run();
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used) VALUES ('box_rain','Lluvia','extension',1,'{"per_round":20,"at_minutes":[0],"value_cents":9900}',0,0)`).run();
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used) VALUES ('first_cashout_boost','Primer retiro','extension',1,'{"bonus_cents":2000}',0,0)`).run();
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used) VALUES ('double_hours','Horas','extension',1,'{"slots":[{"start":"00:00","end":"23:59"}],"double_rate_bps":10000,"max_cents":20000}',0,0)`).run();
  return db;
}

const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

test('signin 7-day streak grants MX$50 on day 7', async () => {
  const db = memDb();
  const mod = campaigns.modules.signin_ladder;
  for (let i = 6; i >= 1; i--) {
    db.prepare(`INSERT INTO campaign_participation (config_key, member_id, device_fp, joined_at) VALUES ('signin_ladder', 1, NULL, ?)`).run(day(i) + 'T12:00:00.000Z');
    db.prepare(`INSERT INTO campaign_reward_log (config_key, member_id, amount, pool, biz_ref, created_at) VALUES ('signin_ladder', 1, 0, 'balance', ?, ?)`).run('signin:' + day(i), day(i) + 'T12:00:00.000Z');
  }
  const r = await mod.handler({ db, memberId: 1 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.streak, 7);
  assert.strictEqual(r.day7_granted, 5000);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id = 1').get().balance_mx, 5000);
});

test('signin streak resets after 3-day gap', async () => {
  const db = memDb();
  db.prepare(`INSERT INTO campaign_participation (config_key, member_id, device_fp, joined_at) VALUES ('signin_ladder', 2, NULL, ?)`).run(day(3) + 'T12:00:00.000Z');
  db.prepare(`INSERT INTO campaign_reward_log (config_key, member_id, amount, pool, biz_ref, created_at) VALUES ('signin_ladder', 2, 0, 'balance', ?, ?)`).run('signin:' + day(3), day(3) + 'T12:00:00.000Z');
  const r = await campaigns.modules.signin_ladder.handler({ db, memberId: 2 });
  assert.strictEqual(r.streak, 1);
});

test('signin same-day duplicate rejected', async () => {
  const db = memDb();
  await campaigns.modules.signin_ladder.handler({ db, memberId: 3 });
  const r2 = await campaigns.modules.signin_ladder.handler({ db, memberId: 3 });
  assert.strictEqual(r2.reason, 'already_today');
});

test('box_rain: 30 claim 20 slots, no oversell', async () => {
  const db = memDb();
  // K14 资格前置：当日 ≥1 次开盒
  for (let i = 1; i <= 30; i++) {
    db.prepare(`INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at) VALUES (?, ?, 8009, 1, 'c', ?, 5, 1, datetime('now'))`).run('O' + i, i, i);
  }
  const results = await Promise.allSettled(
    Array.from({ length: 30 }, (_, i) => Promise.resolve().then(() => campaigns.modules.box_rain.claim({ db, memberId: i + 1 })))
  );
  const granted = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
  const empty = results.filter((r) => r.status === 'fulfilled' && r.value.reason === 'round_empty').length;
  assert.strictEqual(granted, 20);
  assert.strictEqual(empty, 10);
  const remaining = JSON.parse(db.prepare(`SELECT config FROM campaign_config WHERE key LIKE 'rain:%'`).all()[0].config).remaining;
  assert.strictEqual(remaining, 0);
});

test('box_rain same member re-claim rejected', async () => {
  const db = memDb();
  db.prepare(`INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at) VALUES ('O1', 1, 8009, 1, 'c', 1, 5, 1, datetime('now'))`).run();
  await campaigns.modules.box_rain.claim({ db, memberId: 1 });
  const r2 = await campaigns.modules.box_rain.claim({ db, memberId: 1 });
  assert.strictEqual(r2.reason, 'already_claimed');
});

test('first_cashout_boost: 申请只判定不发钱（D06），paid 终态才发放一次', async () => {
  const db = memDb();
  require('../migrations/016_mx_cashout_boost')(db); // cashout.first_boost 列
  const r1 = await campaigns.modules.first_cashout_boost.handler({ db, memberId: 1 });
  assert.strictEqual(r1.feeWaived, true);
  assert.strictEqual(r1.firstBoost, true);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 0, '申请时零发放（D06 修正：原申请即发 MX$20）');
  // 建首单（打标）→ paid 终态发放一次
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, first_boost) VALUES ('CB1', 1, 20000, 0, '002180000000000009', 'Juan', 'review', 1)`).run();
  const cashoutLib = require('../lib/cashout');
  cashoutLib.transition(db, 'CB1', 'approved', { admin_id: 1 });
  cashoutLib.transition(db, 'CB1', 'paid', { admin_id: 1 });
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 2000, 'paid 时加成入 balance');
  const rlog = db.prepare("SELECT count(*) c FROM campaign_reward_log WHERE config_key='first_cashout_boost' AND biz_ref='first_cashout:CB1'").get().c;
  assert.strictEqual(rlog, 1, 'bizRef 带 cashout_id，单次发放');
  // 非首单：handler 不再豁免
  const r2 = await campaigns.modules.first_cashout_boost.handler({ db, memberId: 1 });
  assert.strictEqual(r2.feeWaived, false);
});

test('double_hours: slot grant with cap', async () => {
  const db = memDb();
  const r = await campaigns.modules.double_hours.handler({ db, memberId: 1, depositAmount: 30000 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.granted, 20000);
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 20000);
});

test('signin 连击跨时段稳定：昨日 00:01Z / 23:59Z 签到，今日任意时刻 streak 均续接（终审回归）', async () => {
  // J28 缺陷：毫秒差算法在 UTC 午前把「昨日 12:00Z 后签到」误判 gap=0 清零——改日历日差后两个极端锚点都应为 streak 2
  for (const anchor of ['T00:01:00.000Z', 'T23:59:00.000Z']) {
    const db = memDb();
    const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    db.prepare(`INSERT INTO campaign_participation (config_key, member_id, device_fp, joined_at) VALUES ('signin_ladder', 3, NULL, ?)`).run(y + anchor);
    db.prepare(`INSERT INTO campaign_reward_log (config_key, member_id, amount, pool, biz_ref, created_at) VALUES ('signin_ladder', 3, 0, 'balance', ?, ?)`).run('signin:' + y, y + anchor);
    const r = await campaigns.modules.signin_ladder.handler({ db, memberId: 3 });
    assert.strictEqual(r.streak, 2, `昨日 ${anchor} 签到今日应续接为 2（日历日差）`);
  }
});
