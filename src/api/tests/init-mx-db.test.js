// N54：全新库初始化（子进程真实执行 init-mx-db.js）与估值导入工具测试。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawnSync } = require('child_process');

const NODE = process.execPath;
const API = path.resolve(__dirname, '..');
const INIT = path.join(API, 'scripts', 'init-mx-db.js');
const IMPORT = path.join(API, 'scripts', 'import-msrp-sources.js');

function tmpdb(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n54-init-'));
  return path.join(dir, name);
}

function runInit(dbPath, env) {
  const r = spawnSync(NODE, [INIT], { cwd: API, encoding: 'utf8', timeout: 180000,
    env: { ...process.env, MX_DB_PATH: dbPath, PATH: process.env.PATH, ...env } });
  return { code: r.status, out: String(r.stdout || '') + String(r.stderr || '') };
}

function count(dbPath, sql) {
  const Database = require(path.join(API, 'node_modules', 'better-sqlite3'));
  const db = new Database(dbPath, { readonly: true });
  const r = db.prepare(sql).get().c;
  db.close();
  return r;
}

test('N54 全新库：迁移数=目录 .js 数；country_price≥36；生产形态 member/digital_code 0、admin 恰 1、盒子全下架', () => {
  const db = tmpdb('fresh.db');
  const dirJs = fs.readdirSync(path.join(API, 'migrations')).filter((f) => f.endsWith('.js')).length;
  const r = runInit(db, { NODE_ENV: 'development', ADMIN_PASSWORD: 'init-test-pass-123456' });
  assert.strictEqual(r.code, 0, 'init 退出码 0: ' + r.out.slice(-600));
  const m = r.out.match(/迁移=(\d+)\/(\d+)/);
  assert.ok(m, '输出含迁移数: ' + r.out.slice(-400));
  assert.strictEqual(Number(m[1]), dirJs, `迁移执行数 ${m[1]} = 目录 .js 数 ${dirJs}`);
  assert.ok(/country_price=(\d+)/.test(r.out) && Number(r.out.match(/country_price=(\d+)/)[1]) >= 36, 'country_price ≥ 36');
  assert.strictEqual(count(db, 'SELECT count(*) c FROM member'), 0, 'member 0 行（生产链不含测试账号）');
  assert.strictEqual(count(db, 'SELECT count(*) c FROM digital_code'), 0, 'digital_code 0 行（生产链不含数字码）');
  assert.strictEqual(count(db, 'SELECT count(*) c FROM admin'), 1, 'admin 恰 1 行');
  assert.strictEqual(count(db, 'SELECT count(*) c FROM blind_box WHERE id >= 8001 AND status = 1'), 0, '生产形态盒子全下架');
  console.log(`  fresh: 迁移 ${m[1]}/${m[2]} country_price=${r.out.match(/country_price=(\d+)/)[1]} member=0 digital=0 admin=1 在售=0`);
}, { timeout: 240000 });

test('N54 非生产带 --dev-fixtures：盒子在售 + 18800009999 has_password=1 + seed_pool 假码', () => {
  const db = tmpdb('dev.db');
  const r = spawnSync(NODE, [INIT, '--dev-fixtures'], { cwd: API, encoding: 'utf8', timeout: 240000,
    env: { ...process.env, MX_DB_PATH: db, NODE_ENV: 'development', PATH: process.env.PATH } });
  // R01：断言消息带 stdout+stderr+signal——子进程异常退出（flake）时不再只有 stdout 尾、stderr 不丢
  assert.strictEqual(r.status, 0, `status=${r.status} signal=${r.signal}\n[stdout tail]\n${String(r.stdout || '').slice(-400)}\n[stderr tail]\n${String(r.stderr || '').slice(-400)}`);
  assert.strictEqual(count(db, 'SELECT count(*) c FROM blind_box WHERE id >= 8001 AND status = 1'), 12, '盒子全在售');
  const Database = require(path.join(API, 'node_modules', 'better-sqlite3'));
  const d = new Database(db, { readonly: true });
  const acc = d.prepare("SELECT has_password FROM member WHERE mobile = '18800009999'").get();
  assert.ok(acc && acc.has_password === 1, '测试账号存在且 has_password=1');
  assert.ok(d.prepare("SELECT count(*) c FROM digital_code WHERE vendor = 'seed_pool'").get().c > 0, '有 seed_pool 假码');
  d.close();
  console.log('  dev: 在售=12 18800009999 has_password=1 seed_pool>0');
}, { timeout: 240000 });

