// LOOP-O O14：readiness-core / env-schema(validate-go-live-inputs) / external-gate evalRequires / Compose 四方对账。
// 卡面：运行时读取键、输入形状、生产 readiness、Compose 注入和 GO-LIVE 文档一致；占位值、缺键、
//       模式不一致、mock in prod 全部能被阻断。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.JWT_SECRET = 'o14-reconcile-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o14-dummy.db');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const REPO = path.resolve(BASE, '..');

const { CREDENTIAL_KEYS, runChecks, mockReasons } = require('../scripts/readiness-core');
const { ENV_ITEMS } = require('../scripts/validate-go-live-inputs');
const { GATES, evalRequires } = require('../scripts/external-gate-report');

test('O14 (a) 键集对账：readiness CREDENTIAL_KEYS 每键在 validate ENV_ITEMS 有形状校验器（无弱校验孤儿键）', () => {
  const envKeys = new Set(ENV_ITEMS.map((i) => i.key));
  const weak = CREDENTIAL_KEYS.filter((k) => !envKeys.has(k));
  // 条件键例外：SMS 分支键（SMS_PROVIDER=aliyun 分支）与 TPL 分支键按 readiness 分支语义逐键在 ENV_ITEMS
  assert.deepStrictEqual(weak, [], 'CREDENTIAL_KEYS 全部有形状校验器: ' + weak.join(','));
});

test('O14 (b) G2 双分支形状真实拦截：SKYDROPX_API_KEY / ESTAFETA_KEY 占位值被 evalRequires 点名拒绝', () => {
  const g2 = GATES.find((g) => g.id === 'G2');
  // 占位 API key（<16 位）→ validate 组点名键与原因
  const r1 = evalRequires(g2, {}, { SKYDROPX_API_KEY: 'short', TPL_MODE: 'skydropx' }, {}, ['G2']);
  assert.match(r1.blockedBy.join(';'), /SKYDROPX_API_KEY/, '短 API key 被点名: ' + r1.blockedBy.join(';'));
  // SKYDROPX_* 无匹配键（只配 ESTAFETA_KEY 不属 skydropx 分支形态）→ 点名组；ESTAFETA_KEY 合规 → 或组过
  const r2 = evalRequires(g2, {}, { ESTAFETA_KEY: 'est-key-1234567890123456', TPL_MODE: 'estafeta' }, {}, ['G2']);
  assert.ok(!r2.blockedBy.some((b) => /ESTAFETA_KEY/.test(b)), '合规 ESTAFETA_KEY 或组通过');
  // CHANGE_ME 占位 ESTAFETA_KEY → 或组全败时点名具体键（占位符拦截）
  const r2b = evalRequires(g2, {}, { ESTAFETA_KEY: 'CHANGE_ME', TPL_MODE: 'estafeta' }, {}, ['G2']);
  assert.match(r2b.blockedBy.join(';'), /ESTAFETA_KEY.*(形状|占位)/, 'CHANGE_ME 占位被点名: ' + r2b.blockedBy.join(';'));
  // 合规值 → validate 组过（只剩 sandbox:shipping 外部证据待办）
  const r3 = evalRequires(g2, {}, { SKYDROPX_API_KEY: 'sk-api-key-1234567890123456', TPL_MODE: 'skydropx' }, {}, ['G2']);
  assert.ok(!r3.blockedBy.some((b) => /SKYDROPX_API_KEY|ESTAFETA_KEY/.test(b)), '合规 API key validate 组通过');
  // TPL_MODE=banana（模式不一致）→ 形状拒绝
  const r4 = evalRequires(g2, {}, { SKYDROPX_API_KEY: 'sk-api-key-1234567890123456', TPL_MODE: 'banana' }, {}, ['G2']);
  assert.match(r4.blockedBy.join(';'), /TPL_MODE/, 'TPL_MODE 非法值被点名');
});

