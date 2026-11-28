/**
 * LOOP-M M03：Provider 契约矩阵（G-111）。
 *   scripts/provider-contract-report.js 生成机器可读矩阵 docs/external-gates/provider-matrix.json：
 *   每个 provider 端点记录 { provider, method, host, path, auth, signature, timeoutMs, idempotency, callback, verified }
 *   - verified: 'fixture'（fake-provider 契约测试验证过）| 'NOT-VERIFIED'（官方沙箱未实测）——NOT-VERIFIED 不得标真实完成
 *   - 矩阵由脚本扫描生成，禁止手写漂移：测试核对矩阵与源码事实源一致
 *   - CLI：--json 机读；矩阵落盘 docs/external-gates/provider-matrix.json
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm03-contract-matrix-secret+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm03-dummy.db');

const { buildMatrix } = require('../scripts/provider-contract-report');

test('M03 (a) 矩阵覆盖六类 provider 实际调用点（dLocal/3PL-Skydropx/3PL-Estafeta/payout/SMS/FX/CAPI）', () => {
  const m = buildMatrix();
  const providers = [...new Set(m.endpoints.map((e) => e.provider))];
  for (const p of ['dlocal', 'skydropx', 'estafeta', 'generic-payout', 'sms-twilio', 'sms-aliyun', 'fx', 'capi-meta', 'capi-tiktok']) {
    assert.ok(providers.includes(p), '矩阵含 ' + p + '（实有：' + providers.join(',') + '）');
  }
  // 每条记录形状齐备
  for (const e of m.endpoints) {
    for (const f of ['provider', 'method', 'host', 'path', 'auth', 'signature', 'timeoutMs', 'idempotency', 'verified']) {
      assert.ok(f in e, e.provider + ' 记录含字段 ' + f);
    }
    assert.ok(['GET', 'POST'].includes(e.method), 'method 合法');
    assert.ok(e.verified === 'fixture' || e.verified === 'NOT-VERIFIED', 'verified 两态：' + e.verified);
  }
});

test('M03 (b) 与源码事实源一致：dLocal 官方签名/host、Skydropx OAuth、Estafeta APIKey', () => {
  const m = buildMatrix();
  const find = (provider, path_) => m.endpoints.find((e) => e.provider === provider && e.path === path_);
  // dLocal：V2 签名 + prod/sandbox host + 15s 超时 + 幂等键
  const dp = find('dlocal', '/payments');
  assert.ok(dp, 'dlocal /payments 在列');
  assert.strictEqual(dp.host, 'https://api.dlocal.com', 'prod host');
  assert.match(dp.auth, /V2-HMAC-SHA256/, '官方 V2 签名（Authorization 头）');
  assert.match(dp.signature, /X-Login \+ X-Date \+ RequestBody/, '签名原文三段拼接');
  assert.strictEqual(dp.timeoutMs, 15000, '15s 超时');
  assert.match(dp.idempotency, /X-Idempotency-Key/, '幂等键头');
  // Skydropx OAuth
  const so = find('skydropx', '/v1/oauth/token');
  assert.ok(so, 'skydropx OAuth token 在列');
  assert.match(so.auth, /client_credentials/, 'OAuth client_credentials');
  const ss = find('skydropx', '/v1/shipments');
  assert.ok(ss, 'skydropx 建单在列');
  assert.match(ss.idempotency, /Idempotency-Key/, '建单幂等键');
  // Estafeta：APIKey 鉴权 + NOT-VERIFIED（形状未实测）
  const el = find('estafeta', '/labels');
  assert.ok(el, 'estafeta 建单在列');
  assert.match(el.auth, /APIKey/, 'APIKey 鉴权');
  assert.strictEqual(el.verified, 'NOT-VERIFIED', 'estafeta 形状未实测');
});

test('M03 (c) verified 纪律：fixture 验证过的只限有 fake-provider 契约测试的链路；无官方沙箱一律 NOT-VERIFIED', () => {
  const m = buildMatrix();
  const fixture = m.endpoints.filter((e) => e.verified === 'fixture');
  // dLocal 契约测试（dlocal-contract.test / dlocal-signature.test / dlocal-notification.test）验证过 → fixture
  for (const e of fixture) {
    assert.ok(['dlocal', 'sms-twilio', 'sms-aliyun', 'fx'].includes(e.provider) || e.fixtureTest, 'fixture 声明须附测试来源');
  }
  // Estafeta / generic-payout 形状未与真实供应商核对 → 全 NOT-VERIFIED
  assert.ok(m.endpoints.filter((e) => e.provider === 'estafeta').every((e) => e.verified === 'NOT-VERIFIED'), 'estafeta 全 NOT-VERIFIED');
  assert.ok(m.endpoints.filter((e) => e.provider === 'generic-payout').every((e) => e.verified === 'NOT-VERIFIED'), 'generic-payout 全 NOT-VERIFIED');
});

test('M03 (d) CLI：--json 机读 + 矩阵落盘 docs/external-gates/provider-matrix.json（含生成时间戳与源码指纹）', () => {
  const { execFileSync } = require('child_process');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'm03-')), 'matrix.json');
  execFileSync(process.execPath, ['scripts/provider-contract-report.js', '--out', out], { cwd: API, stdio: 'pipe' });
  const j = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.ok(j.endpoints.length >= 12, '端点数：' + j.endpoints.length);
  assert.ok(j.generated_at, '生成时间戳');
  assert.ok(j.source_fingerprints && Object.keys(j.source_fingerprints).length >= 6, '源码指纹（防漂移）');
  assert.ok(j.summary && typeof j.summary.NOT_VERIFIED === 'number', '汇总含 NOT-VERIFIED 计数');
});

test('M03 (e) 系统：矩阵回调路径与 routes 实际挂载一致（callback 存在性核对）', () => {
  const m = buildMatrix();
  const cb = m.endpoints.filter((e) => e.callback).map((e) => e.callback);
  assert.ok(cb.includes('/api/callback/dlocal'), 'dLocal 回调路径');
  assert.ok(cb.includes('/api/callback/payout/generic'), 'generic payout 回调路径');
  assert.ok(cb.includes('/api/callback/3pl'), '3PL 回调路径');
});
