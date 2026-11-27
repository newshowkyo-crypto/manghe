// N55（G-93/G-78）：生产启动自检 + 跨域判定测试。
// 直接调用自检函数与 corsDecision；库用内存库（admin/member 最小表）。
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const check = require('../lib/prod-startup-check');
const { corsDecision, runStartupCheck, nonProdNoticeLine, checkSecrets, checkMockChannels, checkAdminPassword, checkNotDevDb } = check;
const { fixtureDbPath } = require('./helpers/repo-paths'); // L04

const ENV_KEYS = ['NODE_ENV', 'JWT_SECRET', 'MX_PSP_SECRET', 'CORS_ORIGIN', 'PUBLIC_BASE_URL', 'MX_DB_PATH',
  'SMS_PROVIDER', 'SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE',
  'SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM',
  'PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE',
  'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET',
  'DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'DLOCAL_MOCK',
  'PAYOUT_MODE', 'PAYOUT_PROVIDER', 'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET',
  'TPL_MODE', 'TPL_CARRIER', 'SKYDROPX_API_KEY', 'ESTAFETA_KEY', 'ALLOW_MOCK_IN_PROD'];
let saved = {};
beforeEach(() => { saved = {}; for (const k of ENV_KEYS) saved[k] = process.env[k]; });
afterEach(() => { for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

function memDb() {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE admin (id INTEGER PRIMARY KEY, username TEXT, password TEXT)');
  db.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  return db;
}

/** GOOD：全部满足的生产环境变量（形态正确、库指向真实临时文件） */
function applyGood(env, dbFile) {
  Object.assign(process.env, {
    NODE_ENV: 'production',
    JWT_SECRET: 'prod-jwt-secret-0123456789abcdef0123456789abcdef',
    MX_PSP_SECRET: 'prod-psp-secret-0123456789abcdef0123456789abcdef',
    CORS_ORIGIN: 'https://example.test',
    PUBLIC_BASE_URL: 'https://example.test',
    MX_DB_PATH: dbFile,
    SMS_PROVIDER: 'twilio',
    SMS_TWILIO_ACCOUNT_SID: 'AC' + 'x'.repeat(32), // L18：真实 Twilio SID 形状 AC+32
    SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32),
    SMS_TWILIO_FROM: '+5215512345678',
    PSP_MX: 'generic',
    GENERIC_PSP_BASE_URL: 'https://api.tu-canal.example',
    GENERIC_PSP_API_KEY: 'k'.repeat(24),
    GENERIC_PSP_SECRET: 's'.repeat(32),
    PSP_CO: 'dlocal', PSP_CL: 'dlocal', PSP_PE: 'dlocal',
    DLOCAL_LOGIN: 'lg', DLOCAL_TRANS_KEY: 'tk', DLOCAL_SECRET: 'd'.repeat(32), DLOCAL_MOCK: 'off',
    PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic',
    GENERIC_PAYOUT_BASE_URL: 'https://api.tu-canal.example',
    GENERIC_PAYOUT_API_KEY: 'pk'.repeat(12),
    GENERIC_PAYOUT_SECRET: 'ps'.repeat(16),
    TPL_MODE: 'skydropx', SKYDROPX_API_KEY: 'sk'.repeat(20),
  });
  void env;
}

test('(a) 缺密钥：逐个去掉第 1 项的键 → 各返回带该键名的原因；MX_DB_PATH 不存在 → 未通过且不创建文件', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n55-'));
  const dbFile = path.join(dir, 'good.db');
  fs.writeFileSync(dbFile, '');
  // good.db 建一个带 admin/member 表的最小库
  const d = new Database(dbFile);
  d.exec('CREATE TABLE admin (id INTEGER PRIMARY KEY, username TEXT, password TEXT)');
  d.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  d.close();
  applyGood(null, dbFile);
  assert.deepStrictEqual(checkSecrets(process.env, null), [], 'GOOD 下第 1 项通过');
  for (const key of ['JWT_SECRET', 'CORS_ORIGIN', 'MX_PSP_SECRET', 'PUBLIC_BASE_URL']) {
    const savedVal = process.env[key];
    delete process.env[key];
    const reasons = checkSecrets(process.env, null);
    assert.ok(reasons.length >= 1 && reasons.join(' ').includes(key), `缺 ${key} → 原因含键名: ${reasons.join('; ')}`);
    process.env[key] = savedVal;
  }
  // JWT 占位符 / 不足 16 位
  process.env.JWT_SECRET = 'your-jwt-secret-here';
  assert.ok(checkSecrets(process.env, null).join(' ').includes('JWT_SECRET'));
  process.env.JWT_SECRET = 'short';
  assert.ok(checkSecrets(process.env, null).join(' ').includes('JWT_SECRET'));
  process.env.JWT_SECRET = 'prod-jwt-secret-0123456789abcdef0123456789abcdef';
  // MX_DB_PATH 指向不存在的文件
  const missing = path.join(dir, 'not-created.db');
  process.env.MX_DB_PATH = missing;
  const r = checkSecrets(process.env, null);
  assert.ok(r.join(' ').includes('MX_DB_PATH'), '不存在的库路径被报');
  assert.ok(!fs.existsSync(missing), '不创建文件');
  console.log('  (a) 逐键删除/占位/短密钥/库不存在 全部报出且不建文件');
});

