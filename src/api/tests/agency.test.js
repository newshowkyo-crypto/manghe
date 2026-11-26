// 三级裂变佣金测试（任务卡 J10）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const fsMod = fs;
const agency = require('../lib/agency');

function memDb() {
  const db = new Database(':memory:');
  db.exec(fsMod.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  // 最小 member 表（测试内建，避免拉整个 schema）
  db.exec(`CREATE TABLE member (
    id INTEGER PRIMARY KEY, mobile TEXT, invite_code TEXT UNIQUE,
    balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, currency_code TEXT DEFAULT 'MXN', updated_at TEXT)`);
  return db;
}

function seedMembers(db) {
  // A(代理) ← B(站长) ← C(玩家) 链 + D 新玩家挂 C 下
  const ins = db.prepare('INSERT INTO member (id, invite_code, balance, status) VALUES (?,?,?,1)');
  ins.run(1, 'AGT-A', 0); ins.run(2, 'STA-B', 0); ins.run(3, 'PLY-C', 0); ins.run(4, 'PLY-D', 0);
  agency.bindRelation(db, 2, 'AGT-A'); // B 上级 A → level1
  agency.bindRelation(db, 3, 'STA-B'); // C 上级 B → level2
  agency.bindRelation(db, 4, 'PLY-C'); // D 上级 C → level3
  return db;
}

test('三级分佣金额正确（净充 100000 分 → 30000/10000/5000 frozen）', () => {
  const db = seedMembers(memDb());
  const rows = agency.onNetDeposit(db, 4, 100000);
  assert.strictEqual(rows.length, 3);
  assert.deepStrictEqual(rows.map((r) => [r.level, r.commission, r.status]), [
    [1, 30000, 'frozen'], [2, 10000, 'frozen'], [3, 5000, 'frozen'],
  ]);
  const ledger = db.prepare('SELECT * FROM commission_ledger_mx ORDER BY member_id').all();
  assert.ok(ledger.every((l) => l.status === 'frozen' && l.unfreeze_at));
  // 冻结期不得入 balance（红线 A1）
  const balances = db.prepare('SELECT id, balance_mx AS balance FROM member ORDER BY id').all();
  assert.ok(balances.every((m) => m.balance === 0));
});

test('冻结 24h 内 unlockDue 不动、到期后入 balance + settled', () => {
  const db = seedMembers(memDb());
  agency.onNetDeposit(db, 4, 100000);
  let r = agency.unlockDue(db);
  assert.strictEqual(r.settled, 0); // 未到期
  // 手动把 unfreeze_at 拨到过去（时间模拟）
  db.prepare("UPDATE commission_ledger_mx SET unfreeze_at = datetime('now','-25 hours')").run();
  r = agency.unlockDue(db);
  assert.strictEqual(r.settled, 3);
  assert.strictEqual(r.credited, 45000);
  const bal = Object.fromEntries(db.prepare('SELECT id, balance_mx AS balance FROM member').all().map((m) => [m.id, m.balance]));
  assert.strictEqual(bal[3], 30000); // C = D 的直属上级（L1 30%）
  assert.strictEqual(bal[2], 10000); // B = L2 10%
  assert.strictEqual(bal[1], 5000);  // A = L3 5%
  assert.strictEqual(bal[4], 0); // 玩家本人不拿佣
});

test('环检测：后级不能绑前级为下级', () => {
  const db = seedMembers(memDb());
  const r = agency.bindRelation(db, 1, 'PLY-C'); // A（C 的上上级）绑到 C 名下 → 环
  assert.strictEqual(r.bound, false);
  assert.strictEqual(r.reason, 'cycle_detected');
});

test('KOL 码绑定 + 无 referrer 不建关系', () => {
  const db = memDb();
  const ins = db.prepare('INSERT INTO member (id, invite_code, status) VALUES (?,?,1)');
  ins.run(10, 'KOLOWNER'); ins.run(11, null);
  db.prepare("INSERT INTO kol_code (code, owner_member_id, rate_bps, status) VALUES ('KOL01', 10, 2500, 'active')").run();
  const r = agency.bindRelation(db, 11, 'KOL01');
  assert.ok(r.bound);
  assert.strictEqual(r.parent_id, 10);
  const none = agency.bindRelation(db, 99, 'NOEXIST');
  assert.strictEqual(none.bound, false);
});

test('同 device_fp 当日注册 ≥3 → 第 4 号佣金 cancelled', () => {
  const db = seedMembers(memDb());
  // D 的归因：device_fp=fpX，同源当日已注册 3 号
  const t = Date.now();
  for (let i = 0; i < 3; i++) {
    db.prepare(`INSERT INTO attribution (click_id, device_fp, ip, member_id, landing, created_at)
                VALUES (?, 'fpX', '8.8.8.8', ${100 + i}, 'main', datetime('now'))`).run('org_' + t + i);
  }
  db.prepare(`INSERT INTO attribution (click_id, device_fp, ip, member_id, landing, created_at)
              VALUES ('org_d4', 'fpX', '8.8.8.8', 4, 'main', datetime('now'))`).run();
  const rows = agency.onNetDeposit(db, 4, 100000);
  assert.strictEqual(rows.length, 3);
  assert.ok(rows.every((r) => r.status === 'cancelled'));
  const ledger = db.prepare('SELECT status, cancel_reason FROM commission_ledger_mx').all();
  assert.ok(ledger.every((l) => l.status === 'cancelled' && /same_source_registers:(ip|device)=4/.test(l.cancel_reason)));
});

test('佣金只入 balance（unlockDue 代码断言）', () => {
  // 静态断言：unlockDue 的入账语句只动 member.balance（pool: balance）
  const src = fsMod.readFileSync(path.resolve(__dirname, '../lib/agency.js'), 'utf-8');
  assert.ok(src.includes("wallet.credit(db, row.member_id, amount, 'balance', 'commission'")); // J15 wallet 唯一入口（E10 跨币折算后 amount）
  assert.ok(src.includes('pool: balance'));
  assert.ok(!/UPDATE\s+member\s+SET/.test(src.replace(/^s*\/\/.*$/gm, ''))); // agency 内无裸余额 UPDATE
  assert.ok(!/SET\s+prize_cash|INTO\s+prize_cash/.test(src)); // 佣金绝不写 prize_cash（红线 A1）
});

test('D05：unlockDue 幂等重入（二次调用 settled=0 不双发）+ 定时器接线存在', () => {
  const db = seedMembers(memDb());
  agency.onNetDeposit(db, 4, 100000);
  db.prepare("UPDATE commission_ledger_mx SET unfreeze_at = datetime('now','-25 hours')").run();
  const r1 = agency.unlockDue(db);
  assert.strictEqual(r1.settled, 3);
  const r2 = agency.unlockDue(db);
  assert.strictEqual(r2.settled, 0, '已 settled 的行二次扫描不得再入账');
  assert.strictEqual(r2.credited, 0);
  const bal = db.prepare('SELECT balance_mx AS b FROM member WHERE id=3').get().b;
  assert.strictEqual(bal, 30000, '余额只加一次');
  // index.js 定时器接线（非手动触发路径存在）
  const idx = fsMod.readFileSync(path.resolve(__dirname, '../index.js'), 'utf-8');
  assert.ok(idx.includes('[commission-unlock]'), 'index.js 应有 commission-unlock 定时器日志前缀');
  assert.ok(idx.includes("require('./lib/agency').unlockDue"), 'index.js 应调用 unlockDue');
});
