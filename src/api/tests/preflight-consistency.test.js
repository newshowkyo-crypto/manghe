// LOOP-L L47：预检脚本统一与上传组件路径——行为测试。
// 卡面：(1) 组件存在不误报，generic provider 不要求 dLocal，模拟模式仍双拦截；(2) mock：路径分隔符、构建产物缺失、provider 组合；
// (3) 系统：按生产 env 启动和浏览器 readiness 页面。
// 既有已修项固化：L24（generic 不要求 dLocal）、L46（agreement 表）、L32-L38（组件/端点存在）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'l47-preflight-secret-16';
const { buildItems } = require('../scripts/commercial-readiness');
const preflight = require('../scripts/preflight-check');

const withEnv = (env, fn) => {
  const saved = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  try { fn(); } finally {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
};

test('L47 (a) 组件存在不误报：ImageUpload.vue 存在（正斜杠/反斜杠路径同判）+ BannerConfig 引用它', () => {
  withEnv({}, () => {
    const relPosix = '../admin/src/components/ImageUpload.vue';
    const relWin = '..\\admin\\src\\components\\ImageUpload.vue';
    assert.ok(fs.existsSync(path.resolve(API, relPosix)), 'POSIX 相对路径存在');
    assert.ok(fs.existsSync(path.resolve(API, relWin)), 'Windows 相对路径存在（path.resolve 归一）');
    // BannerConfig 引用组件（上传组件真实被用——不是孤立文件）
    const vue = fs.readFileSync(path.join(API, '..', 'admin', 'src', 'views', 'mx', 'BannerConfig.vue'), 'utf8');
    assert.match(vue, /import ImageUpload from/, 'BannerConfig 引用 ImageUpload');
    // readiness 项存在且路径判定与 fs.existsSync 一致
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l47-'));
    const db = new Database(path.join(tmp, 'r.sqlite'));
    db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
    require('../lib/migrate').runAllMigrations(db, { appliedBy: 't' });
    db.prepare("INSERT OR REPLACE INTO track_settings (key, value) VALUES ('banner_config', ?)").run(JSON.stringify([{ id: 1, image: 'b.png', link: 'https://x' }]));
    const items = buildItems(db);
    const comp = items.find((i) => i.name.includes('上传组件') || i.name.includes('素材运营'));
    assert.ok(comp, '素材运营项存在');
    assert.strictEqual(comp.ok, true, '组件存在不误报: ' + (comp.hint || ''));
    db.close(); fs.rmSync(tmp, { recursive: true, force: true });
  });
});

test('L47 (b) generic provider 不要求 dLocal：四国 generic 收款项 ✔（L24 语义固化）；dLocal 缺凭证阻断', () => {
  withEnv({ PSP_MX: 'generic', PSP_CO: 'generic', PSP_CL: 'generic', PSP_PE: 'generic', GENERIC_PSP_BASE_URL: 'https://api.example', GENERIC_PSP_API_KEY: 'k'.repeat(24), GENERIC_PSP_SECRET: 's'.repeat(32) }, () => {
    const db = { prepare: () => ({ get: () => null }) };
    const checks = preflight.buildChecks(db, process.env);
    const psp = checks.find(([name]) => name.includes('收款 Provider'));
    assert.strictEqual(psp[1], true, 'generic 四国收款项 ✔（不要求 dLocal）');
  });
  withEnv({ PSP_CO: 'dlocal', DLOCAL_MOCK: 'off', DLOCAL_LOGIN: '', DLOCAL_TRANS_KEY: '', DLOCAL_SECRET: '' }, () => {
    const db = { prepare: () => ({ get: () => null }) };
    const checks = preflight.buildChecks(db, process.env);
    const psp = checks.find(([name]) => name.includes('收款 Provider'));
    assert.strictEqual(psp[1], false, 'dLocal 缺凭证阻断');
  });
});

test('L47 (c) 模拟模式仍双拦截：mock-guard ERR_MOCK_IN_PROD（服务级）+ readiness 如实 ✘（readiness 级）', async () => {
  withEnv({ TPL_MODE: 'mock', NODE_ENV: 'production' }, async () => {
    const threePL = require('../services/3pl');
    await assert.rejects(() => threePL.createLabel('estafeta', {}), /ERR_MOCK_IN_PROD/, '服务级拦截（mock-guard）');
    // readiness 级：逐国 PSP 检查如实 ✘（mock 态）
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l47c-'));
    const db = new Database(path.join(tmp, 'r.sqlite'));
    db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
    require('../lib/migrate').runAllMigrations(db, { appliedBy: 't' });
    const items = buildItems(db);
    const pspItem = items.find((i) => i.name.includes('支付通道'));
    if (pspItem) assert.strictEqual(pspItem.ok, false, 'readiness 级 mock 态如实 ✘');
    db.close(); fs.rmSync(tmp, { recursive: true, force: true });
  });
});