test('N54 重复执行：跳过种子、盒子两表逐行不变', () => {
  const db = tmpdb('again.db');
  runInit(db, { NODE_ENV: 'development' });
  const Database = require(path.join(API, 'node_modules', 'better-sqlite3'));
  const crypto = require('crypto');
  const snap = () => {
    const d = new Database(db, { readonly: true });
    const h = (t) => crypto.createHash('sha256').update(JSON.stringify(d.prepare(`SELECT * FROM ${t} ORDER BY id`).all())).digest('hex');
    const box = h('blind_box'), bg = h('blind_box_goods');
    const cp = d.prepare('SELECT count(*) c FROM country_price').get().c;
    const cc = d.prepare('SELECT count(*) c FROM campaign_config').get().c;
    d.close();
    return { box, bg, cp, cc };
  };
  const before = snap();
  const r = runInit(db, { NODE_ENV: 'development' });
  assert.strictEqual(r.code, 0);
  assert.ok(/跳过种子链/.test(r.out), '输出含跳过种子: ' + r.out.slice(-300));
  const after = snap();
  assert.strictEqual(after.box, before.box, 'blind_box 逐行不变');
  assert.strictEqual(after.bg, before.bg, 'blind_box_goods 逐行不变');
  assert.strictEqual(after.cp, before.cp); assert.strictEqual(after.cc, before.cc);
  console.log('  rerun: 跳过种子，哈希一致');
}, { timeout: 300000 });

test('N54 生产缺口令 → 非 0 且目标文件不存在；生产请求开发夹具链 → 非 0', () => {
  const missing = tmpdb('never.db');
  const r = runInit(missing, { NODE_ENV: 'production' });
  delete process.env.ADMIN_PASSWORD;
  assert.notStrictEqual(r.code, 0, '生产缺口令非 0 退出');
  assert.ok(/ADMIN_PASSWORD/.test(r.out), '输出含 ADMIN_PASSWORD 提示');
  assert.ok(!fs.existsSync(missing), '目标库未创建');
  const withFixtures = tmpdb('never2.db');
  // --dev-fixtures 在生产直接拒绝（不先建库）
  const r3 = spawnSync(NODE, [INIT, '--dev-fixtures'], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: withFixtures, NODE_ENV: 'production', ADMIN_PASSWORD: 'prod-drill-passw0rd-long', PATH: process.env.PATH } });
  assert.notStrictEqual(r3.status, 0, '生产带 --dev-fixtures 非 0');
  assert.ok(/dev-fixtures/.test(String(r3.stderr || '') + String(r3.stdout || '')));
  assert.ok(!fs.existsSync(withFixtures), '生产夹具链库未创建');
  console.log('  生产缺口令拒 + 生产夹具链拒，库均未创建');
}, { timeout: 120000 });

test('N54 生产带强口令：admin 哈希与 admin123456 比对不成立', () => {
  const db = tmpdb('prod.db');
  const r = runInit(db, { NODE_ENV: 'production', ADMIN_PASSWORD: 'prod-drill-passw0rd-long' });
  assert.strictEqual(r.code, 0, r.out.slice(-300));
  const bcrypt = require(path.join(API, 'node_modules', 'bcryptjs'));
  const Database = require(path.join(API, 'node_modules', 'better-sqlite3'));
  const d = new Database(db, { readonly: true });
  const a = d.prepare("SELECT password FROM admin WHERE username = 'admin'").get();
  assert.ok(a, 'admin 存在');
  assert.strictEqual(bcrypt.compareSync('admin123456', a.password), false, '与默认口令比对不成立');
  d.close();
  console.log('  prod: admin 哈希 ≠ admin123456');
}, { timeout: 240000 });
