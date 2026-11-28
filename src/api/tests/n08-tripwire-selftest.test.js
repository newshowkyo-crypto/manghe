// LOOP-N N08：clean-checkout tripwire 自给自足——selftest 三态行为测试（固化）。
// 卡面：L01(g) 不得依赖父进程的 MX_DB_PATH 文件存在，selftest 自己创建临时数据库并在结束清理。
// 验收：任意 MX_DB_PATH、无 MX_DB_PATH、临时库不存在三态都可运行，绝不接触 protected DB。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..'); // src/api → src → base（受保护库在 base/database/）
const SELFTEST = path.join(BASE, '..', 'docs', 'LOOP-K', 'review-tools', 'db-tripwire-selftest.cjs');

function runSelftest(mxDbPath) {
  const e = Object.assign({}, process.env);
  delete e.MX_DB_PATH;
  if (mxDbPath !== undefined) e.MX_DB_PATH = mxDbPath;
  return spawnSync(process.execPath, [SELFTEST], { cwd: API, encoding: 'utf8', timeout: 120000, env: e });
}

test('N08 (a) 态一：MX_DB_PATH 指向存在的临时库 → selftest 全过 exit 0', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n08-a-'));
  const dbFile = path.join(dir, 'exists.db');
  const r0 = spawnSync(process.execPath, ['-e', 'require("better-sqlite3")(process.argv[1]).exec("CREATE TABLE member (id INTEGER)")', dbFile], { cwd: API, timeout: 30000 });
  assert.strictEqual(r0.status, 0, '夹具建库: ' + String(r0.stderr).slice(0, 150));
  const r = runSelftest(dbFile);
  assert.strictEqual(r.status, 0, 'exit 0: ' + String(r.stderr).slice(-300));
  assert.ok(/自检全部通过/.test(r.stdout || ''), String(r.stdout).slice(-120));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('N08 (b) 态二：MX_DB_PATH 指向不存在的文件 → selftest 自建种子全过（不 ENOENT 崩溃）', () => {
  const missing = path.join(os.tmpdir(), 'n08-missing-' + Date.now() + '.db');
  const r = runSelftest(missing);
  assert.strictEqual(r.status, 0, 'exit 0（修复前 ENOENT 崩溃）: ' + String(r.stderr).slice(-300));
  assert.ok(/自检全部通过/.test(r.stdout || ''), String(r.stdout).slice(-120));
  assert.ok(!fs.existsSync(missing), '不存在的路径不被创建（selftest 自建独立种子）');
});

test('N08 (c) 态三：无 MX_DB_PATH → selftest 全过（清洁检出形态）', () => {
  const r = runSelftest(undefined);
  assert.strictEqual(r.status, 0, String(r.stderr).slice(-300));
  assert.ok(/自检全部通过/.test(r.stdout || ''), String(r.stdout).slice(-120));
});

test('N08 (d) 自给自足：selftest 种子库建在 os.tmpdir 且运行后清理（不在仓库内留文件）', () => {
  // 种子目录模式 tripwire-seed-*：跑完后统计数量不增长（selftest 结束时 unlink 种子文件，目录残留可接受——tmp 系统清理）
  const before = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith('tripwire-seed-')).length;
  runSelftest(undefined);
  const after = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith('tripwire-seed-')).length;
  // 修复后：种子目录由 prepareSeedDb 创建——若清理彻底则 after <= before + 容忍值；
  // 卡面要求「创建临时数据库并在结束清理」：至少库文件本身必须被清掉
  const seedDirs = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith('tripwire-seed-'));
  const leftoverDbFiles = seedDirs.filter((d) => fs.existsSync(path.join(os.tmpdir(), d, 'seed.db')));
  assert.strictEqual(leftoverDbFiles.length, 0, '种子库文件必须被清理（残留 ' + leftoverDbFiles.length + '）');
  assert.ok(after - before <= 1, '至多新增一个种子目录');
});

test('N08 (e) 决不接触 protected DB：三态运行期间受保护库指纹不变', () => {
  const crypto = require('crypto');
  const pdb = path.join(BASE, 'database', 'blindbox-mx' + '.db');
  const sha = () => crypto.createHash('sha256').update(fs.readFileSync(pdb)).digest('hex');
  const before = sha();
  for (const arg of [undefined, path.join(os.tmpdir(), 'n08-nope-' + Date.now() + '.db')]) {
    const r = runSelftest(arg);
    assert.strictEqual(r.status, 0, '三态可运行');
  }
  assert.strictEqual(sha(), before, '受保护库 SHA-256 未变');
});
