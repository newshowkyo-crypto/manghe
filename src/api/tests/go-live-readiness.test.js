// N57：GO-LIVE 就绪测试——commercial-readiness 逐项坏样例 + preflight-check 子进程三态。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');
const { spawnSync } = require('child_process');

const API = path.resolve(__dirname, '..');
// R03（G-90 加载期陷阱，LOOP-L 同族）：本文件第 11 行 require commercial-readiness → lib/db
// 模块加载即解析 MX_DB_PATH——宿主进程无哑路径时 exit(90) 整文件红（单跑裸 node --test 无 runner
// 哑路径即复现）。加载前设哑路径兜底（os.tmpdir 假文件，不打开任何真实库）。
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'golive-dummy.db');
const { buildItems, subtotals } = require('../scripts/commercial-readiness');
const { fixtureDbPath } = require('./helpers/repo-paths'); // L04

const ENV_KEYS = ['NODE_ENV', 'JWT_SECRET', 'MX_PSP_SECRET', 'CORS_ORIGIN', 'PUBLIC_BASE_URL',
  'SMS_PROVIDER', 'SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM',
  'PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE', 'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET',
  'DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'DLOCAL_MOCK',
  'PAYOUT_MODE', 'PAYOUT_PROVIDER', 'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET',
  'TPL_MODE', 'TPL_CARRIER', 'SKYDROPX_API_KEY', 'ESTAFETA_KEY', 'SHIP_FROM_PHONE', 'SHIP_FROM_STREET',
  'FX_URL', 'ALLOW_MOCK_IN_PROD', 'PREFLIGHT_PORT'];
let saved = {};
try {
  // node:test 环境可能没有 beforeEach（此处用普通 test）——手动保存/恢复
} catch { /* */ }

function withEnv(fn) {
  const saved = {};
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  try { fn(); } finally {
    for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
}

function memDb() {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE admin (id INTEGER PRIMARY KEY, username TEXT, password TEXT)');
  db.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)');
  db.exec('CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT)');
  db.exec('CREATE TABLE goods (id INTEGER PRIMARY KEY, msrp_source TEXT)');
  db.exec('CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, status INTEGER, mx_meta TEXT)');
  db.exec('CREATE TABLE legal_doc (type TEXT)');
  return db;
}

function applyGood(db) {
  Object.assign(process.env, {
    NODE_ENV: 'production',
    JWT_SECRET: 'go-live-jwt-secret-0123456789abcdef',
    MX_PSP_SECRET: 'go-live-psp-secret-0123456789abcdef0123456789abcdef',
    CORS_ORIGIN: 'https://example.test',
    PUBLIC_BASE_URL: 'https://example.test',
    SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxx', SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+5215512345678',
    PSP_MX: 'generic', GENERIC_PSP_BASE_URL: 'https://api.example', GENERIC_PSP_API_KEY: 'k'.repeat(24), GENERIC_PSP_SECRET: 's'.repeat(32),
    PSP_CO: 'dlocal', PSP_CL: 'dlocal', PSP_PE: 'dlocal',
    DLOCAL_LOGIN: 'lg', DLOCAL_TRANS_KEY: 'tk', DLOCAL_SECRET: 'd'.repeat(32), DLOCAL_MOCK: 'off',
    PAYOUT_MODE: 'real', PAYOUT_PROVIDER: 'generic', GENERIC_PAYOUT_BASE_URL: 'https://api.example', GENERIC_PAYOUT_API_KEY: 'p'.repeat(24), GENERIC_PAYOUT_SECRET: 'q'.repeat(32),
    TPL_MODE: 'skydropx', SKYDROPX_API_KEY: 'sk'.repeat(20), TPL_CARRIER: 'estafeta',
    SHIP_FROM_PHONE: '5215512345', SHIP_FROM_STREET: 'Av. Reforma 1',
    FX_URL: 'https://open.er-api.com/v6/latest/USD',
  });
  db.prepare('INSERT INTO admin (username, password) VALUES (?, ?)').run('admin', require('bcryptjs').hashSync('StrongPass-2026!', 10));
  db.prepare("INSERT INTO track_settings (key, value) VALUES ('capi', ?)").run(JSON.stringify({ track_mock: false, meta: { access_token: 'tok' } }));
  db.prepare("INSERT INTO track_settings (key, value) VALUES ('lfpiorpi', ?)").run(JSON.stringify({ uma_mxn: 113.5 }));
  db.prepare("INSERT INTO track_settings (key, value) VALUES ('service_config', ?)").run(JSON.stringify({ whatsapp: '+52 55 1234 5678' }));
  for (const t of ['terms', 'privacy', 'faq', 'campaign_rule', 'age_policy', 'lfpiorpi', 'self_exclusion']) db.prepare('INSERT INTO legal_doc (type) VALUES (?)').run(t);
  // banner 素材项读不到 track_settings.banner_config → 该项 ✘（素材运营 credential，如实）
}

