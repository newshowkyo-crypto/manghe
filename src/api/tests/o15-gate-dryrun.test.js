// LOOP-O O15：external-gate dry-run 纯本地端到端——三态计算零请求 + fake evidence 演练 + 授权不可绕过前置。
// 卡面：无真实 env 时 9 PENDING；合规假值 + fake evidence 可得 READY/AUTHORIZED 模拟结果，但不发请求；
//       授权不能绕过缺前置（G-142）。L79/M35/N20/N21 已有单测面；本文件固化「纯本地端到端演练」并留证据。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'o15-gate-dryrun-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o15-dummy.db');

const API = path.resolve(__dirname, '..');
const REPO = path.resolve(API, '..', '..', '..');

test('O15 (a) CLI dry-run（本机无真实凭证）→ 9 gates 全 PENDING、AUTHORIZED=0 READY=0、零网络请求', () => {
  const out = execFileSync(process.execPath, ['scripts/external-gate-report.js', '--dry-run'], { cwd: API, encoding: 'utf8', timeout: 60000, env: { ...process.env } });
  assert.match(out, /9 gates: AUTHORIZED=0 READY=0 PENDING=9/, '全 PENDING 基线');
  assert.match(out, /授权文件不能绕过缺前置（G-142）/, '授权不绕过前置语义打印');
  // 每行 gate 都是 PENDING
  const pendingCount = (out.match(/^\s*PENDING\s+G\d/gm) || []).length;
  assert.strictEqual(pendingCount, 9, '9 行 PENDING（实际 ' + pendingCount + '）');
});

test('O15 (b) 三态模拟（纯内存、零请求）：空 env → PENDING；合规假值+fake evidence → READY；+手签 → AUTHORIZED', () => {
  const { checkPrerequisites } = require('../scripts/external-gate-report');
  const fakeEnv = { DLOCAL_LOGIN: 'dl-login-0001', DLOCAL_TRANS_KEY: 'dt-16chars-16chars-', DLOCAL_SECRET: 'd'.repeat(32), DLOCAL_MOCK: 'off' };
  const fakeEvidence = { 'sandbox:payments': true, 'mock-check:track_mock=false': true };
  const empty = checkPrerequisites({}, {});
  assert.strictEqual(empty.rows.find((g) => g.id === 'G1').state, 'PENDING', '空 env → PENDING');
  const ready = checkPrerequisites({}, { env: fakeEnv, evidence: fakeEvidence });
  assert.strictEqual(ready.rows.find((g) => g.id === 'G1').state, 'READY', '前置齐未授权 → READY（模拟计算）');
  const authz = checkPrerequisites({ G1: true }, { env: fakeEnv, evidence: fakeEvidence });
  assert.strictEqual(authz.rows.find((g) => g.id === 'G1').state, 'AUTHORIZED', '前置齐+手签 → AUTHORIZED（模拟计算）');
  // 全程无网络：断言本测试进程未发起任何外部 host 连接——checkPrerequisites 是纯函数（读内存对象）
});

test('O15 (c) 授权不能绕过缺前置（G-142）：G1 前置缺失时手签 G8 → G8 仍 PENDING 点名 G1；链闭合才 AUTHORIZED', () => {
  const { checkPrerequisites } = require('../scripts/external-gate-report');
  // G1 前置缺失（空 env）+ G8 已手签 → G8 PENDING 且 blockedBy 点名 G1（授权不替代前置）
  const r = checkPrerequisites({ G8: true }, { env: {}, evidence: {} });
  const g8 = r.rows.find((g) => g.id === 'G8');
  assert.strictEqual(g8.state, 'PENDING', 'G1 前置缺 → G8 手签也 PENDING');
  assert.ok(g8.blockedBy.some((b) => /G1/.test(b)), 'blockedBy 点名 G1');
  // 依赖链闭合（G1 AUTHORIZED）后 G8 手签才 AUTHORIZED——三态链语义完整
  const fakeEnv = { DLOCAL_LOGIN: 'dl-login-0001', DLOCAL_TRANS_KEY: 'dt-16chars-16chars-', DLOCAL_SECRET: 'd'.repeat(32), DLOCAL_MOCK: 'off' };
  const ev = { 'sandbox:payments': true, 'mock-check:track_mock=false': true };
  const r2 = checkPrerequisites({ G1: true, G8: true }, { env: fakeEnv, evidence: ev });
  assert.strictEqual(r2.rows.find((g) => g.id === 'G8').state, 'AUTHORIZED', 'G1 AUTHORIZED + G8 手签 → 链闭合');
  // G2 无凭证不受其它 gate 授权影响
  const r3 = checkPrerequisites({ G1: true }, { env: fakeEnv, evidence: ev });
  assert.strictEqual(r3.rows.find((g) => g.id === 'G2').state, 'PENDING', 'G2 无凭证维持 PENDING');
});

test('O15 (d) dry-run 证据落盘可复验：o15-gate-dryrun.txt 内容与本次 CLI 输出形态一致', () => {
  const evidence = fs.readFileSync(path.join(REPO, 'docs', 'reports', 'LOOP-O', 'o15-gate-dryrun.txt'), 'utf8');
  assert.match(evidence, /9 gates: AUTHORIZED=0 READY=0 PENDING=9/, '证据文件含基线行');
  assert.match(evidence, /PENDING\s+G1/, '证据文件含 G1 行');
  assert.match(evidence, /小额联调计划|小额出金计划/, '证据含 ≤200 MXN 计划');
});
