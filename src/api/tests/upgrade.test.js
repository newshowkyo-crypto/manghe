// Upgrade 测试（任务卡 K08）：冻结语义 / RTP 校准 / 守恒审计
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const upgrade = require('../services/fair/upgrade');
const svc = require('../services/fair/upgrade-service');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, goods_level TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, created_at TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, status INTEGER DEFAULT 1, extra_config TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/010_mx_upgrade')(db);
  db.prepare(`INSERT INTO fair_seed (server_seed, seed_hash, status, created_at) VALUES ('up-seed-01', 'h', 'active', datetime('now'))`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (1, 8001, 'Stake Item', 'SR', 1, '{"odds_bps":5000,"value_cents":10000,"fulfill_type":"digital"}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (2, 8001, 'Target A', 'SSR', 1, '{"odds_bps":5000,"value_cents":10500,"fulfill_type":"digital"}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, goods_level, status, mx_meta) VALUES (3, 8001, 'Target B', 'SSR', 1, '{"odds_bps":5000,"value_cents":20000,"fulfill_type":"stock"}')`).run();
  db.prepare(`INSERT INTO prize_record (id, order_no, member_id, box_id, goods_id, goods_name, status, value_basis) VALUES (10, 'O1', 1, 8001, 1, 'Stake Item', 0, 10000)`).run();
  db.prepare('INSERT INTO member (id, status) VALUES (1, 1)').run();
  return db;
}

test('冻结语义：chance = min(0.9×stake/target, 0.85) + target 下限 1.05', () => {
  assert.strictEqual(upgrade.upgradeChance(10000, 20000), 0.45); // 0.9×10/20
  assert.strictEqual(upgrade.upgradeChance(10000, 10500), 0.85); // 0.8571 被 cap 0.85 封顶
  assert.throws(() => upgrade.runUpgrade({ stakeUsd: 100, targetUsd: 100, serverSeed: 's', clientSeed: 'c', nonce: 1 }), /ERR_TARGET_TOO_LOW/);
  assert.throws(() => upgrade.runUpgrade({ stakeUsd: 0, targetUsd: 200, serverSeed: 's', clientSeed: 'c', nonce: 1 }), /ERR_BAD_STAKE/);
  assert.throws(() => upgrade.runUpgrade({ stakeUsd: 100, targetUsd: 200, serverSeed: 's', clientSeed: 'c', nonce: 1, mult: 1.2 }), /ERR_BAD_UPGRADE_PARAMS/);
});

test('roll 全流程：win/lose 双态审计 + 原品锁定', () => {
  const db = memDb();
  const r = svc.roll(db, 1, 10, 3, 'up-client-1');
  assert.ok([true, false].includes(r.win));
  const rec = db.prepare('SELECT * FROM mx_upgrade_record WHERE record_id = ?').get(r.record_id);
  assert.strictEqual(rec.win, r.win ? 1 : 0);
  assert.strictEqual(rec.stake_cents, 10000);
  assert.strictEqual(rec.chance_bps, Math.round(r.chance_bps));
  // 原品已锁定（status=1）
  assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = 10').get().status, 1);
  if (r.win) {
    // 获得目标 B（value_basis=20000；差额 10000 平台收益账在 record 可算）
    const np = db.prepare("SELECT value_basis FROM prize_record WHERE order_no = ?").get(r.record_id);
    assert.strictEqual(np.value_basis, 20000);
  }
  // 二次 roll 同原品 → 409
  assert.throws(() => svc.roll(db, 1, 10, 3, 'again'), /El artículo no existe o ya fue procesado|ERR_PRIZE_LOCKED/); // N27：中文文案译西语（G-61）；已锁品 getPrize 404
});

test('RTP 校准：大样本 win 频率 ≈ 公示 chance（±1.5%）', () => {
  // 确定性内核：chance=0.45 时统计 win 比例（nonce 递增走满 seed 空间）
  let wins = 0;
  const N = 4000;
  for (let n = 1; n <= N; n++) {
    const r = upgrade.runUpgrade({ stakeUsd: 10, targetUsd: 20, serverSeed: 'rtp-seed-01', clientSeed: 'rtp', nonce: n });
    if (r.win) wins++;
  }
  const ratio = wins / N;
  assert.ok(Math.abs(ratio - 0.45) < 0.015, `win 频率 ${ratio} 偏离 chance 0.45`);
});

test('quote：targets 升序候选', () => {
  const db = memDb();
  const q = svc.quote(db, 10, 1, 3); // prizeId=10, memberId=1, targetBgId=3 (Target B 20000)
  assert.strictEqual(q.chance_bps, 4500);
  const t = svc.targets(db, 10000);
  assert.deepStrictEqual(t.map((x) => x.bg_id), [2, 3]); // ≥10500 升序
});
