// wallet.js 唯一资金入口测试（任务卡 J15）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const wallet = require('../lib/wallet');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  db.prepare('INSERT INTO member (id, balance_mx, prize_cash, status) VALUES (1, 50000, 30000, 1)').run();
  return db;
}

test('credit：balance 池合法来源入账', () => {
  const db = memDb();
  const v = wallet.credit(db, 1, 10000, 'balance', 'deposit', 'P1');
  assert.strictEqual(v, 60000);
  assert.strictEqual(wallet.getBalances(db, 1).balance, 60000);
  assert.strictEqual(wallet.getBalances(db, 1).prize_cash, 30000); // prize_cash 不受影响
});

test('credit：prize_cash 池只允许 recycle 来源', () => {
  const db = memDb();
  assert.throws(() => wallet.credit(db, 1, 100, 'prize_cash', 'deposit'), /FORBIDDEN_POOL_SOURCE/);
  const v = wallet.credit(db, 1, 5000, 'prize_cash', 'recycle', 'R1');
  assert.strictEqual(v, 35000);
});

test('credit：非法池 / 非法金额拒绝', () => {
  const db = memDb();
  assert.throws(() => wallet.credit(db, 1, 100, 'balance_free', 'deposit'), /FORBIDDEN_POOL/);
  assert.throws(() => wallet.credit(db, 1, -5, 'balance', 'deposit'), /ERR_AMOUNT/);
  assert.throws(() => wallet.credit(db, 1, 10.5, 'balance', 'deposit'), /ERR_AMOUNT/);
  assert.throws(() => wallet.credit(db, 999, 100, 'balance', 'deposit'), /ERR_MEMBER_NOT_FOUND/);
});

test('debit：balance 开盒扣减 + 余额不足 422', () => {
  const db = memDb();
  const v = wallet.debit(db, 1, 9900, 'balance', 'fair_open');
  assert.strictEqual(v, 40100);
  assert.throws(() => wallet.debit(db, 1, 1e9, 'balance', 'fair_open'), /ERR_INSUFFICIENT_BALANCE/);
  assert.throws(() => wallet.debit(db, 1, 100, 'balance', 'recycle'), /FORBIDDEN_POOL_SOURCE/); // 回收来源不能扣 balance
});

test('debit：prize_cash 仅 cashout 出口', () => {
  const db = memDb();
  const v = wallet.debit(db, 1, 20000, 'prize_cash', 'cashout');
  assert.strictEqual(v, 10000);
  assert.throws(() => wallet.debit(db, 1, 100, 'prize_cash', 'fair_open'), /FORBIDDEN_POOL_SOURCE/);
});

test('legacy balance（元）不被 wallet 触碰', () => {
  const db = memDb();
  wallet.credit(db, 1, 1000, 'balance', 'deposit');
  wallet.credit(db, 1, 1000, 'prize_cash', 'recycle');
  const m = db.prepare('SELECT balance, balance_mx, prize_cash FROM member WHERE id = 1').get();
  assert.strictEqual(m.balance, 0); // legacy 元列零变动
  assert.strictEqual(m.balance_mx, 51000);
  assert.strictEqual(m.prize_cash, 31000);
});

test('全库扫描：MX 资金列裸 UPDATE 仅存在于 wallet.js', () => {
  const root = path.resolve(__dirname, '..');
  const offenders = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      const st = fs.statSync(p);
      if (st.isDirectory()) { if (f !== 'node_modules' && f !== 'tests' && f !== 'scripts' && f !== 'migrations' && f !== 'uploads') walk(p); continue; } // N05：tests/scripts/migrations 是夹具与迁移，不是运行时代码
      if (!f.endsWith('.js') || f === 'wallet.test.js') continue;
      const src = fs.readFileSync(p, 'utf-8');
      // 匹配裸写：UPDATE member SET ... balance_mx / prize_cash
      const re = /UPDATE\s+member\s+SET[^;]*?(balance_mx|prize_cash)/gis;
      if (p.includes('lib' + path.sep + 'wallet.js')) continue;
      if (re.test(src)) offenders.push(path.relative(root, p));
    }
  };
  walk(root);
  assert.deepStrictEqual(offenders, [], '发现 wallet.js 之外的裸资金写点: ' + offenders.join(','));
});
