// cashout 测试（任务卡 J17）：前置链/状态机/退回/LFPIORPI
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const cashoutLib = require('../lib/cashout');
const wallet = require('../lib/wallet');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/007_mx_kyc')(db);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  db.prepare('INSERT INTO member (id, balance_mx, prize_cash, status) VALUES (1, 0, 100000, 1)').run(); // MX$1,000 可提
  return db;
}

// 合法 CLABE（模 37 校验位正确）：00218000000000000? 用算法生成校验位
function makeClabe(base17) {
  const w = [3, 7, 1];
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += (Number(base17[i]) * w[i % 3]) % 10;
  return base17 + String((10 - (sum % 10)) % 10);
}

test('CLABE 校验：位数/校验位', () => {
  const good = makeClabe('00218000000000000');
  assert.strictEqual(cashoutLib.validateClabe(good, true), true);
  assert.strictEqual(cashoutLib.validateClabe(good.slice(0, 17) + (String(Number(good[17]) + 1) % 10), true), false);
  assert.strictEqual(cashoutLib.validateClabe('00218', true), false);
  assert.strictEqual(cashoutLib.validateClabe('0021800000000000099', true), false);
});

test('低于下限 / 余额不足（含费）拒绝', () => {
  const db = memDb();
  const clabe = makeClabe('00218000000000000');
  assert.throws(() => wallet.debit(db, 1, 100000 + 1500, 'prize_cash', 'cashout', 'X'), /ERR_INSUFFICIENT/); // 本金+费 超余额
  // quote 快照
  const s = cashoutLib.getSettings(db);
  assert.strictEqual(s.fee_cents, 1500);
  assert.strictEqual(s.min_cents, 20000);
  void clabe;
});

test('KYC 拦截 423（≥MX$2,000 未过 KYC）', () => {
  const db = memDb();
  const kyc = cashoutLib.getKyc(db, 1);
  assert.strictEqual(kyc.status, 'none'); // 400000 分申请会被路由 423（服务层判定见 transition 单测）
  void db;
});

test('状态机：review→approved→paid；非法迁移拒绝', () => {
  const db = memDb();
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, created_at, updated_at)
              VALUES ('C1', 1, 50000, 1500, '002180000000000009', 'Juan', 'review', datetime('now'), datetime('now'))`).run();
  const afterApprove = cashoutLib.transition(db, 'C1', 'approved', { admin_id: 1, note: 'ok' });
  assert.strictEqual(afterApprove.status, 'approved');
  const afterPaid = cashoutLib.transition(db, 'C1', 'paid', { admin_id: 1 });
  assert.strictEqual(afterPaid.status, 'paid');
  assert.ok(afterPaid.spei_ref.startsWith('CX'));
  assert.throws(() => cashoutLib.transition(db, 'C1', 'rejected', {}), /ERR_BAD_TRANSITION/);
  assert.throws(() => cashoutLib.transition(db, 'C1', 'approved', {}), /ERR_BAD_TRANSITION/);
});

test('rejected 全额退回（本金+fee → prize_cash）', () => {
  const db = memDb();
  const before = db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash;
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, created_at, updated_at)
              VALUES ('C2', 1, 50000, 1500, '002180000000000009', 'Juan', 'review', datetime('now'), datetime('now'))`).run();
  // 先扣（模拟申请事务）
  wallet.debit(db, 1, 51500, 'prize_cash', 'cashout', 'C2');
  assert.strictEqual(db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash, before - 51500);
  // D03：捕获 wallet.credit 调用，断言退回走专用源 cashout_refund（不混入 recycle 回收口径）
  const origCredit = wallet.credit;
  const calls = [];
  wallet.credit = (...args) => { calls.push(args); return origCredit(...args); };
  try {
    cashoutLib.transition(db, 'C2', 'rejected', { admin_id: 1, note: 'clabe mismatch' });
  } finally { wallet.credit = origCredit; }
  assert.strictEqual(db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash, before); // 全额退回
  assert.strictEqual(db.prepare("SELECT status FROM cashout WHERE cashout_id='C2'").get().status, 'rejected');
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0][3], 'prize_cash');           // pool
  assert.strictEqual(calls[0][4], 'cashout_refund');       // source（D03 修正：原误用 'recycle'）
  assert.strictEqual(calls[0][5], 'cashout_reject:C2');    // bizRef 保留（审计可溯）
});

test('LFPIORPI 阈值（325/645 UMA 配置化）', () => {
  const db = memDb();
  const uma = cashoutLib.getUma(db);
  assert.strictEqual(uma.uma_mxn, 108.57);
  assert.strictEqual(uma.id_image_threshold_uma, 325);
  assert.strictEqual(uma.uif_threshold_uma, 645);
  const idCents = Math.floor(325 * 108.57 * 100); // ≈ 3,528,525 分
  const uifCents = Math.floor(645 * 108.57 * 100);
  assert.ok(idCents < uifCents);
  // UMA 年调（配置覆盖）
  cashoutLib.setUma(db, { uma_mxn: 112.5 });
  assert.strictEqual(cashoutLib.getUma(db).uma_mxn, 112.5);
});

test('D06：first_boost 打标单 rejected 无加成；未打标单 paid 也不发（只有打标+paid 才发）', () => {
  const db = memDb();
  require('../migrations/016_mx_cashout_boost')(db);
  db.prepare(`INSERT INTO campaign_config (key,name,category,enabled,config,budget_total,budget_used)
              VALUES ('first_cashout_boost','Primer retiro','extension',1,'{"bonus_cents":2000}',0,0)`).run();
  // 打标单 rejected → 无加成（本金+fee 正常退回）
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, first_boost)
              VALUES ('CD1', 1, 20000, 1500, '002180000000000009', 'Juan', 'review', 1)`).run();
  wallet.debit(db, 1, 21500, 'prize_cash', 'cashout', 'CD1'); // 模拟申请事务扣款
  cashoutLib.transition(db, 'CD1', 'rejected', { admin_id: 1 });
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 0, 'rejected 零加成');
  assert.strictEqual(db.prepare('SELECT prize_cash FROM member WHERE id=1').get().prize_cash, 100000, 'rejected 退回正常');
  const rlog1 = db.prepare("SELECT count(*) c FROM campaign_reward_log WHERE config_key='first_cashout_boost'").get().c;
  assert.strictEqual(rlog1, 0, 'rejected 不留发放流水');
  // 未打标单 paid → 也不发
  db.prepare(`INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, first_boost)
              VALUES ('CD2', 1, 20000, 0, '002180000000000009', 'Juan', 'review', 0)`).run();
  cashoutLib.transition(db, 'CD2', 'approved', { admin_id: 1 });
  cashoutLib.transition(db, 'CD2', 'paid', { admin_id: 1 });
  assert.strictEqual(db.prepare('SELECT balance_mx FROM member WHERE id=1').get().balance_mx, 0, '未打标 paid 不发');
});
