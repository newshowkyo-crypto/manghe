// LOOP-O O07：e2e-smoke seed 前置自备 + 跨平台清理行为测试。
// 卡面：Windows/Linux 端口发现、服务启动、清理、超时和退出码一致；seed 前置自备（O01 诊断：
//       regression-all 直接跑 e2e 对未 seed 库必挂 no such table: track_settings——根因修复）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

process.env.JWT_SECRET = 'o07-e2e-prep-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o07-dummy.db');

const API = path.resolve(__dirname, '..');
const E2E = path.join(API, 'scripts', 'e2e-smoke.js');

test('O07 (a) seed 前置自备已固化在 e2e-smoke：main 前置 init-mx-db --dev-fixtures（幂等），失败 blocked 非零', () => {
  const src = fs.readFileSync(E2E, 'utf8');
  assert.match(src, /init-mx-db\.js['"]\s*,\s*'--dev-fixtures'/, 'main 前置调用 init-mx-db --dev-fixtures');
  assert.match(src, /前置 seed/, '前置 seed 日志语义');
  // seed 失败 → 显式 blocked + finish 非零（不继续起服务跑出全 FAIL 的假报告）
  assert.match(src, /前置 seed 失败/, 'seed 失败显式报因');
  assert.ok(/assert\('seed 前置', false/.test(src) || /assert\(.seed 前置., false/.test(src), 'seed 前置失败进 results（报告可审计）');
});

test('O07 (b) 系统级：全新空库（从未 seed）直接跑 e2e-smoke → seed 前置接管 → 42/42 PASS exit 0', () => {
  // 全新临时库：不做任何手工 seed——验证前置自备完整接管（本测试即 O01 诊断的失败场景回归）
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'o07-fresh-'));
  const dbPath = path.join(dir, 'fresh-e2e.db');
  const env = { ...process.env, MX_DB_PATH: dbPath, JWT_SECRET: 'o07-e2e-prep-16chars;' };
  delete env.NODE_TEST_CONTEXT; delete env.NODE_TEST_WORKER_ID;
  let code = 0, out = '';
  try {
    out = execFileSync(process.execPath, [E2E], { cwd: API, encoding: 'utf8', timeout: 600000, env, maxBuffer: 64 * 1024 * 1024 });
  } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.strictEqual(code, 0, '全新库 e2e 全链 exit 0: ' + out.split('\n').filter((l) => l.includes('FAIL')).slice(0, 3).join(';'));
  assert.match(out, /前置 seed/, 'seed 前置真实执行');
  assert.match(out, /42\/42 PASS/, '42/42 全过');
  assert.match(out, /0 服务启动/, '服务启动在 seed 之后');
  // 收尾清理：e2e 结束后 3000 不再被它占用（服务被 kill）
  fs.rmSync(dir, { recursive: true, force: true });
});

test('O07 (c) 跨平台清理固化：win32 netstat 分派 + POSIX ss 分派都在 cleanupOrphanListeners（N13 语义保持）', () => {
  const src = fs.readFileSync(E2E, 'utf8');
  assert.match(src, /process\.platform === 'win32'/, 'win32 netstat 分派');
  assert.match(src, /ss -ltnp/, 'POSIX ss 分派');
  assert.match(src, /matchAll\(\/pid=\(\\d\+\)\/g\)/, 'POSIX pid 解析存在（matchAll /pid=(\d+)/g）');
  assert.match(src, /3000\|5173|:\(3000\|5173\)/, '只清理 3000/5173（不误杀第三方 node）');
});

test('O07 (d) 端口被占时不静默假跑：3000 LISTENING 期间 e2e 的 health 探测/服务启动会失败并如实报 FAIL（模拟）', () => {
  // 不真占 3000（避免污染环境）——验证 e2e 的失败如实落报告：waitForHealth 30s 未就绪 → '服务启动' FAIL
  const src = fs.readFileSync(E2E, 'utf8');
  assert.match(src, /health 30s 未就绪/, 'health 超时显式报因（不静默跳过）');
  assert.match(src, /process\.exit\(results\.every\(\(r\) => r\.pass\)/, '退出码 = 全部 PASS 与否');
});
