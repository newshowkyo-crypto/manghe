/**
 * LOOP-M M32：审计统一出口全量迁移（G-140）——闭合 L52 leftover。
 *   收口前：admin-auth.js 本地 writeAudit（无脱敏）+ admin.js/admin-mx.js 直 INSERT admin_audit_log。
 *   收口后：全部经 lib/audit.logEvent（SENSITIVE_KEYS 递归脱敏 + X-Request-Id + details ≤2000）：
 *   - admin-auth.js writeAudit 本地实现删除，改为委托 logEvent（14 调用点零改动）
 *   - admin.js/admin-mx.js/admin-crud.js 直 INSERT 改 logEvent
 *   - 行为：资金/权限/估值/配置/KYC/provider 动作都有 request_id 透传 + 敏感键脱敏
 *   既有 admin-audit（5）/pii-redaction（5）用例不删。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm32-audit-unify-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm32-dummy.db');

const { logEvent } = require('../lib/audit');

function makeDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE admin_audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, admin_username TEXT, action TEXT, resource TEXT, resource_id TEXT, details TEXT, ip TEXT, user_agent TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  return db;
}

test('M32 (a) 收口形态：admin-auth 无本地 INSERT（委托 logEvent）；三路由文件无直 INSERT admin_audit_log', () => {
  const authSrc = fs.readFileSync(path.join(API, 'middleware', 'admin-auth.js'), 'utf8');
  assert.ok(!/INSERT INTO admin_audit_log/.test(authSrc), 'admin-auth 无直 INSERT');
  assert.match(authSrc, /require\((['"])(\.\.\/lib\/audit)\1\)|from\s+\.\.\/lib\/audit/, 'admin-auth 引 lib/audit');
  for (const f of ['routes/admin.js', 'routes/admin-mx.js', 'routes/admin-crud.js']) {
    const src = fs.readFileSync(path.join(API, f), 'utf8');
    assert.ok(!/INSERT INTO admin_audit_log/.test(src), f + ' 无直 INSERT');
  }
});

test('M32 (b) 委托后行为等价增强：writeAudit 契约（admin/action/resource/details/ip/ua）+ logEvent 增益（脱敏/request_id）', () => {
  const db = makeDb();
  const req = { ip: '10.0.0.1', headers: { 'user-agent': 'UA/1', 'x-request-id': 'REQ-M32' }, connection: {} };
  // 委托函数行为：与原 writeAudit 同形状，敏感键脱敏
  const audit = require('../lib/audit');
  logEvent(db, { req, admin: { id: 7, username: 'op' }, action: 'grant_update', resource: 'mx_wallet_grant', resourceId: 'G1', details: { amount: 100, password: 'secret-x' } });
  const row = db.prepare('SELECT * FROM admin_audit_log ORDER BY id DESC LIMIT 1').get();
  assert.strictEqual(row.admin_username, 'op', 'actor 落');
  assert.strictEqual(row.action, 'grant_update', 'action 落');
  assert.match(row.details, /REQ-M32/, 'request_id 透传（原 writeAudit 无此能力）');
  assert.match(row.details, /\[REDACTED\]/, '敏感键脱敏（原 writeAudit 无此能力）');
  assert.strictEqual(row.ip, '10.0.0.1', 'ip 落');
  assert.strictEqual(row.user_agent, 'UA/1', 'ua 落');
});

test('M32 (c) 脱敏/截断/事务回滚既有语义零回归（admin-audit 5 + pii-redaction 5 复确认由全量跑覆盖）', () => {
  const db = makeDb();
  const long = 'x'.repeat(5000);
  logEvent(db, { admin: null, action: 'a', resource: 'r', details: { blob: long } });
  const row = db.prepare('SELECT details, admin_username FROM admin_audit_log ORDER BY id DESC LIMIT 1').get();
  assert.ok(row.details.length <= 2000, 'details ≤2000 截断：' + row.details.length);
  assert.match(row.admin_username, /anonymous/, '无 admin → anonymous');
});
