// H05：手机验证码登录（mock 发码 hash 落库/频控/attempts 锁/单次消费/sms_login/adult 强制/mock 回显开关）
// LOOP-K N18（G-50/G-58）：验证码登录即注册；号码规范化后为 10 位——10 位号测试一律用一次性临时库（G-58），
// member 表用 schema.sql 全量定义 + 迁移 003/020/024/034/035（建号路径的欢迎奖经 wallet.credit 写 mx_wallet_ledger）。
const fs = require('fs');
const path = require('path');
const os = require('os');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sms-login-n18-'));
process.env.MX_DB_PATH = path.join(tmpDir, 'sms-login.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-loop-g-h05-16+;';
process.env.SMS_PROVIDER = 'mock';

const { test, after } = require('node:test');
const assert = require('node:assert');
const { getDB } = require('../lib/db');
const loginRouter = require('../routes/login');

// 与 10 位号同形的合法写法（G-58：+52 前缀剥成 10 位入库）
const PHONE_RAW = '+52 55 1234 5678';
const PHONE = '5512345678';

function call(router, routePath, method, body) {
  const layer = router.stack.find((l) => l.route && l.route.path === routePath && l.route.methods[method]);
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  handle({ body, headers: {}, ip: '10.0.0.9' }, { json: (b) => { out = b; } });
  return out;
}

function setup() {
  const db = getDB();
  const { init } = require('../lib/db');
  init(); // schema.sql（member 等全量表）
  // 迁移链：003（prize_cash 等）→ 020（currency_code）→ 024（sms_code_log）→ 034（mx_wallet_ledger）→ 035（has_password）
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/020_member_currency')(db);
  require('../migrations/024_sms_code_log')(db);
  require('../migrations/034_wallet_ledger')(db);
  require('../migrations/035_member_has_password')(db);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  for (const t of ['member', 'sms_code_log', 'mx_wallet_ledger', 'track_settings', 'track_event_log', 'campaign_config', 'campaign_reward_log', 'campaign_participation']) {
    try { db.exec(`DELETE FROM ${t}`); } catch { /* 表未建 */ }
  }
  db.prepare("INSERT INTO member (mobile, password, has_password, status) VALUES (?, 'x', 0, 1)").run(PHONE);
  return db;
}

after(() => {
  try { require('../lib/db').close(); } catch { /* 已关 */ }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* 清理 */ }
});

test('H05：mock 发码落库（hash 不存明文）+mock 回显开关', () => {
  setup();
  const r = call(loginRouter, '/send_sms', 'post', { mobile: PHONE_RAW });
  assert.strictEqual(r.code, 200);
  assert.ok(r.data && r.data.mock_code && r.data.mock === true, 'mock 态回显 code');
  const row = getDB().prepare("SELECT * FROM sms_code_log ORDER BY id DESC LIMIT 1").get();
  assert.strictEqual(row.mobile, PHONE, '发码频控/落库用规范化后的 10 位号');
  assert.ok(row.code_hash && row.code_hash.length === 64, 'sha256 hash 落库');
  assert.ok(!JSON.stringify(row).includes(r.data.mock_code), '明文不落库');
  assert.strictEqual(row.used, 0);
});

test('H05：60s 频控 429（同号连发）', () => {
  const r = call(loginRouter, '/send_sms', 'post', { mobile: PHONE_RAW });
  assert.strictEqual(r.code, 429);
  assert.ok(/ERR_SMS_COOLDOWN/.test(r.msg));
});

test('H05：sms_login 成功会话 / 错码 attempts+1 / used 单次消费', () => {
  setup(); // 重置夹具（新码）
  const r0 = call(loginRouter, '/send_sms', 'post', { mobile: PHONE_RAW });
  const code = r0.data.mock_code;
  // 错码
  const wrong = call(loginRouter, '/sms_login', 'post', { mobile: PHONE_RAW, code: '000000', adult_confirmed: true });
  assert.strictEqual(wrong.code, 422);
  assert.ok(/ERR_CODE_WRONG/.test(wrong.msg));
  const attempts = getDB().prepare("SELECT attempts FROM sms_code_log ORDER BY id DESC LIMIT 1").get().attempts;
  assert.strictEqual(attempts, 1, 'attempts+1');
  // 正确码
  const ok = call(loginRouter, '/sms_login', 'post', { mobile: PHONE_RAW, code, adult_confirmed: true });
  assert.strictEqual(ok.code, 200);
  assert.ok(ok.data.token, 'JWT 会话');
  // used 单次消费（重放拒绝）
  const replay = call(loginRouter, '/sms_login', 'post', { mobile: PHONE_RAW, code, adult_confirmed: true });
  assert.strictEqual(replay.code, 422);
  assert.ok(/ERR_CODE_INVALID/.test(replay.msg));
});

test('H05：adult_confirmed 强制 / 未注册 + 正确码 + 成年声明 → 登录即注册（N18/G-50）', () => {
  setup();
  const r0 = call(loginRouter, '/send_sms', 'post', { mobile: PHONE_RAW });
  const code = r0.data.mock_code;
  const noAdult = call(loginRouter, '/sms_login', 'post', { mobile: PHONE_RAW, code, adult_confirmed: false });
  assert.strictEqual(noAdult.code, 422);
  assert.ok(/ERR_ADULT_REQUIRED/.test(noAdult.msg));
  // adult 校验先于消费——验证码仍可用；删掉夹具会员走「未注册」路径
  getDB().prepare("DELETE FROM member WHERE mobile = ?").run(PHONE);
  const before = getDB().prepare('SELECT count(*) c FROM member').get().c;
  const unreg = call(loginRouter, '/sms_login', 'post', { mobile: PHONE_RAW, code, adult_confirmed: true });
  assert.strictEqual(unreg.code, 200, '验证码正确即创建账户并登录');
  assert.ok(unreg.data && unreg.data.token, '返回令牌');
  const afterRows = getDB().prepare('SELECT count(*) c FROM member').get().c;
  assert.strictEqual(afterRows, before + 1, 'member 表新增一行');
  const created = getDB().prepare('SELECT mobile, has_password, password FROM member WHERE mobile = ?').get(PHONE);
  assert.ok(created, '账户已建');
  assert.strictEqual(created.has_password, 0, '新账户未设置密码');
  assert.ok(!String(created.password || '').startsWith('$2'), '占位口令不以 $2 开头（G-59）');
});

test('H05：sms 通道 config（mock 缺省/凭证不齐自动降级）', () => {
  const sms = require('../services/sms');
  const cfg = sms.config();
  assert.strictEqual(cfg.provider, 'mock');
  assert.strictEqual(cfg.mock, true);
});
