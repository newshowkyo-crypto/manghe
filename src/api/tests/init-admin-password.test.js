// I01：ADMIN_PASSWORD 策略纯函数直测（resolveAdminPassword/applyAdminPassword）
// init-mx-db.js 为自执行脚本无 exports——策略已抽 scripts/lib/admin-password.js
const { test } = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const { resolveAdminPassword, applyAdminPassword } = require('../scripts/lib/admin-password');

function adminDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE admin (id INTEGER PRIMARY KEY, username TEXT UNIQUE, password TEXT, nickname TEXT, group_id INTEGER, status INTEGER DEFAULT 1)`);
  return db;
}

test('I01：resolveAdminPassword（缺省 null/短口令 throw/长口令返回）', () => {
  delete process.env.ADMIN_PASSWORD;
  assert.strictEqual(resolveAdminPassword(), null);
  process.env.ADMIN_PASSWORD = 'short12';
  assert.throws(() => resolveAdminPassword(), (e) => e.code === 'ERR_WEAK_ADMIN_PASSWORD');
  process.env.ADMIN_PASSWORD = 'Prod-Passw0rd-2026!';
  assert.strictEqual(resolveAdminPassword(), 'Prod-Passw0rd-2026!');
  delete process.env.ADMIN_PASSWORD;
});

test('I01：applyAdminPassword 三态（创建/重置/不动）+ bcrypt 语义', () => {
  const db = adminDb();
  process.env.ADMIN_PASSWORD = 'Prod-Passw0rd-2026!';
  const a = applyAdminPassword(db, 'admin');
  assert.strictEqual(a.action, 'created');
  assert.ok(bcrypt.compareSync('Prod-Passw0rd-2026!', db.prepare("SELECT password FROM admin WHERE username='admin'").get().password));
  assert.ok(!bcrypt.compareSync('admin123456', db.prepare("SELECT password FROM admin WHERE username='admin'").get().password));
  // 已存在默认不动
  delete process.env.ADMIN_PASSWORD;
  const b = applyAdminPassword(db, 'admin');
  assert.strictEqual(b.action, 'kept');
  // RESET 需同时带新口令
  process.env.RESET_ADMIN_PASSWORD = '1';
  assert.throws(() => applyAdminPassword(db, 'admin'), (e) => e.code === 'ERR_RESET_NEEDS_PASSWORD');
  process.env.ADMIN_PASSWORD = 'New-Prod-Pass-2026!';
  const c = applyAdminPassword(db, 'admin');
  assert.strictEqual(c.action, 'reset');
  assert.ok(bcrypt.compareSync('New-Prod-Pass-2026!', db.prepare("SELECT password FROM admin WHERE username='admin'").get().password));
  delete process.env.ADMIN_PASSWORD;
  delete process.env.RESET_ADMIN_PASSWORD;
});
