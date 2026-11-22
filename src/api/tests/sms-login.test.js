// H05：手机验证码登录（mock 发码 hash 落库/频控/attempts 锁/单次消费/sms_login/未注册/adult 强制/mock 回显开关）
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'sms-login-h05.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-loop-g-h05-16+;';
process.env.SMS_PROVIDER = 'mock';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');
const loginRouter = require('../routes/login');
const authRouter = require('../routes/auth');

function call(router, routePath, method, body) {
  const layer = router.stack.find((l) => l.route && l.route.path === routePath && l.route.methods[method]);
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  handle({ body, headers: {}, ip: '10.0.0.9' }, { json: (b) => { out = b; } });
  return out;
}

function setup() {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE IF NOT EXISTS member (id INTEGER PRIMARY KEY, mobile TEXT UNIQUE, password TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, country_code TEXT DEFAULT 'MX', currency_code TEXT DEFAULT 'MXN', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(`CREATE TABLE IF NOT EXISTS track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS track_event_log (id INTEGER PRIMARY KEY, channel TEXT, event TEXT, value REAL, response TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/024_sms_code_log')(db);
  for (const t of ['member', 'goods', 'prize_record', 'track_settings', 'track_event_log', 'sms_code_log', 'mxpay_order']) {
    try { db.exec(`DELETE FROM ${t}`); } catch { /* 表未建 */ }
  }
  db.prepare("INSERT INTO member (mobile, password, status) VALUES ('5215512345678', 'x', 1)").run();
  db.close();
}

test('H05：mock 发码落库（hash 不存明文）+mock 回显开关', () => {
  setup();
  const r = call(loginRouter, '/send_sms', 'post', { mobile: '5215512345678' });
  assert.strictEqual(r.code, 200);
  assert.ok(r.data && r.data.mock_code && r.data.mock === true, 'mock 态回显 code');
  const row = getDB().prepare("SELECT * FROM sms_code_log ORDER BY id DESC LIMIT 1").get();
  assert.ok(row.code_hash && row.code_hash.length === 64, 'sha256 hash 落库');
  assert.ok(!JSON.stringify(row).includes(r.data.mock_code), '明文不落库');
  assert.strictEqual(row.used, 0);
});

test('H05：60s 频控 429（同号连发）', () => {
  const r = call(loginRouter, '/send_sms', 'post', { mobile: '5215512345678' });
  assert.strictEqual(r.code, 429);
  assert.ok(/ERR_SMS_COOLDOWN/.test(r.msg));
});

test('H05：sms_login 成功会话 / 错码 attempts+1 / used 单次消费', () => {
  setup(); // 重置夹具（新码）
  const r0 = call(loginRouter, '/send_sms', 'post', { mobile: '5215512345678' });
  const code = r0.data.mock_code;
  // 错码
  const wrong = call(loginRouter, '/sms_login', 'post', { mobile: '5215512345678', code: '000000', adult_confirmed: true });
  assert.strictEqual(wrong.code, 422);
  assert.ok(/ERR_CODE_WRONG/.test(wrong.msg));
  const attempts = getDB().prepare("SELECT attempts FROM sms_code_log ORDER BY id DESC LIMIT 1").get().attempts;
  assert.strictEqual(attempts, 1, 'attempts+1');
  // 正确码
  const ok = call(loginRouter, '/sms_login', 'post', { mobile: '5215512345678', code, adult_confirmed: true });
  assert.strictEqual(ok.code, 200);
  assert.ok(ok.data.token, 'JWT 会话');
  // used 单次消费（重放拒绝）
  const replay = call(loginRouter, '/sms_login', 'post', { mobile: '5215512345678', code, adult_confirmed: true });
  assert.strictEqual(replay.code, 422);
  assert.ok(/ERR_CODE_INVALID/.test(replay.msg));
});

test('H05：adult_confirmed 强制 / 未注册 422', () => {
  setup();
  const r0 = call(loginRouter, '/send_sms', 'post', { mobile: '5215512345678' });
  const code = r0.data.mock_code;
  const noAdult = call(loginRouter, '/sms_login', 'post', { mobile: '5215512345678', code, adult_confirmed: false });
  assert.strictEqual(noAdult.code, 422);
  assert.ok(/ERR_ADULT_REQUIRED/.test(noAdult.msg));
  // 码已被上面消费一次？未消费（adult 校验先于消费）——用掉它验证未注册路径：先删 member
  getDB().prepare("DELETE FROM member WHERE mobile='5215512345678'").run();
  const unreg = call(loginRouter, '/sms_login', 'post', { mobile: '5215512345678', code, adult_confirmed: true });
  assert.strictEqual(unreg.code, 422);
  assert.ok(/ERR_NOT_REGISTERED/.test(unreg.msg));
});

test('H05：sms 通道 config（mock 缺省/凭证不齐自动降级）', () => {
  const sms = require('../services/sms');
  const cfg = sms.config();
  assert.strictEqual(cfg.provider, 'mock');
  assert.strictEqual(cfg.mock, true);
});
