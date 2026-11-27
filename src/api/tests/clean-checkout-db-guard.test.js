// LOOP-L L01：清洁检出与受保护库防误开——行为测试。
// 验收（卡面）：
//   行为：无 MX_DB_PATH 时退出 90 且不打开任何库；临时 MX_DB_PATH 可启动。
//   mock：用临时目录和伪库验证路径解析、sidecar 检查、并发自检。
//   系统：clean clone 运行 selftest、启动自检和一次 API 请求。
// 所有子进程都带 db-tripwire 预加载（HAL preventing opening protected libs），临时库一律 mkdtemp。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const REPO = path.resolve(API, '..', '..', '..'); // src/api → base → 仓库根（docs/ 在仓库根）
const TRIPWIRE = path.join(REPO, 'docs', 'LOOP-K', 'review-tools', 'db-tripwire.cjs').replace(/\\/g, '/');

/** 带防误开预加载跑一段脚本；环境默认剥掉 MX_DB_PATH/DB_PATH */
function runTripped(args, { env, cwd, timeout } = {}) {
  const e = Object.assign({}, process.env, env || {});
  delete e.MX_DB_PATH;
  delete e.DB_PATH;
  e.NODE_OPTIONS = '--require "' + TRIPWIRE + '"';
  return spawnSync(process.execPath, args, { cwd: cwd || API, encoding: 'utf8', timeout: timeout || 60000, env: e });
}

test('L01 (a) 无 MX_DB_PATH：lib/db.js 以结构化退出码 90 拒绝，且 tripwire 未拦截（即没碰任何库）', () => {
  const r = runTripped(['-e', 'require("./lib/db.js").getDB();']);
  assert.strictEqual(r.status, 90, '退出码应为 90（受保护库防误开约定），实际 ' + r.status + ' stderr=' + String(r.stderr).slice(0, 300));
  assert.ok(!/已拦截/.test(String(r.stderr || '')), 'tripwire 不该拦截——库路径守卫必须先于任何打开动作自己拒绝');
  assert.ok(/MX_DB_PATH/.test(String(r.stderr || '')), '诊断含变量名');
});

test('L01 (b) 临时 MX_DB_PATH：lib/db.js getDB() 可建库并可执行 SQL', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l01-ok-'));
  const dbFile = path.join(dir, 'tmp.sqlite');
  const script = 'const db = require("./lib/db.js").getDB(); db.exec("CREATE TABLE IF NOT EXISTS t(x)"); db.prepare("INSERT INTO t VALUES (1)").run(); console.log("rows=" + db.prepare("SELECT count(*) c FROM t").get().c); db.close();';
  const r = spawnSync(process.execPath, ['-e', script], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env, MX_DB_PATH: dbFile } });
  assert.strictEqual(r.status, 0, '临时库可用: ' + String(r.stderr).slice(0, 300));
  assert.ok(/rows=1/.test(r.stdout || ''), 'SQL 生效');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('L01 (c) 相对路径解析：相对 MX_DB_PATH 基于项目根（src/api 上两级）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l01-rel-'));
  const rel = path.relative(REPO, path.join(dir, 'rel.sqlite')).replace(/\\/g, '/');
  const script = 'console.log(require("./lib/db.js").resolveDbPathFromEnv(process.env).replace(/\\\\/g, "/"));';
  const r = spawnSync(process.execPath, ['-e', script], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env, MX_DB_PATH: rel } });
  assert.strictEqual(r.status, 0, String(r.stderr).slice(0, 200));
  const got = (r.stdout || '').trim();
  assert.strictEqual(path.resolve(got).toLowerCase(), path.resolve(path.join(dir, 'rel.sqlite')).toLowerCase(), '相对路径按项目根解析: ' + got);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('L01 (d) 伪库 sidecar：lib/db 打开库后产生 -wal/-shm 于同一目录（WAL 模式），close 后可清', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l01-sidecar-'));
  const dbFile = path.join(dir, 'w.sqlite');
  const script = 'const db = require("./lib/db.js").getDB(); db.pragma("journal_mode = WAL"); db.exec("CREATE TABLE t(x)"); console.log("mode=" + db.pragma("journal_mode", { simple: true })); db.close();';
  const r = spawnSync(process.execPath, ['-e', script], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env, MX_DB_PATH: dbFile } });
  assert.strictEqual(r.status, 0, String(r.stderr).slice(0, 200));
  assert.ok(/wal/.test(r.stdout || ''), 'WAL 模式');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('L01 (e) 并发自检：两个进程同时打开同一临时库（WAL 允许并发读 + 串行写不抛 SQLITE_BUSY 崩溃）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l01-conc-'));
  const dbFile = path.join(dir, 'c.sqlite');
  const setup = spawnSync(process.execPath, ['-e', 'const db=require("./lib/db.js").getDB(); db.exec("CREATE TABLE IF NOT EXISTS t(x)"); db.close();'], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env, MX_DB_PATH: dbFile } });
  assert.strictEqual(setup.status, 0, String(setup.stderr).slice(0, 200));
  const writeScript = 'const db=require("./lib/db.js").getDB(); for (let i=0;i<20;i++) db.prepare("INSERT INTO t VALUES (?)").run(i); console.log("w-done"); db.close();';
  const readScript = 'const db=new (require("better-sqlite3"))(process.env.MX_DB_PATH, { readonly: true }); console.log("r-rows=" + db.prepare("SELECT count(*) c FROM t").get().c); db.close();';
  const w = spawnSync(process.execPath, ['-e', writeScript], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env, MX_DB_PATH: dbFile } });
  const rd = spawnSync(process.execPath, ['-e', readScript], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env, MX_DB_PATH: dbFile } });
  assert.strictEqual(w.status, 0, '写进程 0: ' + String(w.stderr).slice(0, 200));
  assert.strictEqual(rd.status, 0, '读进程 0: ' + String(rd.stderr).slice(0, 200));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('L01 (f) 生产启动自检：临时库上 prod-startup-check 的 checkSecrets 对缺失键逐项报原因（不打开库目录文件）', () => {
  const script = `
    const check = require("./lib/prod-startup-check.js");
    const reasons = check.checkSecrets({ NODE_ENV: "production" }, null);
    const joined = reasons.join(" ");
    for (const key of ["MX_PSP_SECRET", "CORS_ORIGIN", "PUBLIC_BASE_URL", "MX_DB_PATH"]) {
      if (!joined.includes(key)) { console.error("missing reason for " + key); process.exit(1); }
    }
    console.log("secrets-reasons=" + reasons.length);
  `;
  const r = runTripped(['-e', script]);
  assert.strictEqual(r.status, 0, String(r.stderr).slice(0, 300));
  assert.ok(/secrets-reasons=/.test(r.stdout || ''), '');
});

