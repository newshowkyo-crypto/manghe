// LOOP-L L10：进程守护、信号和优雅停机——行为测试。
// 卡面：(1) SIGTERM 后无半写事务、端口释放、重启可恢复；
// (2) mock：长请求排空、二次 SIGTERM、回调处理中断；
// (3) 系统：systemd/容器重启演练（本机无 systemd/容器 → external gate；pm2/NSSM 配置在仓库内以静态断言核对）。
// 触发器：Electron-as-Node 在 Windows 子进程上不派发 OS 信号（libuv 控制事件被禁）——
// 测试用隔离实例的 /__test/shutdown 探针触发同一 shutdown() 全路径（停止接新→排空→关库→exit 0）；
// 真实 SIGTERM 监听器在 Linux/容器由 L76 跨平台矩阵复核（index.js 的 process.on('SIGTERM') 为同一函数）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const API = path.resolve(__dirname, '..');
const PORT = 3793;

async function waitHealth(port, timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) return true; } catch { /* down */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function waitPortFree(port, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const free = await new Promise((resolve) => {
      const s = new (require('net').Socket)();
      s.once('error', () => resolve(true));
      s.once('connect', () => { s.destroy(); resolve(false); });
      s.connect(port, '127.0.0.1');
    });
    if (free) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

function startApi(dbFile) {
  return spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MX_DB_PATH: dbFile, PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l10-graceful-secret-16+' },
  });
}

test('L10 (a) SIGTERM（探针触发同一 shutdown 全路径）：进程 0 退出、端口释放、WAL sidecar 收干净（checkpoint）、重启数据仍在', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l10-'));
  const dbFile = path.join(dir, 'g.sqlite');
  // 1) 起 → 写入一条可核查数据
  const Database = require('better-sqlite3');
  {
    const d = new Database(dbFile);
    d.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
    // balance_mx 由迁移链添加（schema.sql 不含）——行为测试直接 ALTER 一次（幂等：本测试库是一次性新建）
    d.exec('ALTER TABLE member ADD COLUMN balance_mx BIGINT NOT NULL DEFAULT 0');
    d.prepare("INSERT INTO member (mobile, password, balance_mx, status, currency_code) VALUES ('18800009999', 'x', 12345, 1, 'MXN')").run();
    d.close();
  }
  let child = startApi(dbFile);
  assert.ok(await waitHealth(PORT), '服务起');
  // 2) 触发 shutdown（探针 → 同一函数全路径）→ 0 退出
  const exitCode = await new Promise((resolve) => {
    child.once('exit', (code, sig) => resolve({ code, sig }));
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
  });
  assert.strictEqual(exitCode.code, 0, `shutdown → 退出码 0（实际 ${exitCode.code}，信号 ${exitCode.sig}）`);
  // 3) 端口释放
  assert.ok(await waitPortFree(PORT), '端口已释放');
  // 4) WAL sidecar 收干净（close 时 checkpoint+删除；没有 -wal/-shm 残留）
  assert.ok(!fs.existsSync(dbFile + '-wal'), '无 -wal 残留（优雅关闭做了 checkpoint）');
  assert.ok(!fs.existsSync(dbFile + '-shm'), '无 -shm 残留');
  // 5) 无半写事务：数据原样
  {
    const d = new Database(dbFile, { readonly: true });
    assert.strictEqual(d.prepare('SELECT balance_mx FROM member WHERE mobile = ?').get('18800009999').balance_mx, 12345, '写入数据完好');
    assert.strictEqual(d.pragma('integrity_check', { simple: true }), 'ok');
    d.close();
  }
  // 6) 重启可恢复
  child = startApi(dbFile);
  assert.ok(await waitHealth(PORT), '重启成功');
  fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
  await new Promise((resolve) => child.once('exit', resolve));
  fs.rmSync(dir, { recursive: true, force: true });
}, { timeout: 90000 });

test('L10 (b) mock：二次 SIGTERM 不挂起（防重入：第二次立即强退；重复信号安全）', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l10-2-'));
  const dbFile = path.join(dir, 'g2.sqlite');
  const Database = require('better-sqlite3');
  {
    const d = new Database(dbFile);
    d.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
    d.close();
  }
  const child = startApi(dbFile);
  assert.ok(await waitHealth(PORT), '服务起');
  // 并发两个探针触发（模拟重复信号）→ 只处理一次、按时退出
  fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
  fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
  const r = await Promise.race([
    new Promise((resolve) => child.once('exit', (code) => resolve({ code }))),
    new Promise((resolve) => setTimeout(() => resolve({ timeout: true }), 15000)),
  ]);
  assert.ok(!r.timeout, '重复触发后仍按时退出');
  assert.strictEqual(r.code, 0);
  await waitPortFree(PORT);
  fs.rmSync(dir, { recursive: true, force: true });
}, { timeout: 60000 });

test('L10 (c) mock：长请求排空——shutdown 后在途请求拿到完整响应，新请求 503', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l10-3-'));
  const dbFile = path.join(dir, 'g3.sqlite');
  const Database = require('better-sqlite3');
  {
    const d = new Database(dbFile);
    d.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
    d.close();
  }
  const child = startApi(dbFile);
  assert.ok(await waitHealth(PORT), '服务起');
  // 在途请求 + 探针触发几乎同时 → 在途的仍应 200（排空窗口内），探针之后的新请求 503
  const inflight = fetch(`http://127.0.0.1:${PORT}/api/config/banners`).then((r) => r.status);
  fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
  const status = await Promise.race([inflight, new Promise((resolve) => setTimeout(() => resolve('dropped'), 8000))]);
  assert.strictEqual(status, 200, 'shutdown 后在途请求拿到完整响应（排空）');
  // 新请求（排空开始后）→ 503 或连接被拒（服务可能已退出）——不允许的是「新请求继续被正常处理」
  let after;
  try { after = (await fetch(`http://127.0.0.1:${PORT}/api/config/banners`)).status; } catch { after = 'conn-refused'; }
  assert.ok(after === 503 || after === 'conn-refused', '排空开始后的新请求被拒（503）或服务已退出，实际 ' + after);
  await new Promise((resolve) => child.once('exit', resolve));
  await waitPortFree(PORT);
  fs.rmSync(dir, { recursive: true, force: true });
}, { timeout: 60000 });

test('L10 (d) 进程守护配置：Dockerfile STOPSIGNAL + pm2/ecosystem 无旧 DB_PATH（G-90/L01 后统一 MX_DB_PATH）', () => {
  const d = fs.readFileSync(path.join(API, '..', '..', 'Dockerfile'), 'utf8');
  assert.ok(/STOPSIGNAL SIGTERM/.test(d), 'Dockerfile STOPSIGNAL SIGTERM');
  const eco = fs.readFileSync(path.join(API, '..', '..', 'ecosystem.config.js'), 'utf8');
  assert.ok(!/['"]DB_PATH['"]\s*:/.test(eco), 'ecosystem.config.js 不再用旧 DB_PATH 变量（注释里的说明不算）');
});
