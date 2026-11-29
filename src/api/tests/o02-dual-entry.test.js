// LOOP-O O02：GO-LIVE dry-run 双入口（sh/ps1）输出结构一致性行为测试。
// 卡面：15 步、9 gates、输入校验、退出码语义在两个入口必须一致——共享模块是单一事实源，
//       本测试把「结构逐行等价」固化为可跑断言（真实运行两个入口并规范化后逐行比对），
//       同时固化「缺 shell 时 blocked-environment」语义：sh 入口在无 bash/sh 的环境不得伪造结果，
//       ps1 入口在无 powershell 的环境同理——入口缺失是环境能力问题，测试必须如实标记而非失败/PASS 伪造。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.JWT_SECRET = 'o02-dual-entry-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o02-dummy.db');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const SH = path.join(API, 'scripts', 'go-live-dry-run.sh');
const PS1 = path.join(API, 'scripts', 'go-live-dry-run.ps1');
const STEPS_LIB = path.join(API, 'scripts', 'lib', 'go-live-steps.js');

/** 规范化输出：去掉入口标签行（bash 入口/PowerShell entry/路径/版本差异），只留步骤与判定结构 */
function normalize(out) {
  return out.split('\n')
    .filter((l) => /^\[step \d+\]|\[gate\s+G\d\]|=== GO-LIVE dry-run (结果|result)/.test(l))
    .map((l) => l.replace(/（[^）]*existe[^）]*）|（真实凭证[^）]*）|（[^）]*闸门[^）]*）|\(non-blocking\)/g, '')
      .replace(/EXTERNAL\s+.*$/, 'EXTERNAL')
      .replace(/\s+/g, ' ')
      .trim());
}

/** 探测某可执行文件可用（真实 spawn，无 shell） */
function probe(bin, args) {
  const r = spawnSync(bin, args, { encoding: 'utf8', timeout: 10000, windowsHide: true });
  return !r.error && r.status === 0;
}

test('O02 (a) 双入口存在且共享同一事实源（不内嵌第二份清单）', () => {
  assert.ok(fs.existsSync(SH), 'go-live-dry-run.sh 存在');
  assert.ok(fs.existsSync(PS1), 'go-live-dry-run.ps1 存在');
  const sh = fs.readFileSync(SH, 'utf8');
  const ps1 = fs.readFileSync(PS1, 'utf8');
  assert.ok(sh.includes('go-live-steps.js'), 'sh 消费共享模块');
  assert.ok(ps1.includes('go-live-steps.js'), 'ps1 消费共享模块');
  // 共享模块 15 步 + 9 gates + resolveTarget（双入口共用）
  const lib = require(STEPS_LIB);
  assert.strictEqual(lib.STEPS.length, 15);
  assert.strictEqual(lib.GATES.length, 9);
  assert.strictEqual(typeof lib.resolveTarget, 'function');
});

/** ps1 真实运行：经 -Command 包装先设 [Console]::OutputEncoding=UTF8（否则控制台按 GBK 代码页回传，
 *  中文步骤描述乱码——不是脚本缺陷，是 PowerShell 控制台编码；与本仓 N07 实测一致）。
 *  引号规则：PS 单引号串（'' 转义）；参数名裸写（加引号会被当位置实参）；路径反斜杠转正斜杠
 *  （powershell.exe -Command 的 argv 重建会把 "路径\尾反斜杠+引号" 吃成转义——正斜杠 PS 全家接受）。 */
