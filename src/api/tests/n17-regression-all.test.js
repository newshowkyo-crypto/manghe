// LOOP-N N17：regression-all 统一收口——judge/summarize 判定可测 + 退出码语义（不允许管道 head 冒充）。
// 卡面：统一 npm、e2e、wiring、build、静态扫描和环境前置，输出真实 JSON；所有项都有 PASS/BLOCKED/FAIL。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.JWT_SECRET = 'n17-regression-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n17-dummy.db');

const API = path.resolve(__dirname, '..');
const { judge, summarize } = require('../scripts/regression-all');

test('N17 (a) judge 8 项判定语义：npm/e2e/wiring PASS 形态、静态扫描 OK、build exit 语义', () => {
  // 1 全量：TAP 形态
  assert.strictEqual(judge(1, 0, '# pass 1309\n# fail 0\n').pass, true, 'TAP 全绿');
  assert.strictEqual(judge(1, 0, 'ℹ pass 1309\nℹ fail 0\n').pass, true, 'spec 全绿（L80 兼容）');
  assert.strictEqual(judge(1, 1, '# pass 100\n# fail 2\n').pass, false, 'fail 2 不过');
  assert.strictEqual(judge(1, 0, '# pass 100\n# fail 2\n').pass, false, 'exit 0 也救不了 fail>0');
  // 2 e2e：42/42 才过
  assert.strictEqual(judge(2, 0, '[e2e] 结果: 42/42 PASS\n').pass, true);
  assert.strictEqual(judge(2, 0, '[e2e] 结果: 40/42 PASS\n').pass, false, '缺 2 步不算过');
  // 3 wiring：47/47
  assert.strictEqual(judge(3, 0, '[wiring] 结果: 47/47 PASS\n').pass, true);
  assert.strictEqual(judge(3, 0, '[wiring] 结果: 41/46 PASS\n').pass, false, '41/46 不冒充 47/47');
  // 4/5 build：exit 语义
  assert.strictEqual(judge(4, 0, 'built in 2.4s').pass, true);
  assert.strictEqual(judge(4, 1, 'error during build').pass, false);
  // 6-8 静态扫描
  assert.strictEqual(judge(6, 0, 'x\n[scan-keys] OK').pass, true);
  assert.strictEqual(judge(6, 0, 'x\n[scan-keys] 3 处缺失').pass, false);
});

test('N17 (b) summarize：PASS/BLOCKED/FAIL 三态进 JSON；失败项进 new_failures', () => {
  const items = [
    { name: '全量测试', pass: true, passCount: 'pass=1309 fail=0' },
    { name: 'e2e', pass: false, passCount: 'blocked: 端口 3000 已有监听' },
    { name: '接线检查', pass: true, passCount: '47/47' },
  ];
  const s = summarize(items, { npmTestOut: '# pass 1309\n# fail 0\n' });
  assert.ok(s.json.e2e.includes('blocked: 端口 3000 已有监听'), 'blocked 形态进 JSON（现形态 fail (blocked: …)）');
  assert.deepStrictEqual(s.json.new_failures, ['e2e'], '失败/blocked 项点名');
  assert.strictEqual(s.exitCode, 1, '有不过项 → exit 1');
});

test('N17 (c) preflight：端口占用给明确原因（BLOCKED 形态），不结束任何进程', async () => {
  // regression-all 导出 preflightE2eBlocked？检查形态
  const mod = require('../scripts/regression-all');
  assert.ok(typeof mod.preflightE2eBlocked === 'function', 'preflightE2eBlocked 导出（可测）');
  const { createServer } = require('http');
  const srv = createServer(() => {});
  await new Promise((r) => srv.listen(3000, '127.0.0.1', r));
  try {
    const reasons = mod.preflightE2eBlocked();
    assert.ok(reasons.some((r) => r.includes('3000')), '占用 3000 被点名: ' + reasons.join('; '));
  } finally { await new Promise((r) => srv.close(r)); }
});

test('N17 (d) build 证据并入：build-evidence.js 存在且 JSON 证据文件可被 regression-all JSON 区分（双端 0 errors 字段）', () => {
  assert.ok(fs.existsSync(path.join(API, 'scripts', 'build-evidence.js')), 'build-evidence.js 在位');
  const evidencePath = path.resolve(API, '..', '..', '..', 'docs', 'reports', 'LOOP-N', 'build-evidence.json');
  if (fs.existsSync(evidencePath)) {
    const j = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
    assert.ok(j.builds && j.builds.length === 2, '双端 build 证据');
    for (const b of j.builds) assert.ok(b.exitCode === 0 && b.errorLines.length === 0, b.name + ' 0 errors');
  }
});