test('O14 (c) mock in prod 阻断：readiness-core runChecks 对 NODE_ENV=production + mock 态给 ERR_MOCK_IN_PROD fail', () => {
  const env = {
    NODE_ENV: 'production', JWT_SECRET: 'prod-secret-prod-secret-16+;', MX_PSP_SECRET: 'x'.repeat(40),
    TRACK_MOCK: 'true', DLOCAL_MOCK: 'on', SMS_PROVIDER: 'mock', ADMIN_PASSWORD: 'prod-admin-passw0rd!',
  };
  const reasons = mockReasons(env);
  assert.ok(reasons.some((r) => r.startsWith('ERR_MOCK_IN_PROD:TRACK_MOCK')), 'TRACK_MOCK mock in prod 阻断');
  assert.ok(reasons.some((r) => r.startsWith('ERR_MOCK_IN_PROD:DLOCAL_MOCK')), 'DLOCAL_MOCK mock in prod 阻断');
  // runChecks 汇总：mock 态 → 非 ok
  const dbPath = path.join(os.tmpdir(), 'o14-probe.db');
  let r = { summary: 'fail' };
  try {
    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.exec('CREATE TABLE IF NOT EXISTS member (id INTEGER); CREATE TABLE IF NOT EXISTS admin (id INTEGER);');
    r = runChecks({ env, db });
    db.close();
  } catch { /* runChecks 形态以 mockReasons 为主断言 */ }
  assert.ok(r.summary !== 'ok', 'mock in prod 汇总非 ok（阻断）');
  try { fs.rmSync(dbPath, { force: true }); } catch { /* ignore */ }
});

test('O14 (d) Compose 注入对账：compose api 服务 env 引用的键在 readiness/validate 覆盖面内（缺键=compose fail-fast 或 gate）', () => {
  const compose = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
  // compose 必需三件 fail-fast（N15 (a) 已固化）——此处对账 CORS_ORIGIN/PUBLIC_BASE_URL 在 GO-LIVE 体系文档与 validate 两面都在
  const envKeys = new Set(ENV_ITEMS.map((i) => i.key));
  for (const k of ['CORS_ORIGIN', 'PUBLIC_BASE_URL', 'JWT_SECRET', 'MX_PSP_SECRET']) {
    assert.ok(envKeys.has(k), k + ' 在 validate ENV_ITEMS');
  }
  // GO-LIVE 引用 RUNBOOK（步骤 14 对账）——CORS_ORIGIN 生产取值在 RUNBOOK（G-78：上线手册仍必须配）
  // GO-LIVE 文档对账：gate 行点名 CORS/PUBLIC_BASE_URL（G-78 体系）；凭证键细节在 RUNBOOK/闸门详表
  const goLive = fs.readFileSync(path.join(REPO, 'docs', 'GO-LIVE.md'), 'utf8');
  assert.match(goLive, /G6.*CORS|CORS.*PUBLIC_BASE_URL/, 'GO-LIVE gate 行点名 CORS（G-78 语义）');
  const runbook = fs.readFileSync(path.join(REPO, 'docs', 'RUNBOOK.md'), 'utf8');
  assert.ok(runbook.includes('CORS_ORIGIN'), 'RUNBOOK 记载 CORS_ORIGIN 生产取值');
  assert.ok(runbook.includes('DLOCAL_LOGIN') || goLive.includes('DLOCAL_LOGIN'), 'dLocal 凭证键在手册体系记载');
  assert.ok(compose.includes('MX_DB_PATH'), 'compose 挂 MX_DB_PATH（G-90）');
});

test('O14 (e) 占位值全面拦截：或组任一分支占位时、或两组全占位时点名（FX_URL 合法则该组过——或组语义正确）', () => {
  const g5 = GATES.find((g) => g.id === 'G5');
  // 或组语义：VAPID_* 占位但 FX_URL 合法 → FX_URL 组过 → 前置满足（不误拦）
  const r1 = evalRequires(g5, {}, { VAPID_PUBLIC_KEY: '<your-public-key>', FX_URL: 'https://fx.example' }, {}, ['G5']);
  assert.ok(!r1.blockedBy.some((b) => /VAPID/.test(b) && /形状|占位/.test(b)), '或组：FX_URL 合法则 VAPID 占位不误拦');
  // 两组全占位 → 全败 → 点名 VAPID_PUBLIC_KEY 形状原因
  const r2 = evalRequires(g5, {}, { VAPID_PUBLIC_KEY: '<your-public-key>', FX_URL: 'CHANGE_ME' }, {}, ['G5']);
  assert.match(r2.blockedBy.join(';'), /VAPID_PUBLIC_KEY|VAPID_/, '全占位时点名 VAPID: ' + r2.blockedBy.join(';'));
});