const find = (items, kw) => items.find((i) => i.name.includes(kw));

test('N57 (a) 只坏一条时只有对应项 ✘——逐项覆盖新增必填与更正项', () => {
  withEnv(() => {
    const cases = [
      { bad: () => { process.env.PSP_MX = 'mock'; }, kw: 'MX 真实收款' },
      { bad: () => { process.env.DLOCAL_MOCK = 'on'; }, kw: '支付通道' },
      { bad: () => { delete process.env.SKYDROPX_API_KEY; }, kw: '3PL 真实通道' },
      { bad: () => { process.env.TPL_CARRIER = 'torrent'; }, kw: '3PL 真实通道' },
      { bad: () => { delete process.env.PUBLIC_BASE_URL; }, kw: 'PUBLIC_BASE_URL' },
      { bad: () => { delete process.env.SHIP_FROM_PHONE; }, kw: '寄件人信息' },
      { bad: () => { process.env.JWT_SECRET = 'your-jwt-secret-here'; }, kw: 'JWT_SECRET' },
      { bad: () => { process.env.CORS_ORIGIN = ''; }, kw: 'CORS_ORIGIN' },
    ];
    for (const c of cases) {
      const db = memDb();
      applyGood(db);
      c.bad();
      const items = buildItems(db);
      const it = find(items, c.kw);
      assert.ok(it, '存在项: ' + c.kw);
      assert.strictEqual(it.ok, false, `坏 ${c.kw} 时该项 ✘（bad case: ${c.kw}）`);
    }
    console.log('  (a) 8 个坏样例各自命中对应项');
  });
});

test('N57 (a2) 默认口令/客服/合规文档/估值来源 各坏一条', () => {
  withEnv(() => {
    // 默认口令
    {
      const db = memDb(); applyGood(db);
      db.prepare("UPDATE admin SET password = ? WHERE username = 'admin'").run(require('bcryptjs').hashSync('admin123456', 10));
      assert.strictEqual(find(buildItems(db), '默认管理员口令').ok, false);
    }
    // 缺客服
    {
      const db = memDb(); applyGood(db);
      db.prepare("DELETE FROM track_settings WHERE key = 'service_config'").run();
      assert.strictEqual(find(buildItems(db), '客服 WhatsApp').ok, false);
    }
    // 缺一类合规文档
    {
      const db = memDb(); applyGood(db);
      db.prepare("DELETE FROM legal_doc WHERE type = 'lfpiorpi'").run();
      assert.strictEqual(find(buildItems(db), '合规文档').ok, false);
    }
    // 在售奖品缺来源
    {
      const db = memDb(); applyGood(db);
      db.prepare("INSERT INTO blind_box_goods (id, status, mx_meta) VALUES (9, 1, '{\"goods_id\":1001}')").run();
      db.prepare('INSERT INTO goods (id, msrp_source) VALUES (1001, NULL)').run();
      const it = find(buildItems(db), '估值来源');
      assert.strictEqual(it.ok, false, '在售奖品缺来源 → ✘');
      assert.ok(it.hint.includes('import-msrp-sources'), '提示含导入工具');
    }
    console.log('  (a2) 口令/客服/文档/来源 坏样例命中');
  });
});

test('N57 (b) 全部配齐（占位值）时 local 全 ✔、credential 按是否给了凭证如实显示', () => {
  withEnv(() => {
    const db = memDb();
    applyGood(db);
    const items = buildItems(db);
    const local = items.filter((i) => i.kind === 'local');
    assert.ok(local.every((i) => i.ok), 'local 类全 ✔: ' + local.filter((i) => !i.ok).map((i) => i.name).join(';'));
    // credential 类：短信/收款/出金/物流在 GOOD 下 ✔；数字码（无 SKU 或覆盖）与素材如实
    assert.strictEqual(find(items, '短信通道').ok, true);
    assert.strictEqual(find(items, 'MX 真实收款').ok, true);
    assert.strictEqual(find(items, '出金真实通道').ok, true);
    assert.strictEqual(find(items, '3PL 真实通道').ok, true);
    console.log('  (b) local 全 ✔；四通道 credential ✔');
  });
});

