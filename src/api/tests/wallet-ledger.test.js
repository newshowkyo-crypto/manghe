/**
 * N05 回归网：统一钱包流水（G-77）
 * ① 每种来源按真实业务路径各走一次并断言流水行；② 对账恒等式；③ request_key 幂等；
 * ④ 回购 meta.lines 逐笔；⑤ 原子性；⑥ 静态扫描（写语句只在 lib/wallet.js）；⑦ 来源清单钉死；⑧ 会员侧接口。
 */
// 必须最先设置：routes/callback-mx|callback-dlocal 在模块加载时会调用 getDB()（mount 处），
// 不设 MX_DB_PATH 会打开库目录里的默认库（v6max.db，N05 实测教训）
process.env.MX_DB_PATH = require('path').resolve(__dirname, 'fixtures', 'wallet-ledger-default.db');
try { require('fs').unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }
process.env.JWT_SECRET = 'retired-routes-test-secret';
const test = require('node:test').test;
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const wallet = require('../lib/wallet');
require('../migrations/034_wallet_ledger');

function baseDb(db) {
  // 最小 member/goods/prize_record 先行（003 会 ALTER）
  db.exec(`CREATE TABLE IF NOT EXISTS member (id INTEGER PRIMARY KEY, mobile TEXT, password TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, prize_cash BIGINT DEFAULT 0, status INTEGER DEFAULT 1, currency_code TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS prize_record (id INTEGER PRIMARY KEY, order_no TEXT, member_id INTEGER, box_id INTEGER, goods_id INTEGER, goods_name TEXT, prize_value REAL DEFAULT 0, status INTEGER DEFAULT 0, value_basis BIGINT DEFAULT 0, updated_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, mx_meta TEXT)`);
  return db;
}
function runMigrations(db, list) {
  for (const m of list) require('../migrations/' + m)(db);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/034_wallet_ledger')(db); // N05/G-77：夹具库补流水表（只补建表，不改断言）
  require('../migrations/032_self_exclusion')(db); // N24/G-55：middleware/auth 现在会读 self_excluded_* 两列（执行书 §3 第 9(b)）
  return db;
}

const ledgers = (db, memberId) => db.prepare('SELECT * FROM mx_wallet_ledger WHERE member_id = ? ORDER BY id').all(memberId || undefined);

test('红线 1-f ⑦ 来源清单恰为需求 3 的四组', () => {
  assert.deepStrictEqual([...wallet.POOLS.balance.creditSources].sort(), ['admin_grant', 'campaign_grant', 'commission', 'deposit', 'game_refund', 'shipping_refund']);
  assert.deepStrictEqual([...wallet.POOLS.balance.debitSources].sort(), ['fair_open', 'shipping_fee']);
  assert.deepStrictEqual([...wallet.POOLS.prize_cash.creditSources].sort(), ['br_pool', 'cashout_refund', 'recycle']);
  assert.deepStrictEqual([...wallet.POOLS.prize_cash.debitSources].sort(), ['cashout']);
});

test('来源→调用点盘点（需求 3 的 notes 断言：真实调用与清单一致）', () => {
  const fsRoot = path.resolve(__dirname, '..');
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.js')) files.push(p); } };
  for (const d of ['routes', 'lib', 'services']) walk(path.join(fsRoot, d));
  const found = new Map(); // source -> [file:line]
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    lines.forEach((l, i) => {
      const m = l.match(/wallet\.(credit|debit)\(([^;]*)/);
      if (!m) return;
      const src = (l.match(/,\s*'(balance|prize_cash)'\s*,\s*'([a-z_]+)'/) || [])[2];
      if (src) { if (!found.has(src)) found.set(src, []); found.get(src).push(path.relative(fsRoot, f).replace(/\\/g, '/') + ':' + (i + 1)); }
    });
  }
  // L30/L27：cashout_refund 增至 2（后台 rejected + 失败回调反转）；M06：dLocal reconcile 补偿入账 deposit 2→3
  const EXPECT = { deposit: 3, commission: 1, campaign_grant: 1, game_refund: 2, admin_grant: 1, fair_open: 6, recycle: 1, cashout_refund: 2, br_pool: 1, cashout: 1 };
  for (const [src, n] of Object.entries(EXPECT)) {
    assert.ok(found.has(src), `来源 ${src} 应有调用点`);
    assert.strictEqual(found.get(src).length, n, `来源 ${src} 调用点数（现：${found.get(src).join(',')}）`);
  }
  const listed = new Set([...wallet.POOLS.balance.creditSources, ...wallet.POOLS.balance.debitSources, ...wallet.POOLS.prize_cash.creditSources, ...wallet.POOLS.prize_cash.debitSources]);
  for (const src of found.keys()) assert.ok(listed.has(src), '来源必须在清单内：' + src);
});