test('(b) 模拟通道：短信/收款/出金/物流各坏一条 → 各有原因；凭证不齐静默降级也被拦；ALLOW_MOCK_IN_PROD 不放行', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n55-'));
  const dbFile = path.join(dir, 'good.db');
  const d = new Database(dbFile);
  d.exec('CREATE TABLE admin (id INTEGER PRIMARY KEY, username TEXT, password TEXT)');
  d.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  d.close();
  const good = () => { applyGood(null, dbFile); };
  // 短信 mock
  good(); process.env.SMS_PROVIDER = 'mock';
  let reasons = checkMockChannels();
  assert.ok(reasons.some((r) => r.startsWith('2.1')), '短信 mock 被报');
  // 短信凭证不齐（静默降级）
  good(); process.env.SMS_TWILIO_AUTH_TOKEN = '';
  reasons = checkMockChannels();
  assert.ok(reasons.some((r) => r.startsWith('2.1') && r.includes('降级')), '短信静默降级被报: ' + reasons[0]);
  // 收款 mock
  good(); process.env.PSP_MX = 'mock';
  assert.ok(checkMockChannels().some((r) => r.startsWith('2.2') && r.includes('MX')), '收款 MX mock 被报');
  // 收款凭证不齐
  good(); delete process.env.GENERIC_PSP_SECRET;
  assert.ok(checkMockChannels().some((r) => r.startsWith('2.2') && r.includes('MX')), 'generic 缺凭证被报');
  // dLocal MOCK 态
  good(); process.env.DLOCAL_MOCK = 'on';
  assert.ok(checkMockChannels().some((r) => r.startsWith('2.2') && r.includes('dLocal')), 'dLocal MOCK 态被报');
  // 出金 mock
  good(); process.env.PAYOUT_MODE = 'mock';
  assert.ok(checkMockChannels().some((r) => r.startsWith('2.3')), '出金 mock 被报');
  // 物流 mock
  good(); process.env.TPL_MODE = 'mock';
  assert.ok(checkMockChannels().some((r) => r.startsWith('2.4')), '物流 mock 被报');
  // 不设逃生门：mock 态 + ALLOW_MOCK_IN_PROD=1 仍被报
  good(); process.env.TPL_MODE = 'mock'; process.env.ALLOW_MOCK_IN_PROD = '1';
  assert.ok(checkMockChannels().some((r) => r.startsWith('2.4')), 'ALLOW_MOCK_IN_PROD=1 不放行');
  console.log('  (b) 四通道逐条坏样例全报；静默降级报；逃生门无效');
});

test('(c) 默认口令：一个默认一个已改 → 未通过；全部已改 → 通过', () => {
  const db = memDb();
  db.prepare('INSERT INTO admin (id, username, password) VALUES (1, ?, ?)').run('admin', bcrypt.hashSync('admin123456', 10));
  db.prepare('INSERT INTO admin (id, username, password) VALUES (2, ?, ?)').run('ops', bcrypt.hashSync('StrongPass-2026!', 10));
  const reasons = checkAdminPassword(db);
  assert.strictEqual(reasons.length, 1, '恰一条');
  assert.ok(reasons[0].includes('admin'), '指明是哪个账号: ' + reasons[0]);
  db.prepare("UPDATE admin SET password = ? WHERE id = 1").run(bcrypt.hashSync('NewStrong-2026!', 10));
  assert.deepStrictEqual(checkAdminPassword(db), [], '全部已改 → 空');
  console.log('  (c) 一个默认一个已改 → 拒；全改 → 过');
});