test('N57 (c)(d) 每项都带类别取值合法；两行小计与各项一致', () => {
  withEnv(() => {
    const db = memDb();
    applyGood(db);
    const items = buildItems(db);
    assert.ok(items.every((i) => i.kind === 'credential' || i.kind === 'local'), 'kind 取值只有 credential|local');
    const st = subtotals(items);
    assert.strictEqual(st.localPass + (st.credPass), items.filter((i) => i.ok).length, '小计 ✔ 数与各项一致');
    assert.strictEqual(st.lines.length, 2);
    console.log('  (d) ' + st.lines.join(' | '));
  });
});

test('N57 (e) 逃生门 ALLOW_MOCK_IN_PROD=1 开着时仍附加一条 ✘（既有行为不变）', () => {
  withEnv(() => {
    const db = memDb();
    applyGood(db);
    const base = buildItems(db);
    assert.ok(!base.some((i) => i.name.includes('逃生门')));
    process.env.ALLOW_MOCK_IN_PROD = '1';
    const items = buildItems(db);
    const hatch = items.find((i) => i.name.includes('逃生门'));
    assert.ok(hatch, '附加逃生门项');
    assert.strictEqual(hatch.ok, false);
    assert.strictEqual(hatch.name, items[items.length - 1].name, '保持最后一项');
  });
});

test('N57 (f) preflight-check 子进程三态 + 无 Origin 请求可达三项', () => {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'n57-pf-'));
  // 用一个预建的小库（dev-fixture 库的副本——有 12 盒在售与测试账号）
  const dbFile = path.join(T, 'pf.db');
  fs.copyFileSync(fixtureDbPath(), dbFile); // L04：夹具库路径从检出位置推导（可经 LOOP_L_FIXTURE_DB 覆盖）
  const run = (env) => spawnSync(process.execPath, ['scripts/preflight-check.js'], {
    cwd: API, encoding: 'utf8', timeout: 120000,
    env: { ...process.env, MX_DB_PATH: dbFile, PREFLIGHT_PORT: '3811', JWT_SECRET: 'preflight-test-secret-16+', ...env },
  });
  // 全不满足：清 env（sms 默认 mock 等）→ 退出码 1
  {
    const r = run({ TPL_MODE: 'mock', PSP_CO: 'mock', PSP_CL: 'mock', PSP_PE: 'mock', DLOCAL_MOCK: 'on' });
    assert.strictEqual(r.status, 1, '全不满足 → 1');
    assert.ok(/\[preflight\] \d+\/\d+/.test(String(r.stdout)), '末尾 N/M');
    assert.ok(/无 Origin 请求可达/.test(String(r.stdout)), '新项在列');
    void r;
  }
  // 只差一项：给 FX_URL 外全配 → 除「汇率源」全过 → 仍 1（但无 Origin 项 ✔）
  {
    const r = run({
      MX_PSP_SECRET: 'p'.repeat(40),
      TPL_MODE: 'skydropx', SKYDROPX_API_KEY: 'sk', TPL_CARRIER: 'estafeta',
      PSP_CO: 'mock', PSP_CL: 'mock', PSP_PE: 'mock', PSP_MX: 'mock',
      SMS_PROVIDER: 'twilio', SMS_TWILIO_ACCOUNT_SID: 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxx', SMS_TWILIO_AUTH_TOKEN: 't'.repeat(32), SMS_TWILIO_FROM: '+52155',
    });
    assert.strictEqual(r.status, 1, '只差一项 → 1');
    assert.ok(/✔ 无 Origin 请求可达/.test(String(r.stdout)), '无 Origin 项 ✔（服务起、fair/list 200）');
  }
  // 端口不可用 → 无 Origin 项 ✘
  {
    // 占住 3812 端口且无响应
    const net = require('net');
    const blocker = net.createServer(() => {});
    blocker.listen(3812, '127.0.0.1');
    const r = run({ PREFLIGHT_PORT: '3812' });
    blocker.close();
    assert.strictEqual(r.status, 1);
    // 子进程 stdout 在 Windows 下可能以 GBK 输出中文（乱码）——用 ASCII 稳定片段断言 ✘
    // （✘ 行含 fair/list 路径与「boxes」字样；✔ 行也含同路径——用「not ready/fail」不可靠，
    //   改为验证：✔ 行才带 boxes=N，✘ 行不带）
    const out3 = String(r.stdout);
    const noOriginLine = out3.split('\n').find((l) => l.includes('fair/list'));
    assert.ok(noOriginLine, '无 Origin 行存在');
    assert.ok(!/✔/.test(noOriginLine) || !/boxes=\d+/.test(noOriginLine), '端口不可用 → 无 Origin 项不得为 ✔（行: ' + noOriginLine.slice(0, 60) + '）');
  }
  console.log('  (f) 三态 + 无 Origin 三项（起服务 200 / 无在售或端口不可用 ✘）');
}, { timeout: 180000 });