test('充值回调（MX）→ deposit 流水', async () => {
  const { handleCallback } = require('../routes/callback-mx');
  const psp = require('../services/mx-psp');
  const sign = require('../services/mx-psp/sign');
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes']);
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800000001', 1)").run();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, created_at, expires_at)
              VALUES ('PL1', 1, 'spei', 50000, 0, 'pending', datetime('now'), datetime('now','+30 minutes'))`).run();
  const raw = JSON.stringify({ pay_id: 'PL1', provider_txn_id: 'TXL1', status: 'paid', amount: 50000 });
  const res = { statusCode: 200, body: null, status(s) { this.statusCode = s; return this; }, json(b) { this.body = b; return this; } };
  await handleCallback(db, { rawBody: Buffer.from(raw), headers: { 'x-signature': sign.signPayload(psp.getSecret(), raw) } }, res);
  assert.strictEqual(res.body && res.body.dup, undefined);
  const rows = ledgers(db, 1).filter((r) => r.source === 'deposit');
  assert.strictEqual(rows.length, 1);
  const r = rows[0];
  assert.deepStrictEqual([r.pool, r.direction, r.amount_cents, r.source], ['balance', 'credit', 50000, 'deposit']);
  assert.strictEqual(r.balance_after_cents, 50000);
  assert.ok(String(r.biz_ref).includes('PL1'));
});

test('充值回调（dLocal）→ deposit 流水', async () => {
  const dlocal = require('../routes/callback-dlocal');
  const crypto = require('crypto');
  const signed = (payload) => {
    const raw = JSON.stringify(payload);
    const date = String(Date.now());
    const hash = crypto.createHmac('sha256', 'dev-dlocal-secret').update('||' + date).digest('hex');
    return { rawBody: Buffer.from(raw), headers: { 'x-date': date, 'x-hash': hash, 'x-login': '', 'x-trans-key': '' } };
  };
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes', '019_mxpay_currency']);
  db.prepare("INSERT INTO member (id, mobile, status, currency_code) VALUES (1, '18800000002', 1, 'MXN')").run();
  db.prepare(`INSERT INTO mxpay_order (pay_id, member_id, channel, amount, bonus, status, created_at, expires_at, currency)
              VALUES ('DL1', 1, 'dlocal', 30000, 0, 'pending', datetime('now'), datetime('now','+30 minutes'), 'MXN')`).run();
  const res = { statusCode: 200, body: null, status(s) { this.statusCode = s; return this; }, json(b) { this.body = b; return this; } };
  await dlocal.handleCallback(db, signed({ order_id: 'DL1', payment_id: 'DLTX1', status: 'PAID', currency: 'MXN', amount: 30000 }), res, 'dlocal');
  const rows = ledgers(db, 1).filter((r) => r.source === 'deposit');
  assert.ok(rows.length >= 1, 'dLocal 回调应落 deposit 流水');
  assert.strictEqual(rows[0].amount_cents, 30000);
});
test('开盒（fair_open 扣）+ 回购（recycle 入，meta.lines 逐笔）', async () => {
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes']);
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800000003', 1)").run();
  db.prepare('UPDATE member SET balance_mx = 10000 WHERE id = 1').run();
  // fair_open：与 services/fair/open-service.js:139 相同的调用（扣款在 openBox 事务内，此处按该调用断言流水形态）
  wallet.debit(db, 1, 9900, 'balance', 'fair_open', 'fair:open1');
  const open = ledgers(db, 1).find((r) => r.source === 'fair_open');
  assert.deepStrictEqual([open.pool, open.direction, open.amount_cents], ['balance', 'debit', 9900]);
  // 回购：真实 recycle.recycle 路径
  const info = db.prepare(`INSERT INTO blind_box_goods (box_id, goods_name, mx_meta) VALUES (8001, 'P', ?)`).run(JSON.stringify({ odds_bps: 10000, value_cents: 10000, fulfill_type: 'digital', cashout_rate_bps: 9200 }));
  const pr = db.prepare(`INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, status, value_basis) VALUES ('O1', 1, 8001, ?, 'P', 0, 10000)`).run(info.lastInsertRowid);
  const recycle = require('../lib/recycle');
  const out = recycle.recycle(db, 1, [{ user_goods_id: pr.lastInsertRowid }]);
  const rec = ledgers(db, 1).find((r) => r.source === 'recycle');
  assert.strictEqual(rec.amount_cents, out.prize_cash_added);
  assert.strictEqual(rec.pool, 'prize_cash');
  const meta = JSON.parse(rec.meta_json);
  assert.strictEqual(meta.lines.length, 1);
  assert.deepStrictEqual(meta.lines[0], { prize_id: pr.lastInsertRowid, goods_id: info.lastInsertRowid, value_cents: 10000, rate_bps: 9200, amount_cents: out.prize_cash_added });
});

test('出金申请（cashout 扣）+ 出金驳回退回（cashout_refund 入）', () => {
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes', '007_mx_kyc']);
  db.prepare("INSERT INTO member (id, mobile, status, currency_code) VALUES (1, '18800000004', 1, 'MXN')").run();
  db.prepare('UPDATE member SET prize_cash = 100000 WHERE id = 1').run();
  // 出金申请：与 routes/cashout.js:98 相同的调用
  wallet.debit(db, 1, 21500, 'prize_cash', 'cashout', 'CX1');
  // 驳回退回：与 lib/cashout.js:103 相同的调用
  wallet.credit(db, 1, 21500, 'prize_cash', 'cashout_refund', 'cashout_reject:CX1');
  const rows = ledgers(db, 1).filter((r) => ['cashout', 'cashout_refund'].includes(r.source));
  assert.strictEqual(rows.length, 2);
  assert.deepStrictEqual(rows.map((r) => [r.pool, r.direction, r.amount_cents]), [['prize_cash', 'debit', 21500], ['prize_cash', 'credit', 21500]]);
});

test('大逃杀入场（fair_open）+ 奖池结算（br_pool）+ 流局退款（game_refund）', () => {
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes', '009_mx_battle', '010_mx_upgrade']);
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800000005', 1)").run();
  db.prepare('UPDATE member SET balance_mx = 50000 WHERE id = 1').run();
  // 入场：与 services/fair/br-engine.js:45 相同的调用
  wallet.debit(db, 1, 1000, 'balance', 'fair_open', 'br:room1');
  // 奖池结算：与 services/fair/br-engine.js:134 相同的调用
  wallet.credit(db, 1, 850, 'prize_cash', 'br_pool', 'br:room1');
  // 流局退款：与 services/fair/br-engine.js:157 相同的调用
  wallet.credit(db, 1, 1000, 'balance', 'game_refund', 'br_refund:room1');
  const rows = ledgers(db, 1);
  assert.deepStrictEqual(rows.map((r) => [r.source, r.pool, r.direction, r.amount_cents, r.balance_after_cents]), [
    ['fair_open', 'balance', 'debit', 1000, 49000],
    ['br_pool', 'prize_cash', 'credit', 850, 850],
    ['game_refund', 'balance', 'credit', 1000, 50000],
  ]);
});

test('佣金解冻（commission）与活动奖励/欢迎奖/PWA 安装奖（campaign_grant）', () => {
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes']);
  db.prepare("INSERT INTO member (id, mobile, status, currency_code) VALUES (1, '18800000006', 1, 'MXN')").run();
  db.prepare("INSERT INTO member (id, mobile, status, currency_code) VALUES (2, '18800000007', 1, 'MXN')").run();
  // 佣金：agency.onNetDeposit → unlockDue（真实路径）
  const agency = require('../lib/agency');
  db.prepare("INSERT INTO agency_relation (member_id, parent_id, level, path) VALUES (2, 1, 1, '1/2')").run();
  // 活动配置（engine.grant 需要 campaign_config 行）
  db.prepare(`INSERT INTO campaign_config (key, name, category, enabled, config, budget_total, budget_used)
              VALUES ('n05_ledger_test', 'N05', 'evergreen', 1, '{"amount_cents": 700}', 0, 0)`).run();

  agency.onNetDeposit(db, 2, 100000);
  db.prepare("UPDATE commission_ledger_mx SET unfreeze_at = datetime('now','-25 hours')").run();
  const r0 = agency.unlockDue(db);
  assert.strictEqual(r0.settled, 1);
  const comm = ledgers(db, 1).find((r) => r.source === 'commission');
  assert.strictEqual(comm.pool, 'balance');
  assert.strictEqual(comm.direction, 'credit');
  assert.strictEqual(comm.amount_cents, r0.credited);
  db.prepare(`INSERT INTO campaign_config (key, name, category, enabled, config, budget_total, budget_used)
              VALUES ('n05_welcome_like', 'N05B', 'evergreen', 1, '{"amount_cents": 100}', 0, 0)`).run();
  // 活动奖励：campaign-engine.grant（真实路径）
  const engine = require('../lib/campaign-engine');
  const g = engine.grant(db, 'n05_ledger_test', 1, 700);
  const cg = ledgers(db, 1).filter((r) => r.source === 'campaign_grant');
  assert.ok(cg.length >= 1, 'campaign_grant 应落流水');
  assert.strictEqual(cg[cg.length - 1].amount_cents, g.granted, 'campaign_grant 流水金额应等于实发（g.ok=' + g.ok + ' reason=' + (g.reason||'') + '）');
  // 欢迎奖与 PWA 安装奖：grantWelcome / pwa-reward 都经 campaign-engine（来源名 campaign_grant）——直接走 engine 复断言一次
  const g2 = engine.grant(db, 'n05_welcome_like', 1, 100);
  assert.ok(g2.ok && g2.granted === 100, '欢迎奖路径（campaign-engine.grant，来源名 campaign_grant）实发 100');
});

test('红线 1-f ③ request_key 重复：整笔被拒且余额不变、流水不多一行', () => {
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes']);
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800000008', 1)").run();
  wallet.credit(db, 1, 500, 'balance', 'deposit', 'P1', { requestKey: 'RK1' });
  const before = wallet.getBalances(db, 1);
  const n = db.prepare('SELECT COUNT(*) c FROM mx_wallet_ledger').get().c;
  assert.throws(() => wallet.credit(db, 1, 500, 'balance', 'deposit', 'P1', { requestKey: 'RK1' }), (e) => e.businessCode === 409);
  assert.deepStrictEqual(wallet.getBalances(db, 1), before);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM mx_wallet_ledger').get().c, n);
});

test('红线 1-f 尾参数只接受 requestKey/meta：清单外键（skipLedger）→ 拒绝且不写入', () => {
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes']);
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800000090', 1)").run();
  assert.throws(() => wallet.credit(db, 1, 100, 'balance', 'deposit', 'PX', { skipLedger: true }), (e) => e.code === 'ERR_WALLET_OPTS', '清单外键必须被拒（没有跳过流水的口子）');
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM mx_wallet_ledger').get().c, 0, '被拒调用不得写任何行');
  const ok = wallet.credit(db, 1, 100, 'balance', 'deposit', 'PY', { requestKey: 'PY', meta: { a: 1 } });
  assert.strictEqual(ok, 100, '合法两键照常');
});

test('红线 1-f ⑤ 原子性：写流水失败（会员不存在）→ 余额不变', () => {
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes']);
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800000009', 1)").run();
  assert.throws(() => wallet.credit(db, 999, 100, 'balance', 'deposit', 'P9'), /ERR_MEMBER_NOT_FOUND/);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM mx_wallet_ledger').get().c, 0);
});

test('红线 1-f ⑥ 静态扫描：mx_wallet_ledger 的写语句只出现在 lib/wallet.js；导出键恰四个', () => {
  const fsRoot = path.resolve(__dirname, '..');
  const offenders = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.js')) { const rel = path.relative(fsRoot, p).replace(/\\/g, '/'); if (rel === 'lib\\wallet.js' || rel === 'lib/wallet.js') continue; const txt = fs.readFileSync(p, 'utf8'); if (/(INSERT INTO|UPDATE|DELETE FROM)\s+mx_wallet_ledger/i.test(txt)) offenders.push(rel); } } };
  for (const d of ['routes', 'lib', 'services']) walk(path.join(fsRoot, d));
  assert.deepStrictEqual(offenders, [], 'mx_wallet_ledger 写语句只能出现在 lib/wallet.js：' + offenders.join(','));
  assert.deepStrictEqual(Object.keys(require('../lib/wallet')).sort(), ['POOLS', 'credit', 'debit', 'getBalances']);
});

test('红线 1-f ①② 对账恒等式：做过一组操作后，每个会员两池余额各等于流水的有符号之和', () => {
  const db = baseDb(new Database(':memory:'));
  runMigrations(db, ['003_mx_funds_prizes']);
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800000010', 1)").run();
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (2, '18800000011', 1)").run();
  wallet.credit(db, 1, 50000, 'balance', 'deposit', 'P1');
  wallet.debit(db, 1, 9900, 'balance', 'fair_open', 'O1');
  wallet.credit(db, 1, 300, 'balance', 'campaign_grant', 'C1');
  wallet.credit(db, 1, 7000, 'prize_cash', 'recycle', 'R1');
  wallet.credit(db, 2, 1200, 'balance', 'commission', 'CM1');
  wallet.credit(db, 2, 800, 'prize_cash', 'br_pool', 'BR1');
  wallet.debit(db, 2, 200, 'prize_cash', 'cashout', 'CX1');
  wallet.credit(db, 2, 400, 'balance', 'game_refund', 'GR1');
  wallet.credit(db, 2, 5000, 'balance', 'admin_grant', 'G1', { requestKey: 'G1', meta: { reason: 'prueba' } });
  const members = db.prepare('SELECT id, balance_mx, prize_cash FROM member ORDER BY id').all();
  for (const m of members) {
    for (const [pool, col] of [['balance', 'balance_mx'], ['prize_cash', 'prize_cash']]) {
      const sum = db.prepare(`SELECT COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_cents ELSE -amount_cents END), 0) s FROM mx_wallet_ledger WHERE member_id = ? AND pool = ?`).get(m.id, pool).s;
      assert.strictEqual(m[col], sum, `会员 ${m.id} 的 ${col} 应等于流水有符号之和`);
    }
  }
});

test('N05 ⑧ 会员侧接口：只返回本人的、倒序、pool 筛选、limit 上限 50、游客 401、无 meta_json', async (t) => {
  // 挂真实 member-ext 路由 + 真实 authMiddleware（不起整体应用——前面用例已占用了 lib/db 单例）
  const express = require('express');
  const jwt = require('jsonwebtoken');
  const { fingerprint } = require('../lib/session-state');
  const db = baseDb(new Database(process.env.MX_DB_PATH)); // 与 authMiddleware 的 lib/db 单例同一文件
  runMigrations(db, ['003_mx_funds_prizes']);
  db.prepare("INSERT OR REPLACE INTO member (id, mobile, password, balance_mx, prize_cash, status) VALUES (1, '188900000001', 'x', 0, 0, 1)").run();
  db.prepare("INSERT INTO member (id, mobile, password, balance_mx, prize_cash, status) VALUES (2, '188900000002', 'x', 0, 0, 1)").run();
  wallet.credit(db, 1, 1000, 'balance', 'deposit', 'L1', { requestKey: 'L1', meta: { secreto: true } });
  wallet.credit(db, 1, 2000, 'balance', 'admin_grant', 'L2');
  wallet.credit(db, 2, 5000, 'balance', 'deposit', 'L3');
  const app = express();
  app.use(express.json());
  app.use('/api/member', require('../middleware/auth'), require('../routes/member-ext'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const url = 'http://127.0.0.1:' + server.address().port;
  const a = db.prepare('SELECT * FROM member WHERE id = 1').get();
  const token = jwt.sign({ id: 1, role: 'member', auth_state: fingerprint('member', a, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
  const call = (p, tok) => fetch(url + p, { headers: tok ? { Authorization: 'Bearer ' + tok } : {} }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
  try {
    const r = await call('/api/member/wallet_ledger', token);
    assert.strictEqual(r.body.code, 200);
    assert.strictEqual(r.body.data.total, 2, '只返回本人的');
    assert.deepStrictEqual(r.body.data.list.map((x) => x.amount_cents), [2000, 1000], '按 id 倒序');
    assert.ok(r.body.data.list.every((x) => !('meta_json' in x) && !('meta' in x)), '不返回 meta_json');
    const rp = await call('/api/member/wallet_ledger?pool=prize_cash', token);
    assert.strictEqual(rp.body.data.total, 0, 'pool 筛选生效');
    const r50 = await call('/api/member/wallet_ledger?limit=51', token);
    assert.strictEqual(r50.body.data.limit, 50, 'limit 上限 50');
    const guest = await call('/api/member/wallet_ledger', null);
    assert.strictEqual(guest.status, 401, '游客 401');
    t.diagnostic('会员侧流水接口：本人 2 条、倒序、pool 筛选、limit 上限、游客 401、无 meta_json');
  } finally { server.close(); }
});