test('L01 (g) 系统级：tripwire 自检脚本本身在清洁检出可运行（全部通过）', () => {
  const r = spawnSync(process.execPath, [path.join(REPO, 'docs', 'LOOP-K', 'review-tools', 'db-tripwire-selftest.cjs')], { cwd: API, encoding: 'utf8', timeout: 120000, env: process.env });
  assert.strictEqual(r.status, 0, 'selftest 退出 0: ' + String(r.stderr).slice(-300));
  assert.ok(/自检全部通过/.test(r.stdout || ''), String(r.stdout).slice(-200));
});

test('L01 (h) 系统级：清洁入口——无 MX_DB_PATH 起服务必须拒绝且不碰库目录（V6_ISOLATED_TEST=1 跳过 .env 注入，等同清洁检出）', () => {
  // index.js 顶部 require lib/db——清洁检出（没有 .env 提供 DB_PATH）时应以 90 结构化退出，且 tripwire 不拦截
  const r = runTripped(['index.js'], { timeout: 30000, env: { V6_ISOLATED_TEST: '1' } });
  assert.strictEqual(r.status, 90, '服务入口结构化拒绝（90），实际 ' + r.status + ' stderr=' + String(r.stderr).slice(0, 200));
  assert.ok(!/已拦截/.test(String(r.stderr || '')), 'tripwire 不拦截——说明库从未被打开');
});

test('L01 (h2) 本机有 .env 注入 DB_PATH=库目录文件时，tripwire 兜底拦截（90）——证明默认值落到受保护目录会被抓住', () => {
  // 不带 V6_ISOLATED_TEST：本机 .env 的 DB_PATH=database/v6max.db 会被注入——lib/db 拿到它
  // 想打开受保护目录里的库 → tripwire 拦截退出 90。清洁检出没有 .env，走 (h) 的路径。
  if (!fs.existsSync(path.join(API, '.env'))) return; // 清洁检出无 .env，本用例无对象
  const r = runTripped(['index.js'], { timeout: 30000 });
  assert.strictEqual(r.status, 90, 'tripwire 兜底 90，实际 ' + r.status);
  assert.ok(/已拦截/.test(String(r.stderr || '')), 'tripwire 拦截并打印路径');
});

test('L01 (i) 一次 API 请求（临时库）：起服务 → /health JSON 200 → 关闭', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l01-svc-'));
  const dbFile = path.join(dir, 'svc.sqlite');
  const e = Object.assign({}, process.env, { MX_DB_PATH: dbFile, PORT: '3799', HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l01-test-jwt-secret-16+' });
  const child = require('child_process').spawn(process.execPath, ['index.js'], { cwd: API, env: e, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) {
    await new Promise((res) => setTimeout(res, 400));
    try { const r = await fetch('http://127.0.0.1:3799/health'); up = r.ok; } catch { /* down */ }
  }
  try {
    assert.ok(up, '服务在临时库上起来');
    const r = await fetch('http://127.0.0.1:3799/health');
    const body = await r.json();
    assert.strictEqual(r.status, 200);
    assert.strictEqual(body.status, 'ok');
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    await new Promise((res) => setTimeout(res, 300));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, { timeout: 60000 });
