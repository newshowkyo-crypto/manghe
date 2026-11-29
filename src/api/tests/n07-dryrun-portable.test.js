// LOOP-N N07：Windows 无 bash 回归入口——go-live-dry-run.ps1 与 .sh 同语义行为测试。
// 卡面：共享步骤定义（单一事实源），PowerShell 入口执行 15 步 + 输出 PASS/FAIL 和 9 gates，
//       不能静态伪造结果；Windows 真实运行成功；Linux shell 保持同一语义。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'n07-dryrun-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n07-dummy.db');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');

test('N07 (a) 共享步骤定义模块存在：15 步 + 9 gates 单一事实源（sh/ps1 都消费它）', () => {
  const lib = path.join(API, 'scripts', 'lib', 'go-live-steps.js');
  assert.ok(fs.existsSync(lib), 'scripts/lib/go-live-steps.js 存在');
  const { STEPS, GATES } = require(lib);
  assert.strictEqual(STEPS.length, 15, '15 步定义（实际 ' + STEPS.length + '）');
  assert.strictEqual(GATES.length, 9, '9 gates 定义（实际 ' + GATES.length + '）');
  // 每步有编号/描述/检查目标
  for (const s of STEPS) {
    assert.ok(s.n >= 1 && s.n <= 15, '编号 1-15');
    assert.ok(s.desc && s.desc.length > 4, '描述非空');
    assert.ok(s.target, '检查目标存在');
  }
  for (const g of GATES) {
    assert.ok(/^G[1-9]$/.test(g.id), 'gate id G1-G9');
    assert.ok(g.desc, 'gate 描述非空');
  }
  // 步骤编号连续
  assert.deepStrictEqual(STEPS.map((s) => s.n), Array.from({ length: 15 }, (_, i) => i + 1), '步骤连续');
});

test('N07 (b) PowerShell 入口存在且消费共享定义：ps1 调用 go-live-steps.js（不内嵌第二份清单）', () => {
  const ps1 = path.join(API, 'scripts', 'go-live-dry-run.ps1');
  assert.ok(fs.existsSync(ps1), 'go-live-dry-run.ps1 存在');
  const src = fs.readFileSync(ps1, 'utf8');
  assert.ok(src.includes('go-live-steps.js'), 'ps1 经共享模块取步骤（不漂移）');
  assert.ok(src.includes('EXTERNAL') || src.includes('gate'), 'gate 输出语义保留');
  // sh 同样消费共享模块
  const sh = fs.readFileSync(path.join(API, 'scripts', 'go-live-dry-run.sh'), 'utf8');
  assert.ok(sh.includes('go-live-steps.js'), 'sh 也消费共享模块');
});

test('N07 (c) Windows 真实运行：powershell 执行 ps1，15 PASS / 0 FAIL / 9 gates，exit 0', () => {
  const ps1 = path.join(API, 'scripts', 'go-live-dry-run.ps1');
  let out, code = 0;
  try {
    out = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Base', BASE], { encoding: 'utf8', timeout: 120000 });
  } catch (e) {
    code = e.status; out = (e.stdout || '') + (e.stderr || '');
  }
  assert.strictEqual(code, 0, 'exit 0: ' + out.slice(-400));
  assert.match(out, /15 PASS \/ 0 FAIL \/ 9 external gates/, '结果行：' + out.split('\n').filter((l) => l.includes('PASS /')).join(''));
  assert.match(out, /\[step 15\] OK/, '第 15 步输入校验实跑');
  assert.match(out, /\[gate\s+G9\]/, 'G9 出金闸门在列');
});

test('N07 (d) Linux shell 语义不变：bash 运行 .sh 同样 15 PASS / 0 FAIL / 9 gates', () => {
  // O03：平台感知——Windows 无 bash 时 Linux 分支标 blocked-environment 跳过（ps1 侧语义由 (c) 真实覆盖），
  // 不 ENOENT 整文件挂、不伪造 PASS
  const { requireBash } = require('./helpers/platform-shell');
  if (!requireBash('N07(d) sh 入口实跑')) return;
  const sh = path.join(API, 'scripts', 'go-live-dry-run.sh');
  const out = execFileSync('bash', [sh], { cwd: BASE, encoding: 'utf8', timeout: 120000 });
  assert.match(out, /15 PASS \/ 0 FAIL \/ 9 external gates/, 'sh 结果行');
  assert.match(out, /\[step 1\] OK/, '步骤逐条输出');
});

test('N07 (e) 反向：步骤文件缺失时 FAIL（不能静态伪造 PASS）——临时破坏一个目标', () => {
  // 用沙盒仓库复制关键文件结构，删掉 nginx conf → step 10 必须 FAIL
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'n07-sandbox-'));
  const base = path.join(root, 'base');
  for (const d of ['src/api/scripts/lib', 'deploy', 'docs']) {
    fs.mkdirSync(path.join(base, d), { recursive: true });
  }
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.copyFileSync(path.join(API, 'scripts', 'lib', 'go-live-steps.js'), path.join(base, 'src/api/scripts/lib/go-live-steps.js'));
  fs.copyFileSync(path.join(API, 'scripts', 'go-live-dry-run.ps1'), path.join(base, 'src/api/scripts/go-live-dry-run.ps1'));
  // 只放部分目标文件——nginx 缺
  for (const d of ['src/api', 'src/h5', 'src/admin']) fs.mkdirSync(path.join(base, d), { recursive: true });
  fs.writeFileSync(path.join(base, 'src', 'api', 'package-lock.json'), '{}');
  fs.writeFileSync(path.join(base, 'src', 'api', 'scripts', 'init-mx-db.js'), '//x');
  fs.writeFileSync(path.join(base, 'src', 'api', 'scripts', 'backup-db.js'), '//x');
  fs.writeFileSync(path.join(base, 'src', 'api', 'scripts', 'restore.js'), '//x');
  fs.writeFileSync(path.join(base, 'src', 'api', 'scripts', 'readiness-core.js'), '//x');
  fs.writeFileSync(path.join(base, 'src', 'h5', 'package.json'), '{}');
  fs.writeFileSync(path.join(base, 'src', 'admin', 'package.json'), '{}');
  fs.writeFileSync(path.join(base, 'Dockerfile'), 'x');
  fs.writeFileSync(path.join(base, 'docker-compose.yml'), 'x');
  const ps1 = path.join(base, 'src', 'api', 'scripts', 'go-live-dry-run.ps1');
  let code = 0, out = '';
  try {
    out = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Base', base], { encoding: 'utf8', timeout: 120000 });
  } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  assert.notStrictEqual(code, 0, '有缺失目标必须非零');
  assert.match(out, /\[step 10\] FAIL/, 'step 10 nginx 缺失 FAIL');
  assert.match(out, /FAIL FAIL|(\d+) FAIL/, 'FAIL 计数输出');
  fs.rmSync(root, { recursive: true, force: true });
});
