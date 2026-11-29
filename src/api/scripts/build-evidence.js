#!/usr/bin/env node
/**
 * LOOP-N N14：H5/Admin 双端 build 证据真实生成——由脚本执行并保存 stdout/stderr、Node、依赖和 commit 信息。
 *   - 双端各跑 npm run build（平台默认 shell，npm/node 形态）
 *   - 证据文件：docs/reports/LOOP-N/build-evidence.json（两端 0 error 记录 + 环境指纹）
 *   - 失败时非零退出（build 失败不得静默）
 * 用法：node scripts/build-evidence.js [--json]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const DOCS = path.resolve(BASE, '..', 'docs');
const argv = process.argv.slice(2);

function shortHead(repoDir) {
  try { return spawnSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).stdout.trim(); }
  catch { return null; }
}

function runBuild(name, cwd) {
  // N14：Windows 下 npm 是 .cmd——Node 20+ spawnSync 对 .cmd 无 shell 时 EINVAL（CVE 防护）。
  // 平台分派：win32 shell:true（参数固定 ['run','build'] 无注入面）；POSIX 直接 npm
  const isWin = process.platform === 'win32';
  const r = spawnSync('npm', ['run', 'build'], {
    cwd,
    encoding: 'utf8',
    timeout: 10 * 60 * 1000,
    maxBuffer: 128 * 1024 * 1024,
    env: { ...process.env },
    shell: isWin,
  });
  const out = String(r.stdout || '');
  const err = String(r.stderr || '');
  // vite build 失败形态：命令退出非零 或 stderr 含 error 字样且无 built in
  const builtIn = /built in \d+/.test(out);
  const errors = (out + err).match(/^\s*(?:✖|ERROR|error during build:).*$/gm) || [];
  return {
    name,
    cwd: path.relative(BASE, cwd) || '.',
    exitCode: r.status,
    builtIn: builtIn ? (out.match(/built in \d+[^\s]*/) || [])[0] || true : false,
    errorLines: errors.slice(0, 10),
    stdoutTail: out.slice(-2000),
    stderrTail: err.slice(-2000),
  };
}

function main() {
  const evidence = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    base_head: shortHead(BASE),
    builds: [],
  };
  let ok = true;
  for (const [name, rel] of [['h5', 'src/h5'], ['admin', 'src/admin']]) {
    console.log(`[build-evidence] ${name} build…`);
    const r = runBuild(name, path.join(BASE, rel));
    evidence.builds.push(r);
    const pass = r.exitCode === 0 && r.builtIn && r.errorLines.length === 0;
    console.log(`[build-evidence] ${name}: ${pass ? '0 errors' : 'FAIL'} ${r.builtIn || ''}`);
    if (!pass) ok = false;
  }
  // 依赖指纹：两端 package.json 的 name/version + lockfile sha256（O09：lock hash 进证据，不只字节数）
  evidence.dependencies = {};
  for (const rel of ['src/api', 'src/h5', 'src/admin']) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(BASE, rel, 'package.json'), 'utf8'));
      const lockPath = path.join(BASE, rel, 'package-lock.json');
      let lockSha256 = null;
      try { lockSha256 = crypto.createHash('sha256').update(fs.readFileSync(lockPath)).digest('hex'); } catch { /* lock 缺失 */ }
      evidence.dependencies[pkg.name || rel] = { version: pkg.version, lockBytes: fs.statSync(lockPath).size, lockSha256 };
    } catch { /* lock 缺失记录 null */ }
  }
  const outDirArg = argv.indexOf('--out') >= 0 ? argv[argv.indexOf('--out') + 1] : null;
  let evidenceFileName = 'build-evidence.json';
  // --out 接目录；若以 .json 结尾按「目录+文件名」拆（调用方两种习惯都收）
  let outDir;
  if (outDirArg && /\.json$/i.test(outDirArg)) { outDir = path.dirname(path.resolve(outDirArg)); evidenceFileName = path.basename(outDirArg); }
  else { outDir = path.resolve(outDirArg || path.join(DOCS, 'reports', 'LOOP-N')); evidenceFileName = 'build-evidence.json'; }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, evidenceFileName), JSON.stringify(evidence, null, 2) + '\n');
  console.log(`[build-evidence] 证据落 ${path.join(outDir, evidenceFileName)} → ${ok ? 'OK' : 'FAIL'}`);
  if (argv.includes('--json')) console.log(JSON.stringify({ ok, evidence }, null, 2));
  process.exit(ok ? 0 : 1);
}

main();
