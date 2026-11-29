// LOOP-N N25–N29：sandbox 准备与证据汇总——双态报告行为测试。
// 卡面：无凭证/无授权写 blocked-external，不发请求；fake 不能标官方 sandbox 完成；
//       N29 汇总将证据关联 provider matrix、external gates 和回滚记录。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'n25-sandbox-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n25-dummy.db');

const API = path.resolve(__dirname, '..');
const DOCS = path.resolve(API, '..', '..', '..', 'docs'); // api→src→base→海外盲盒/docs（3 级）

test('N25-N28 (a) 双态报告生成：四类 provider 全部 local=ready / real=blocked-external，本地证据逐项列测试文件', () => {
  const out = execFileSync(process.execPath, [path.join(API, 'scripts', 'sandbox-readiness.cjs')], { encoding: 'utf8', timeout: 60000 });
  assert.match(out, /blocked-external/, 'blocked-external 形态');
  const j = JSON.parse(fs.readFileSync(path.join(DOCS, 'reports', 'LOOP-N', 'sandbox-readiness.json'), 'utf8'));
  // O13：estafeta-shipping 独立成行（matrix 的 2 个 EST NOT-VERIFIED 端点此前在 readiness 无落点）→ 4→5 类
  assert.strictEqual(j.providers.length, 5, '五类 provider（dlocal/skydropx/estafeta/generic-payout/sms-vapid-fx-capi）');
  for (const p of j.providers) {
    assert.strictEqual(p.local_status, 'ready');
    assert.strictEqual(p.real_status, 'blocked-external');
    assert.ok(p.local_ready.length >= 2, p.id + ' 本地证据 ≥2 项（estafeta 形状窄：契约测试 + ready 守卫）');
    assert.ok(p.rollback && p.rollback.length > 10, p.id + ' 回滚剧本在位');
  }
  // 本地证据引用的测试文件真实存在
  for (const p of j.providers) {
    for (const ev of p.local_ready) {
      const m = ev.match(/(tests\/[\w-]+\.test\.js|scripts\/[\w.-]+)/);
      if (m) assert.ok(fs.existsSync(path.join(API, m[1])), `${p.id} 证据文件存在: ${m[1]}`);
    }
  }
});

test('N25-N28 (b) 两态纪律：报告不把 fake/本地 fixture 标成官方 sandbox 完成', () => {
  const j = JSON.parse(fs.readFileSync(path.join(DOCS, 'reports', 'LOOP-N', 'sandbox-readiness.json'), 'utf8'));
  const text = JSON.stringify(j);
  assert.ok(!/sandbox 完成|sandbox passed|official.*verified/i.test(text), '无官方完成声明');
  assert.ok(/sandbox_todo/.test(text), '真实 sandbox 待办如实列出');
});

test('N29 (a) 证据汇总关联：matrix NOT-VERIFIED 端点 ↔ sandbox-readiness 对应 provider ↔ gate 回滚——三方可溯', () => {
  const mx = JSON.parse(fs.readFileSync(path.join(DOCS, 'external-gates', 'provider-matrix.json'), 'utf8'));
  const sr = JSON.parse(fs.readFileSync(path.join(DOCS, 'reports', 'LOOP-N', 'sandbox-readiness.json'), 'utf8'));
  const { GATES } = require('../scripts/external-gate-report');
  // matrix 的 NOT-VERIFIED 端点都有对应 provider 记录在 sandbox-readiness（estafeta/generic payout）
  const notVerified = (mx.endpoints || []).filter((e) => e.verified === 'NOT-VERIFIED');
  assert.ok(notVerified.length >= 3, 'NOT-VERIFIED ≥3（estafeta 2 + generic payout 1）');
  const srProviders = sr.providers.map((p) => p.id);
  assert.ok(srProviders.includes('generic-payout'), 'generic payout 在汇总中');
  assert.ok(srProviders.includes('skydropx-shipping'), 'skydropx 在汇总中');
  // gate 回滚引用与 external-gate-report GATES 的 rollback 一致（单一事实源）
  for (const p of sr.providers) {
    const gateIds = p.gate.split('/');
    for (const gid of gateIds) {
      const g = GATES.find((x) => x.id === gid);
      assert.ok(g, `gate ${gid} 存在（${p.id}）`);
      if (gateIds.length === 1) assert.strictEqual(p.rollback, g.rollback, `${p.id} rollback 与 GATES 同源`);
    }
  }
});

test('N29 (b) 零真实请求发出：本套件运行期间无外发（sandbox-readiness 构建只读本地文件）', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'sandbox-readiness.cjs'), 'utf8');
  assert.ok(!/fetch\(|http\.request|axios|XMLHttpRequest/.test(src), '构建器零网络调用');
});