test('(d) 开发期库：1 个与 500 个测试号 → 拒；0 个 → 过；501 个测试号与含 1 个非测试前缀 → 不拦；文件名叫 blindbox-mx.db 的空库 → 过', () => {
  const mk = (n, foreign = 0) => {
    const db = memDb();
    const ins = db.prepare('INSERT INTO member (mobile) VALUES (?)');
    for (let i = 0; i < n; i++) ins.run('1880000' + String(10000 + i));
    for (let i = 0; i < foreign; i++) ins.run('52' + String(3000000000 + i));
    return db;
  };
  assert.ok(checkNotDevDb(mk(1)).length === 1, '1 个测试号 → 拒');
  assert.ok(checkNotDevDb(mk(500)).length === 1, '500 个测试号 → 拒');
  assert.deepStrictEqual(checkNotDevDb(mk(0)), [], '0 个 → 过（空库不算）');
  assert.deepStrictEqual(checkNotDevDb(mk(501)), [], '501 个测试号 → 不拦');
  assert.deepStrictEqual(checkNotDevDb(mk(499, 1)), [], '含 1 个非测试前缀 → 不拦');
  // 文件名叫 blindbox-mx.db 但内容是空库 → 通过（不看文件名）
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n55-'));
  const p = path.join(dir, 'blindbox-mx.db');
  const d = new Database(p);
  d.exec('CREATE TABLE admin (id INTEGER PRIMARY KEY)'); d.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  d.close();
  const rd = new Database(p, { readonly: true });
  assert.deepStrictEqual(checkNotDevDb(rd), [], '空库（文件名叫 blindbox-mx.db）→ 过');
  rd.close();
  console.log('  (d) 1/500 拒，0/501/含真号/空库不拒，不看文件名');
});

test('(e) 全部满足 → 空数组；ALLOW_MOCK_IN_PROD=1 不改变任何判定', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n55-'));
  const dbFile = path.join(dir, 'good.db');
  const d = new Database(dbFile);
  d.exec('CREATE TABLE admin (id INTEGER PRIMARY KEY, username TEXT, password TEXT)');
  d.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  d.close();
  applyGood(null, dbFile);
  const mem = memDb();
  assert.deepStrictEqual(runStartupCheck(process.env, mem), [], 'GOOD 全过');
  process.env.ALLOW_MOCK_IN_PROD = '1';
  assert.deepStrictEqual(runStartupCheck(process.env, mem), [], '逃生门变量不改变判定');
  console.log('  (e) GOOD → []；ALLOW_MOCK_IN_PROD 不影响');
});

test('(f) 非生产提示：production → null；其它值/未设置 → 含「非生产模式」的一行', () => {
  assert.strictEqual(nonProdNoticeLine({ NODE_ENV: 'production' }), null);
  assert.ok(/非生产模式/.test(nonProdNoticeLine({ NODE_ENV: 'staging' })));
  assert.ok(/非生产模式/.test(nonProdNoticeLine({})));
  console.log('  (f) 提示行判定正确');
});

