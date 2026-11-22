// D07：deposit_quote 在途单上限（pending ≥3 拒 429；过期腾位后可再建）
// 路由层直调模式：router.stack 取最终 handler（绕过 auth 中间件层，req.user 直供）
// env 必须在 require lib/db 之前设置（db.js 在 require 时解析 MX_DB_PATH）
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'paymx-d07.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次不存在 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');
const router = require('../routes/pay-mx');

function setupDb() {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX')`);
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`); // E06：regionOpen 读取
  require('../migrations/003_mx_funds_prizes')(db); // mxpay_order 等
  require('../migrations/019_mxpay_currency')(db); // E06：currency 列
  db.prepare("INSERT INTO member (id, mobile, status) VALUES (1, '18800007777', 1)").run();
  db.close();
}

function postQuote(body, userId = 1) {
  return new Promise((resolve) => {
    const route = router.stack.find((l) => l.route && l.route.path === '/deposit_quote').route;
    const handle = route.stack[route.stack.length - 1].handle; // 最终 handler（最后一层）
    const res = { json: (b) => resolve(b) };
    handle({ body, user: { id: userId } }, res);
  });
}

test('D07：连建 3 单成功、第 4 单 429；过期腾位后可再建', async () => {
  setupDb();
  const db = getDB();
  const r1 = await postQuote({ channel: 'spei', amount_mx: 10000 });
  const r2 = await postQuote({ channel: 'spei', amount_mx: 10000 });
  const r3 = await postQuote({ channel: 'oxxo', amount_mx: 10000 });
  assert.strictEqual(r1.code, 200);
  assert.strictEqual(r2.code, 200);
  assert.strictEqual(r3.code, 200);
  const pending3 = db.prepare("SELECT count(*) c FROM mxpay_order WHERE member_id=1 AND status='pending'").get().c;
  assert.strictEqual(pending3, 3);
  const r4 = await postQuote({ channel: 'spei', amount_mx: 10000 });
  assert.strictEqual(r4.code, 429);
  assert.ok(/ERR_TOO_MANY_PENDING/.test(r4.msg));
  // 置一单 expired（过期 job 语义）→ 腾位可再建
  db.prepare("UPDATE mxpay_order SET status='expired' WHERE pay_id=?").run(r1.data.pay_id);
  const r5 = await postQuote({ channel: 'spei', amount_mx: 10000 });
  assert.strictEqual(r5.code, 200);
  // 上限按会员隔离：会员 2 不受会员 1 在途影响
  const r6 = await postQuote({ channel: 'spei', amount_mx: 10000 }, 2);
  assert.strictEqual(r6.code, 200);
});
