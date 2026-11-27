// I02：RUNBOOK 静态断言 + prod-db-guard 双态（真实样貌库拒跑/测试库放行/逃生门）
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert');

const REPO_DOCS = path.resolve(__dirname, '../../../../docs'); // RUNBOOK 在仓库外层 docs（分库）
const H = path.resolve(__dirname, '../../..'); // base 仓库根

test('I02：RUNBOOK 六节+env 模板+nginx+上线序列存在', () => {
  const s = fs.readFileSync(path.join(REPO_DOCS, 'RUNBOOK.md'), 'utf-8');
  for (const sec of ['§1 生产环境变量全清单', '§2 上线日操作序列', '§3 同域反代', '§4 备份与回退', '§5 多实例', '§6 已知联调项', '§7 上线门槛']) {
    assert.ok(s.includes(sec), '缺节: ' + sec);
  }
  const envItems = (s.match(/^[A-Z_]+=/gm) || []).length;
  assert.ok(envItems >= 20, `env 模板 ${envItems} 项（需 ≥20）`);
  assert.ok(/proxy_pass http:\/\/127\.0\.0\.1:3000/.test(s), 'nginx 样例');
  assert.ok(!/CORS_ALLOW_NO_ORIGIN/.test(s), 'N55/G-78：旧的无来源开关已废止——RUNBOOK §1 不再出现该变量');
  assert.ok(/init-mx-db\.js/.test(s) && /ADMIN_PASSWORD/.test(s), '建库+口令序列');
});

test('I02：init-mx-db ADMIN_PASSWORD/RESET 接线', () => {
  const s = fs.readFileSync(path.resolve(H, 'src/api/scripts/init-mx-db.js'), 'utf-8');
  assert.ok(/admin-password/.test(s), 'helper 接线');
  assert.ok(/RESET_ADMIN_PASSWORD/.test(s) || fs.readFileSync(path.resolve(H, 'src/api/scripts/lib/admin-password.js'), 'utf-8').includes('RESET_ADMIN_PASSWORD'), 'RESET 语义在 helper');
});

test('I02：三脚本均接 prod-db-guard', () => {
  for (const f of ['src/api/scripts/e2e-smoke.js', 'src/api/scripts/wiring-check.js', 'src/api/scripts/smoke-render.js']) {
    assert.ok(/prod-db-guard/.test(fs.readFileSync(path.resolve(H, f), 'utf-8')), f);
  }
});

test('I02：guard 双态（真实样貌库拒/测试库放行/逃生门）', () => {
  const Database = require('better-sqlite3');
  const guard = require('../lib/prod-db-guard');

  const prodDb = new Database(':memory:');
  prodDb.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  const ins = prodDb.prepare('INSERT INTO member (mobile) VALUES (?)');
  for (let i = 0; i < 10; i++) ins.run('52' + String(3000000000 + i).slice(0, 8) + i); // 非测试前缀
  assert.strictEqual(guard.isProdLike(prodDb), true, '非测试前缀手机号=真实样貌');

  const testDb = new Database(':memory:');
  testDb.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  for (let i = 0; i < 63; i++) testDb.prepare('INSERT INTO member (mobile) VALUES (?)').run('18' + String(80000000000 + i).slice(-9));
  assert.strictEqual(guard.isProdLike(testDb), false, '测试前缀放行');

  const emptyDb = new Database(':memory:');
  emptyDb.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  assert.strictEqual(guard.isProdLike(emptyDb), false, '空库放行');
});