function psQuote(s) { return "'" + String(s).replace(/\\+/g, (m) => '/'.repeat(Math.ceil(m.length / 2))).replace(/'/g, "''") + "'"; }
function runPs1(file, args) {
  const cmd = '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; & ' + psQuote(file) + (args.length ? ' ' + args.map((a) => (/^-[A-Za-z]+$/.test(a) ? a : psQuote(a))).join(' ') : '');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { encoding: 'utf8', timeout: 120000, windowsHide: true });
  return { status: r.status, stdout: String(r.stdout || '').replace(/\r/g, '') };
}

test('O02 (b) 结构等价：sh 与 ps1 真实运行后，步骤/闸门/结果行规范化输出逐行一致', () => {
  const hasBash = probe('bash', ['--version']);
  const hasPwsh = probe('powershell.exe', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']);
  if (!hasBash && !hasPwsh) {
    // 双入口都无 shell 的环境（如 clean Windows server）：结构等价不可实跑——blocked-environment，不伪造
    console.log('  [o02] blocked-environment: 无 bash 也无 powershell，双入口实跑等价不可执行（静态断言 (a) 已覆盖单一事实源）');
    assert.ok(true);
    return;
  }
  const sh = hasBash ? String(spawnSync('bash', [SH], { cwd: BASE, encoding: 'utf8', timeout: 120000, windowsHide: true }).stdout || '').replace(/\r/g, '') : null;
  const ps = hasPwsh ? runPs1(PS1, ['-Base', BASE]).stdout : null;
  if (sh === null && !ps) assert.fail('两入口都未产出输出');
  if (sh !== null && ps) {
    const ns = normalize(sh);
    const np = normalize(ps);
    assert.strictEqual(ns.length, 25, 'sh 结构行数 15 步+9 gate+1 结果 = 25（实际 ' + ns.length + '）');
    assert.deepStrictEqual(np, ns, 'ps1 与 sh 规范化后逐行一致:\nsh=' + JSON.stringify(ns.slice(0, 3)) + '\nps=' + JSON.stringify(np.slice(0, 3)));
    // 结果行：15 PASS / 0 FAIL / 9 gates 双入口一致
    const resultLine = ns[ns.length - 1];
    assert.match(resultLine, /15 PASS \/ 0 FAIL \/ 9 external gates/);
  } else {
    // 只有一个入口可用：验证可用入口的自身结构完整（另一入口 blocked-environment 记录在案）
    const have = normalize(sh !== null ? sh : ps);
    assert.strictEqual(have.length, 25, '单入口结构行数 25（实际 ' + have.length + '）');
    console.log('  [o02] 单入口环境：' + (sh !== null ? 'bash 有、powershell 缺' : 'powershell 有、bash 缺') + '——另一入口标 blocked-environment');
  }
});

test('O02 (c) 退出码语义一致：有 FAIL 步骤时两入口都非零（沙盒注入——nginx conf 缺失 → step 10 FAIL → exit 1）', () => {
  const hasBash = probe('bash', ['--version']);
  const hasPwsh = probe('powershell.exe', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']);
  if (!hasBash && !hasPwsh) { console.log('  [o02] blocked-environment: 双 shell 缺失，退出码一致性不可实跑'); assert.ok(true); return; }
  // 沙盒：最小文件树 + 缺 nginx conf（与 n07 (e) 同构，但两入口都要跑）
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'o02-sandbox-'));
  const base = path.join(root, 'base');
  for (const d of ['src/api/scripts/lib', 'deploy/monitoring', 'docs', 'src/api', 'src/h5', 'src/admin']) fs.mkdirSync(path.join(base, d), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.copyFileSync(STEPS_LIB, path.join(base, 'src/api/scripts/lib/go-live-steps.js'));
  fs.copyFileSync(SH, path.join(base, 'src/api/scripts/go-live-dry-run.sh'));
  fs.copyFileSync(PS1, path.join(base, 'src/api/scripts/go-live-dry-run.ps1'));
  for (const f of ['src/api/package-lock.json', 'src/h5/package.json', 'src/admin/package.json']) fs.writeFileSync(path.join(base, f), '{}');
  for (const f of ['src/api/scripts/init-mx-db.js', 'src/api/scripts/backup-db.js', 'src/api/scripts/restore.js', 'src/api/scripts/readiness-core.js']) fs.writeFileSync(path.join(base, f), '//x');
  fs.writeFileSync(path.join(base, 'Dockerfile'), 'x');
  fs.writeFileSync(path.join(base, 'docker-compose.yml'), 'x');
  fs.writeFileSync(path.join(base, 'deploy', 'monitoring', 'alerts.yml'), 'x');
  fs.writeFileSync(path.join(root, 'docs', 'RUNBOOK.md'), 'x');
  const codes = {};
  if (hasBash) {
    const r = spawnSync('bash', [path.join(base, 'src/api/scripts/go-live-dry-run.sh'), '--base', base, '--docs', path.join(root, 'docs')], { encoding: 'utf8', timeout: 120000, windowsHide: true });
    codes.sh = r.status;
    assert.match(String(r.stdout || ''), /\[step 10\] FAIL/, 'sh: nginx 缺失 → step 10 FAIL');
  }
  if (hasPwsh) {
    const r = runPs1(path.join(base, 'src/api/scripts/go-live-dry-run.ps1'), ['-Base', base, '-Docs', path.join(root, 'docs')]);
    codes.ps1 = r.status;
    assert.match(r.stdout, /\[step 10\] FAIL/, 'ps1: nginx 缺失 → step 10 FAIL');
  }
  // 退出码语义一致：任一入口 FAIL>0 → 非零；两个入口的非零语义必须同为「有 FAIL 步骤」
  const vals = Object.values(codes);
  if (vals.length === 2) assert.strictEqual(vals[0] > 0, vals[1] > 0, 'sh/ps1 退出码语义一致（都非零）');
  else if (vals.length === 1) assert.ok(vals[0] !== 0, '唯一可用入口 FAIL 步骤 → 非零');
  fs.rmSync(root, { recursive: true, force: true });
});

test('O02 (d) 输入校验语义一致：step 15 在样例目录缺失时两入口都「脚本在位即可」放行（不伪造 FAIL）', () => {
  const lib = require(STEPS_LIB);
  const s15 = lib.STEPS.find((s) => s.n === 15);
  assert.ok(s15 && s15.kind === 'node-inputs', 'step 15 是 node-inputs 语义');
  // sh 的 node-inputs 分支：样例目录不在 → 目标脚本在位即 OK；ps1 同义
  const sh = fs.readFileSync(SH, 'utf8');
  const ps1 = fs.readFileSync(PS1, 'utf8');
  assert.ok(/样例目录不在本检出/.test(sh) && /sample dir not in this checkout/.test(ps1), '两入口都有样例目录缺省放行分支');
  // ps1 的 docsRoot 缺省与 sh 一致（base 旁 docs）
  assert.ok(/Join-Path \$baseRoot ['\"]\.\.[\\/]/.test(ps1), 'ps1 docsRoot 缺省 = base 旁 docs');
  assert.ok(/SAMPLE_DIR="docs\/templates\/sample"|SAMPLE_DIR='docs\/templates\/sample'/.test(sh), 'sh SAMPLE_DIR 缺省 = docs/templates/sample');
});
