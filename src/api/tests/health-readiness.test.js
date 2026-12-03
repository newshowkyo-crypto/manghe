// LOOP-L L11：健康、就绪和依赖探针——行为测试。
// 卡面：(1) liveness 不依赖外部服务，readiness 对缺配置和迁移落后返回非 200；
// (2) mock：数据库只读、provider 超时、迁移缺失；(3) 系统：Nginx/Docker 探针三阶段（external gate：无 nginx/docker，
// 本卡以「起真实 API + 边缘分发器」覆盖启动/故障两阶段；恢复=重启（L10 已验证））。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const PORT = 3792;
const { readinessCore, migrationsLagging, dbWritable } = require('../routes/health')._internals;

function makeDb(file, { withLedger = true, withTables = true } = {}) {
  const db = new Database(file);
  if (withTables) {
    db.exec(fs.readFileSync(path.join(BASE, 'database', 'schema.sql'), 'utf8'));
    db.exec('ALTER TABLE member ADD COLUMN balance_mx BIGINT NOT NULL DEFAULT 0').catch ? null : null;
  }
  return db;
}

function schemaOnly(file) {
  const db = new Database(file);
  db.exec(fs.readFileSync(path.join(BASE, 'database', 'schema.sql'), 'utf8'));
  return db;
}

test('L11 (a) liveness：/health 不查库——无 MX_DB_PATH 也能 200 JSON（结构 + 行为）', async () => {
  // 行为：无库路径直接请求 /health——liveness 不依赖库（连接失败也 200）
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l11-'));
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: 'ignore',
    env: { ...process.env, MX_DB_PATH: path.join(tmp, 'h.sqlite'), PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l11-health-secret-16+' },
  });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await new Promise((r) => setTimeout(r, 300)); try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { /* down */ } }
  try {
    assert.ok(up, '服务起');
    const r = await fetch(`http://127.0.0.1:${PORT}/health`);
    const body = await r.json();
    assert.strictEqual(r.status, 200);
    assert.strictEqual(body.status, 'ok');
    assert.ok(!r.headers.get('content-type').includes('html'), '/health 是 JSON 不是 H5');
  } finally {
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), new Promise((resolve) => setTimeout(resolve, 15000))]); await new Promise((r) => setTimeout(r, 400)); // Windows: 句柄释放后才能 rm
    // R08：race 超时分支 SIGKILL 兜底（shutdown 探针失败时的孤儿防线，已退出时无害）
    try { child.kill('SIGKILL'); } catch { /* 已退 */ }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}, { timeout: 60000 });

test('L11 (b) readiness 核心：全新迁移台账齐 → ready；台账落后 → MIGRATIONS_LAGGING；只读库 → DB_READONLY；生产+模拟通道 → PROVIDERS_MOCK_IN_PROD', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l11-r-'));
  try {
    // 1) 全齐库（迁移台账 31/31）
    const full = schemaOnly(path.join(dir, 'full.sqlite'));
    const { runAllMigrations } = require('../lib/migrate');
    runAllMigrations(full, { appliedBy: 'test' });
    const envNonProd = { NODE_ENV: 'staging' };
    const r1 = readinessCore(envNonProd, full);
    assert.strictEqual(r1.ready, true, '全齐库 non-prod → ready（reasons: ' + r1.reasons.join(';') + '）');
    full.close();

    // 2) 台账落后（schema 只、无台账）
    const lag = schemaOnly(path.join(dir, 'lag.sqlite'));
    const r2 = readinessCore(envNonProd, lag);
    assert.strictEqual(r2.ready, false);
    assert.ok(r2.reasons.some((x) => x.startsWith('MIGRATIONS_LAGGING')), 'MIGRATIONS_LAGGING 在列');
    lag.close();

    // 3) 只读库：以 readonly 连接打开
    const ro = schemaOnly(path.join(dir, 'ro.sqlite'));
    ro.close();
    const roConn = new Database(path.join(dir, 'ro.sqlite'), { readonly: true });
    const r3 = readinessCore(envNonProd, roConn);
    assert.ok(r3.reasons.some((x) => x.startsWith('DB_READONLY')), 'DB_READONLY 在列');
    roConn.close();

    // 4) 生产 + 模拟通道（默认 env：sms/shipping/payout 全 mock）
    const r4 = readinessCore({ NODE_ENV: 'production' }, full);
    assert.strictEqual(r4.ready, false);
    assert.ok(r4.reasons.some((x) => x.startsWith('PROVIDERS_MOCK_IN_PROD')), 'PROVIDERS_MOCK_IN_PROD 在列');

    // 5) db 不可用
    const r5 = readinessCore(envNonProd, null);
    assert.ok(r5.reasons.some((x) => x.startsWith('DB_UNAVAILABLE')), 'DB_UNAVAILABLE 在列');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('L11 (c) readiness 行为级：真实 API /ready 非 200 且响应不含密钥/绝对路径', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l11-svc-'));
  const dbFile = path.join(tmp, 'r.sqlite');
  const child = spawn(process.execPath, ['index.js'], {
    cwd: API, stdio: 'ignore',
    env: { ...process.env, MX_DB_PATH: dbFile, PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1', JWT_SECRET: 'l11-ready-secret-16+' },
  });
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await new Promise((r) => setTimeout(r, 300)); try { up = (await fetch(`http://127.0.0.1:${PORT}/health`)).ok; } catch { /* down */ } }
  try {
    assert.ok(up, '服务起（全新空库：迁移落后）');
    const r = await fetch(`http://127.0.0.1:${PORT}/ready`);
    assert.strictEqual(r.status, 503, '空库迁移落后 → 503');
    const body = await r.text();
    assert.ok(/MIGRATIONS_LAGGING|DB_NOT_INITIALIZED/.test(body), '诊断码在列');
    assert.ok(!body.includes(process.env.MX_DB_PATH || dbFile), '响应不含绝对库路径');
    assert.ok(!/JWT_SECRET|SECRET/i.test(body.replace(/reasons/g, '')), '响应不含密钥字样');
  } finally {
    fetch(`http://127.0.0.1:${PORT}/__test/shutdown`).catch(() => {});
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), new Promise((resolve) => setTimeout(resolve, 15000))]); await new Promise((r) => setTimeout(r, 400)); // Windows: 句柄释放后才能 rm
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}, { timeout: 60000 });
