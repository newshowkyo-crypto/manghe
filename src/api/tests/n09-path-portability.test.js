// LOOP-N N09：Windows 路径与 Node 入口统一——验收脚本不写死盘符、不依赖 shell 命令名。
// 卡面：所有验收脚本使用 path.join、process.execPath 和当前仓库推导；在含空格路径的临时 clone 中
//       运行 validator、dry-run、release-clean-tree、provider matrix。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'n09-portable-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n09-dummy.db');

const API = path.resolve(__dirname, '..');

test('N09 (a) 验收脚本零写死盘符：核心脚本源码不出现 E:\\/E:/ 字面路径', () => {
  const core = [
    'validate-loop-n.cjs', 'validate-loop-m.cjs', 'regression-all.js', 'release-clean-tree.js',
    'wiring-check.js', 'e2e-smoke.js', 'loop-result-consistency.js', 'external-gate-report.js',
    'validate-go-live-inputs.js', 'provider-contract-report.js', 'go-live-dry-run.sh',
    'go-live-dry-run.ps1', path.join('lib', 'go-live-steps.js'),
  ];
  const bad = [];
  for (const f of core) {
    const p = path.join(API, 'scripts', f);
    if (!fs.existsSync(p)) { bad.push(f + ' (缺文件)'); continue; }
    const src = fs.readFileSync(p, 'utf8');
    // 盘符字面（注释与字符串都算——注释也会误导移植判断）
    if (/[A-Z]:[/\\]/.test(src)) bad.push(f + ' 含盘符字面');
  }
  assert.deepStrictEqual(bad, [], '核心脚本应零盘符：' + bad.join('; '));
});

test('N09 (b) 无 bash 依赖：regression-all/wiring-check 的 shell 选项跨平台（win32 默认 shell 或显式 sh）', () => {
  for (const f of ['regression-all.js', 'wiring-check.js']) {
    const src = fs.readFileSync(path.join(API, 'scripts', f), 'utf8');
    assert.ok(!/shell:\s*'bash'/.test(src), f + ' 不应写死 shell:"bash"（Windows 无 Git Bash 即挂）');
    assert.ok(/process\.platform|isWin|shell:\s*(undefined|true|process\.platform)/.test(src) || !/shell:/.test(src), f + ' shell 选择跨平台');
  }
});

test('N09 (c) loop-result-consistency 默认目录按仓库推导（不写死盘符）', () => {
  const { execFileSync } = require('child_process');
  // 不带 --dir 跑：应能自行定位 docs/reports/LOOP-L（当前仓库推导）
  const out = execFileSync(process.execPath, [path.join(API, 'scripts', 'loop-result-consistency.js'), '--json'], { encoding: 'utf8', timeout: 60000, cwd: API });
  const m = out.match(/\{[\s\S]*\}/);
  assert.ok(m, '有 JSON 输出');
  const j = JSON.parse(m[0]);
  assert.ok(j.cards >= 40, '默认目录定位到真实 LOOP-L 结果（cards=' + j.cards + '）');
});

test('N09 (d) Node 入口统一：脚本一律 process.execPath / 直接 node 调用（git 走 PATH 允许）', () => {
  const core = ['validate-loop-n.cjs', 'regression-all.js', 'release-clean-tree.js', 'loop-result-consistency.js'];
  for (const f of core) {
    const src = fs.readFileSync(path.join(API, 'scripts', f), 'utf8');
    // 子进程调用用 process.execPath 或 'node'（PATH 提供）都行；但不得写死 node.exe 绝对路径
    assert.ok(!/[A-Z]:[/\\][^"']*\bnode\.exe/.test(src), f + ' 不写死 node.exe 路径');
  }
});