test('(g) 跨域判定（corsDecision 纯函数 + 行为级真实请求）', async () => {
  const opts = { allowedOrigins: ['https://example.test'], serverToServerPrefixes: ['/api/callback/', '/s2s/'] };
  // 无 Origin → 放行且无头
  let d = corsDecision(undefined, '/api/fair/list', opts);
  assert.strictEqual(d.allow, true); assert.strictEqual(d.headers, null);
  d = corsDecision(undefined, '/api/callback/psp', opts);
  assert.strictEqual(d.allow, true); assert.strictEqual(d.headers, null);
  // 白名单内
  d = corsDecision('https://example.test', '/api/fair/list', opts);
  assert.strictEqual(d.allow, true);
  assert.strictEqual(d.headers['access-control-allow-origin'], 'https://example.test');
  // 白名单外
  d = corsDecision('https://evil.example', '/api/fair/list', opts);
  assert.strictEqual(d.allow, false);
  // CORS_ALLOW_NO_ORIGIN 任意取值都不改变判定
  process.env.CORS_ALLOW_NO_ORIGIN = 'false';
  d = corsDecision(undefined, '/api/fair/list', opts);
  assert.strictEqual(d.allow, true); assert.strictEqual(d.headers, null);
  process.env.CORS_ALLOW_NO_ORIGIN = 'true';
  d = corsDecision('https://evil.example', '/api/fair/list', opts);
  assert.strictEqual(d.allow, false);
  delete process.env.CORS_ALLOW_NO_ORIGIN;
  console.log('  (g) 纯函数判定正确、旧变量无效果');

  // 行为级：起真实服务发请求（临时端口、一次性副本库、NODE_ENV=staging 不触发生产自检）
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'n55-svc-'));
  const dbFile = path.join(T, 'svc.db');
  fs.copyFileSync(fixtureDbPath(), dbFile); // L04：夹具库路径从检出位置推导（可经 LOOP_L_FIXTURE_DB 覆盖）
  const port = 3777;
  const child = require('child_process').spawn(process.execPath, ['index.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'staging', PORT: String(port), HOST: '127.0.0.1', MX_DB_PATH: dbFile, V6_ISOLATED_TEST: '1', JWT_SECRET: process.env.JWT_SECRET || 'prod-startup-check-test-secret-16+' },
    stdio: 'ignore',
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    let up = false;
    for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/health')).ok) { up = true; break; } } catch { /* down */ } await new Promise((r) => setTimeout(r, 300)); }
    assert.ok(up, '服务起来');
    // 无 Origin GET → 200 且无 ACAO
    let r = await fetch(base + '/api/fair/list');
    assert.strictEqual(r.status, 200);
    assert.ok(!r.headers.get('access-control-allow-origin'), '无 Origin 响应无 ACAO 头');
    const body = await r.json();
    assert.ok(body.data && body.data.boxes && body.data.boxes.length === 12, '12 盒');
    // 白名单内
    r = await fetch(base + '/api/fair/list', { headers: { Origin: 'http://localhost:5173' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers.get('access-control-allow-origin'), 'http://localhost:5173', '白名单内回显 Origin');
    // 白名单外
    r = await fetch(base + '/api/fair/list', { headers: { Origin: 'https://evil.example' } });
    assert.ok(r.status >= 400, '白名单外被拒: ' + r.status);
    // OPTIONS 预检三种
    r = await fetch(base + '/api/fair/list', { method: 'OPTIONS', headers: { 'Access-Control-Request-Method': 'GET' } });
    // 无 Origin 的预检=非跨域请求（G-78）→ 2xx（cors 库 preflight 204）且无 ACAO 头
    assert.ok(r.status >= 200 && r.status < 300, '无 Origin 预检 2xx: ' + r.status);
    assert.ok(!r.headers.get('access-control-allow-origin'));
    r = await fetch(base + '/api/fair/list', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'GET' } });
    assert.ok(r.status >= 200 && r.status < 300, '白名单内预检 2xx: ' + r.status);
    assert.strictEqual(r.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    r = await fetch(base + '/api/fair/list', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' } });
    assert.ok(r.status >= 400, '预检白名单外被拒: ' + r.status);
    console.log('  (g) 行为级：无 Origin 200 无头 / 白名单内回显 / 白名单外拒 / 预检同三种');
  } finally {
    try { child.kill(); } catch { /* */ }
  }
}, { timeout: 120000 });

// ───────── 静态断言 ─────────
test('静态：index.js 调用自检在 db.init 之前且非空即 exit(1)；不再出现 v6max 与旧无来源开关', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '..', 'index.js'), 'utf8');
  // 第一段自检（checkSecrets+checkMockChannels，不需要库连接）必须先于 db.init()；第 3/4 项在 db.init 后补跑（注释已注明）
  const startupIdx = src.indexOf('post.checkSecrets(process.env, null)');
  const initIdx = src.indexOf('db.init();');
  assert.ok(startupIdx > -1 && initIdx > -1 && startupIdx < initIdx, '第一段自检（checkSecrets）先于 db.init()');
  assert.ok(/process\.exit\(1\)/.test(src.slice(startupIdx, startupIdx + 700)), '非空即 exit(1)');
  assert.ok(/db\.init 之后补跑/.test(src.slice(initIdx, initIdx + 200)), '第 3/4 项在 db.init 后补跑有注释依据');
  assert.ok(!/v6max/.test(src), 'index.js 不再出现 v6max');
  assert.ok(!/CORS_ALLOW_NO_ORIGIN/.test(src), 'index.js 不再出现旧无来源开关变量');
  console.log('  静态断言 3 条全过');
});
