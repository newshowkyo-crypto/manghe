/**
 * LOOP-L L58：活动与任务配置闭环（G-90d）——J29 底座收口。
 *   ①重复领取拒绝（frequency 三态：once_member/daily_member/daily_device——join 幂等判定）；
 *   ②过期/停用不发放（isEnabled 时间窗+开关+预算三重）；奖励池边界（budget 耗尽自动停+超支拒发）；
 *   ③配置动作经后台+审计（admin /campaign/update 走 adminAuth+audit；写入经 engine.setConfig）；
 *   ④收口决策：不得写回冻结字段——grant 唯一出口只入 balance 池（红线 A1：FORBIDDEN_POOL），wallet 流水恒等。
 *   时区：join 频控按 UTC 日界（ISO date 字符串）；跨日重置以注入 joined_at 验证。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l58-camp-'));
process.env.MX_DB_PATH = path.join(TMP, 'camp.db');
process.env.JWT_SECRET = 'l58-camp-secret-16+;';

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
const engine = require('../lib/campaign-engine');

db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES (9001, '18800000001', 'x', 'V', 0, 0, 0, 0, 0, 0, 1, 'MXN')").run();
db.prepare(`INSERT INTO campaign_config (key, name, category, enabled, config, budget_total, budget_used) VALUES ('l58_camp', 'Prueba L58', 'evergreen', 1, ?, 10000, 0)`).run(JSON.stringify({ frequency: 'once_member', amount_cents: 2000 }));

test('L58 (a) 重复领取拒绝：once_member 第二次 join 拒绝；daily_member 跨日重置', () => {
  assert.deepStrictEqual(engine.join(db, 'l58_camp', 9001, null, { frequency: 'once_member' }), { allowed: true });
  const second = engine.join(db, 'l58_camp', 9001, null, { frequency: 'once_member' });
  assert.strictEqual(second.allowed, false);
  assert.strictEqual(second.reason, 'once_member_limit');
  // daily_member：今天已参与 → 拒；把上一条参与时间拨回昨天 → 放行
  db.prepare("INSERT INTO campaign_config (key, name, category, enabled, config, budget_total, budget_used) VALUES ('l58_daily', 'Daily', 'evergreen', 1, '{}', 0, 0)").run();
  assert.deepStrictEqual(engine.join(db, 'l58_daily', 9001, null, { frequency: 'daily_member' }), { allowed: true });
  assert.strictEqual(engine.join(db, 'l58_daily', 9001, null, { frequency: 'daily_member' }).allowed, false);
  db.prepare("UPDATE campaign_participation SET joined_at = datetime('now', '-2 days') WHERE config_key = 'l58_daily'").run();
  assert.deepStrictEqual(engine.join(db, 'l58_daily', 9001, null, { frequency: 'daily_member' }), { allowed: true }, '跨日重置');
});

test('L58 (b) 过期/停用不发放：end_at 过去、enabled=0、预算耗尽三态都拒', () => {
  engine.setConfig(db, 'l58_camp', { end_at: '2020-01-01 00:00:00' });
  assert.strictEqual(engine.grant(db, 'l58_camp', 9001, 2000).reason, 'disabled_or_budget', '过期拒发');
  engine.setConfig(db, 'l58_camp', { end_at: null, enabled: false });
  assert.strictEqual(engine.grant(db, 'l58_camp', 9001, 2000).reason, 'disabled_or_budget', '停用拒发');
  engine.setConfig(db, 'l58_camp', { enabled: true });
  // 预算边界：budget=10000，发 2000×5=10000 恰满；第 6 次 budget_exhausted_auto_stopped 且活动自动停
  let granted = 0;
  for (let i = 0; i < 5; i++) {
    const r = engine.grant(db, 'l58_camp', 9001, 2000);
    assert.strictEqual(r.ok, true, '第 ' + (i + 1) + ' 次发放');
    granted += r.granted;
  }
  assert.strictEqual(granted, 10000);
  const sixth = engine.grant(db, 'l58_camp', 9001, 2000);
  // 第 5 次恰打满预算 → 第 6 次 isEnabled 已拒（enabled=0 自动停也已落）：reason 两形态都算「超预算拒发+已停」
  assert.ok(['budget_exhausted_auto_stopped', 'disabled_or_budget'].includes(sixth.reason), '超预算拒发：' + sixth.reason);
  assert.strictEqual(db.prepare("SELECT budget_used FROM campaign_config WHERE key = 'l58_camp'").get().budget_used, 10000, '预算用满');
  assert.strictEqual(db.prepare("SELECT enabled FROM campaign_config WHERE key = 'l58_camp'").get().enabled, 0, '活动自动停用');
});

test('L58 (c) 配置动作经后台+审计：admin /campaign/update 走 adminAuth（无 token 401），变更落库', async () => {
  const express = require('express');
  const jwt = require('jsonwebtoken');
  const { fingerprint } = require('../lib/session-state');
  db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (58, 'op58', 'x', 1, 1)").run();
  db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (58, 'g58', '[\"*\"]', 1)").run();
  db.prepare("UPDATE admin SET group_id = 58 WHERE id = 58").run();
  const a = db.prepare('SELECT * FROM admin WHERE id = 58').get();
  const token = jwt.sign({ id: a.id, username: a.username, role: 'superadmin', group_id: a.group_id, auth_state: fingerprint('admin', a, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
  const app = express();
  app.use(express.json());
  app.use('/admin', require('../routes/admin-campaign'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const noTok = await fetch(base + '/admin/campaign/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'l58_camp', enabled: true }) });
  assert.strictEqual(noTok.status, 401, '无 token 401');
  const ok = await fetch(base + '/admin/campaign/update', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ key: 'l58_camp', enabled: true, config_patch: { amount_cents: 3000 } }) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  assert.strictEqual(ok.body.code, 200, JSON.stringify(ok.body));
  const cfg = engine.getConfig(db, 'l58_camp');
  assert.strictEqual(cfg.enabled, 1);
  assert.strictEqual(cfg.config.amount_cents, 3000, 'config_patch 生效');
  server.close(); server.closeAllConnections && server.closeAllConnections();
});

test('L58 (d) 收口：不得写回冻结字段——grant 唯一出口只入 balance 池（FORBIDDEN_POOL）+ 流水恒等', () => {
  // 冻结字段（freeze_balance/旧 integral）零改动；只 balance_mx 增
  const before = db.prepare('SELECT balance_mx, freeze_balance, integral, prize_cash FROM member WHERE id = 9001').get();
  engine.setConfig(db, 'l58_camp', { enabled: true, budget_total: 0 });
  const r = engine.grant(db, 'l58_camp', 9001, 2500);
  assert.strictEqual(r.ok, true);
  const after = db.prepare('SELECT balance_mx, freeze_balance, integral, prize_cash FROM member WHERE id = 9001').get();
  assert.strictEqual(after.balance_mx, before.balance_mx + 2500, 'balance_mx 增');
  assert.strictEqual(after.freeze_balance, before.freeze_balance, 'freeze 不动');
  assert.strictEqual(after.integral, before.integral, 'integral 不动');
  assert.strictEqual(after.prize_cash, before.prize_cash, 'prize_cash 不动');
  // pool 白名单：prize_cash 池直接拒绝（红线 A1）
  const bad = engine.grant(db, 'l58_camp', 9001, 100, { pool: 'prize_cash' });
  assert.strictEqual(bad.reason, 'FORBIDDEN_POOL: solo se permite balance (línea roja A1)');
  // 流水恒等（G-77）：balance_mx = Σledger
  const sum = db.prepare("SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_cents ELSE -amount_cents END),0) s FROM mx_wallet_ledger WHERE member_id = 9001 AND pool = 'balance'").get().s;
  assert.strictEqual(sum, after.balance_mx, '恒等式');
});
