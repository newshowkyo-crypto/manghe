// 活动实现 A 测试（任务卡 J27）：9 项每项正向+边界
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const campaigns = require('../lib/campaigns');
const engine = require('../lib/campaign-engine');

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
  db.prepare("INSERT INTO member (id, status) VALUES (1, 1)").run();
  db.prepare("INSERT INTO member (id, status, created_at) VALUES (2, 1, datetime('now','-48 hours'))").run();
  db.prepare("INSERT INTO blind_box (id, name, price, status) VALUES (8009, 'Caja', 99, 1)").run();
  db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, status, mx_meta) VALUES (1, 8009, 'P', 1, ?)")
    .run(JSON.stringify({ odds_bps: 10000, value_cents: 10000, fulfill_type: 'digital', cashout_rate_bps: 9200 }));
  // 灌 9 项活动配置（与 seed-campaign-defaults 同 key 同参数语义的最小集）
  const defs = [
    { key: 'freebox', name: 'Caja gratis', category: 'coldstart', config: { box_id: 8009, reward_type: 'free_draw', value_cents: 500 } },
    { key: 'first_deposit_bonus', name: '100% primera recarga', category: 'coldstart', config: { min_deposit_cents: 10000, bonus_rate_bps: 10000, max_bonus_cents: 10000, frequency: 'once_member' } },
    { key: 'first_open_cash', name: 'MX$20 primera apertura', category: 'coldstart', config: { cash_cents: 2000 } },
    { key: 'deposit_double_24h', name: '+50% 24h', category: 'coldstart', config: { window_hours: 24, extra_rate_bps: 5000, max_extra_cents: 5000 } },
    { key: 'deposit_tiers', name: 'Escalones', category: 'evergreen', config: { tiers: [ { min_cents: 10000, rate_bps: 1000 }, { min_cents: 30000, rate_bps: 1500 }, { min_cents: 50000, rate_bps: 2000 } ] } },
    { key: 'combo_multiplier', name: 'Rachas', category: 'evergreen', config: { counts: [3, 5, 10], boost_bps: 200 } },
    { key: 'recycle_reopen', name: 'Recicla +5%', category: 'evergreen', config: { bonus_rate_bps: 500, window_minutes: 10 } },
    { key: 'daily_free_box', name: 'Caja diaria', category: 'evergreen', config: { require_dwell_seconds: 30, value_cents: 500 } },
    { key: 'kol_room', name: 'Caja KOL', category: 'evergreen', config: { boost_bps: 300 } },
    { key: 'signin_ladder', name: 'Escalera 7 días', category: 'extension', config: { days: 7, day7_cash_cents: 5000 } },
    { key: 'double_hours', name: 'Horas dobles', category: 'extension', config: { slots: [ { start: '12:00', end: '14:00' } ], double_rate_bps: 10000, max_cents: 20000 } },
    { key: 'box_rain', name: 'Lluvia de cajas', category: 'extension', config: { per_round: 20, at_minutes: [0, 30], value_cents: 9900 } },
    { key: 'rolling_gold', name: 'Oro rodante', category: 'extension', config: { window_minutes: 5, boost_bps: 5000, max_bonus_cents: 10000 } },
    { key: 'comeback_bomb', name: 'Caja de regreso', category: 'extension', config: { inactive_days: 7, cash_cents: 3000, once_per_days: 30 } },
    { key: 'first_cashout_boost', name: 'Primer retiro sin comisión', category: 'extension', config: { bonus_cents: 2000 } },
  ];
  const ins = db.prepare('INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used) VALUES (?,?,?,?,?,0,0)');
  for (const d of defs) ins.run(d.key, d.name, d.category, 1, JSON.stringify(d.config));
  return db;
}

const bal = (db, id) => db.prepare('SELECT balance_mx b FROM member WHERE id = ?').get(id).b;

test('freebox：正向 + device 日频控', async () => {
  const db = memDb();
  const r1 = await campaigns.modules.freebox.handler({ db, memberId: 1, deviceFp: 'dA' });
  assert.strictEqual(r1.ok, true);
  const r2 = await campaigns.modules.freebox.handler({ db, memberId: 2, deviceFp: 'dA' });
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.reason, 'daily_device_limit');
});

test('first_open_cash：首开发放 + 二次不发', async () => {
  const db = memDb();
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id) VALUES ('F1', 1, 8009, 1, 'c', 1, 50000000, 1)").run();
  const r = await campaigns.modules.first_open_cash.onFirstOpen(db, 1);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.granted, 2000);
  db.prepare("INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id) VALUES ('F2', 1, 8009, 1, 'c', 2, 50000001, 1)").run();
  const r2 = await campaigns.modules.first_open_cash.onFirstOpen(db, 1);
  assert.strictEqual(r2, null);
});

test('deposit_double_24h：窗口内 +50%；窗口外拒绝', async () => {
  const db = memDb();
  const r = await campaigns.modules.deposit_double_24h.handler({ db, memberId: 1, depositAmount: 20000 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.granted, 5000); // 50%＝10000 但被 max_extra_cents=5000 封顶
  const r2 = await campaigns.modules.deposit_double_24h.handler({ db, memberId: 2, depositAmount: 20000 }); // 注册 48h
  assert.strictEqual(r2.reason, 'window_expired');
});

test('deposit_tiers：命中最高档 15%（300 分档）+ 当日档位去重', async () => {
  const db = memDb();
  const r = await campaigns.modules.deposit_tiers.handler({ db, memberId: 1, depositAmount: 30000 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.granted, 4500); // 30000 × 15%
  const r2 = await campaigns.modules.deposit_tiers.handler({ db, memberId: 1, depositAmount: 30000 });
  assert.strictEqual(r2.reason, 'daily_tier_limit');
});

test('combo_multiplier：第 3/10 抽加成', async () => {
  const db = memDb();
  const results = Array.from({ length: 10 }, (_, i) => ({ value_cents: 10000, goods_id: 1 }));
  const r = await campaigns.modules.combo_multiplier.onOpen(db, 1, 10, results, 10000, 8009);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.granted.length, 3); // draw 3 + draw 5 + draw 10
  assert.strictEqual(r.granted[0].bonus, 200); // 10000 × 2%
});

test('recycle_reopen：回收后 10 分钟内开盒 +5%；超窗拒绝', async () => {
  const db = memDb();
  db.prepare("INSERT INTO campaign_participation (config_key, member_id, device_fp, joined_at) VALUES ('recycle_reopen', 1, NULL, datetime('now'))").run();
  const r = await campaigns.modules.recycle_reopen.handler({ db, memberId: 1, boxPriceCents: 10000 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.granted, 500);
  db.prepare("UPDATE campaign_participation SET joined_at = datetime('now', '-20 minutes') WHERE member_id = 1").run();
  const r2 = await campaigns.modules.recycle_reopen.handler({ db, memberId: 1, boxPriceCents: 10000 });
  assert.strictEqual(r2.reason, 'window_expired');
});

test('daily_free_box：停留 30s 正向 + 30s 以下拒 + 日频控', async () => {
  const db = memDb();
  assert.strictEqual((await campaigns.modules.daily_free_box.handler({ db, memberId: 1, dwellSeconds: 10 })).reason, 'dwell_invalid');
  const r = await campaigns.modules.daily_free_box.handler({ db, memberId: 1, dwellSeconds: 45 });
  assert.strictEqual(r.ok, true);
  const r2 = await campaigns.modules.daily_free_box.handler({ db, memberId: 1, dwellSeconds: 45 });
  assert.strictEqual(r2.reason, 'daily_member_limit');
});

test('kol_room：非 KOL 归因拒绝；归因匹配发放', async () => {
  const db = memDb();
  db.prepare("UPDATE blind_box SET extra_config = ? WHERE id = 8009").run(JSON.stringify({ kol_room: { ref_code: 'KOL9' } }));
  const r = await campaigns.modules.kol_room.handler({ db, memberId: 1, boxId: 8009, boxPriceCents: 10000 });
  assert.strictEqual(r.reason, 'not_kol_traffic');
  db.prepare("INSERT INTO attribution (click_id, ref_code, member_id, landing) VALUES ('org_kol', 'KOL9', 1, 'main')").run();
  const r2 = await campaigns.modules.kol_room.handler({ db, memberId: 1, boxId: 8009, boxPriceCents: 10000 });
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(r2.granted, 300); // 3%
});

test('first_deposit_bonus handler 状态查询 + listForUser', async () => {
  const db = memDb();
  const r = await campaigns.modules.first_deposit_bonus.handler({ db, memberId: 1 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.already, false);
  const list = campaigns.listForUser(db, 1);
  assert.strictEqual(list.length, 15); // 9 项 J27 + 6 项 J28（signin/double_hours/box_rain/rolling_gold/comeback/first_cashout）
  assert.ok(list.every((c) => c.enabled === true));
});

test('发放只入 balance（全 handler 断言）', async () => {
  const src = ['freebox', 'first-open-cash', 'deposit-double-24h', 'deposit-tiers', 'combo-multiplier', 'recycle-reopen', 'daily-free-box', 'kol-room']
    .map((f) => fs.readFileSync(path.resolve(__dirname, '../lib/campaigns/' + f + '.js'), 'utf-8')).join('\n');
  assert.ok(!/SET\s+prize_cash|INTO\s+prize_cash/.test(src)); // 活动发放绝不进 prize_cash（红线 A1）
});
