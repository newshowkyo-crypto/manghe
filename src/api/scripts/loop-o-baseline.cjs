#!/usr/bin/env node
/**
 * LOOP-O O01：本地基线盘点——环境能力、双仓状态、protected DB 指纹（仅元数据）一次性固化成机器可读 JSON。
 *   产出：--out 指定路径（缺省 docs/reports/LOOP-O/o01-baseline.json）
 *   内容：
 *     - node/npm 版本与路径、lockfile sha256（三端）
 *     - bash / WSL / Docker daemon / nginx 探测结果与证据（探测命令 + 真实退出码）
 *     - base / docs 两仓 HEAD、branch、git status 概要
 *     - protected DB：只取 size + SHA-256（绝不打开/复制/迁移库内容——红线）
 *     - MX_DB_PATH 纪律：本脚本自身不连任何库；tempRoot 记录约定临时目录
 *   用法：node scripts/loop-o-baseline.cjs [--out <path>] [--json]
 *   平台：纯 node（无 bash 依赖）；探测用 spawnSync 直接调目标可执行文件，缺失 = error 捕获为 null。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const REPO = path.resolve(BASE, '..'); // 海外盲盒（base 与 docs 的父目录）

/** 安全探测：spawn 目标命令；不存在（ENOENT）→ { available:false, missing:true }。
 *  不经过 shell——探测语义跨平台一致，无 PATH 注入面。 */
function probe(bin, args, timeoutMs = 15000) {
  const r = spawnSync(bin, args, { encoding: 'utf8', timeout: timeoutMs, windowsHide: true });
  if (r.error) {
    return { available: false, missing: r.error.code === 'ENOENT', exitCode: null, evidence: String(r.error.code || r.error.message).slice(0, 120) };
  }
  const out = String(r.stdout || '') + String(r.stderr || '');
  return { available: r.status === 0, missing: false, exitCode: r.status, evidence: out.split('\n').filter(Boolean).slice(0, 3).join(' | ').slice(0, 300) };
}

function gitFacts(repoDir) {
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repoDir, encoding: 'utf8', timeout: 15000, windowsHide: true });
  const branch = spawnSync('git', ['branch', '--show-current'], { cwd: repoDir, encoding: 'utf8', timeout: 15000, windowsHide: true });
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: repoDir, encoding: 'utf8', timeout: 15000, windowsHide: true });
  const statusLines = head.error ? [] : String(status.stdout || '').trim().split('\n').filter(Boolean);
  return {
    head: head.error ? null : String(head.stdout || '').trim(),
    branch: branch.error ? null : String(branch.stdout || '').trim(),
    dirtyCount: statusLines.length,
    dirtyFiles: statusLines.map((l) => l.trim().slice(0, 120)).slice(0, 20),
  };
}

function fileSha256(p) {
  try {
    const buf = fs.readFileSync(p);
    return { sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length };
  } catch {
    return null;
  }
}

/** protected DB：只 stat + 读哈希——红线明令禁止打开内容；本函数与 validate-loop-n 同口径（指纹即哈希，不解析 SQLite） */
function protectedDbFingerprint() {
  const p = path.join(BASE, 'database', 'blindbox-mx' + '.db');
  if (!fs.existsSync(p)) return { exists: false, path: p };
  const stat = fs.statSync(p);
  const h = fileSha256(p);
  return { exists: true, path: p, size: h.size, sha256: h.sha256.toUpperCase(), accessedContent: false };
}

/** npm 版本：npm.cmd 直 spawn 在 win32 会 EINVAL（.cmd 需 shell 解析）；npm-cli.js 的 require 路径随
 *  安装布局漂移——从 node 安装目录读 npm 自身的 package.json（同发行版，版本一致、零 shell 依赖）。 */
function npmFacts() {
  const npmPkg = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'package.json');
  try {
    return { version: String(JSON.parse(fs.readFileSync(npmPkg, 'utf8')).version), source: npmPkg };
  } catch {
    return { version: null, missing: true, source: npmPkg };
  }
}

function buildBaseline() {
  const lockHash = (rel) => fileSha256(path.join(BASE, rel));
  const b = {
    generatedAt: new Date().toISOString(),
    generator: 'loop-o-baseline.cjs (O01)',
    platform: { os: os.platform(), release: os.release(), arch: os.arch(), isWindows: process.platform === 'win32' },
    node: { version: process.version, execPath: process.execPath, npm: npmFacts() },
    mxDbPathPolicy: {
      envValue: process.env.MX_DB_PATH ? 'set (not printed)' : 'unset',
      tempRoot: path.join(REPO, 'tmp', 'loop-o'),
      protectedDbTouched: false,
    },
    probes: {
      bash: probe('bash', ['--version']),
      docker: probe('docker', ['info']),
      dockerCompose: probe('docker', ['compose', 'version']),
      wsl: probe('wsl.exe', ['--status']),
      nginx: probe('nginx', ['-v']),
      git: probe('git', ['--version']),
      powershell: probe('powershell.exe', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']),
    },
    lockfileHashes: {
      api: lockHash('src/api/package-lock.json'),
      h5: lockHash('src/h5/package-lock.json'),
      admin: lockHash('src/admin/package-lock.json'),
    },
    repos: { base: gitFacts(BASE), docs: gitFacts(path.join(REPO, 'docs')) },
    protectedDb: protectedDbFingerprint(),
    baselineTests: null, // 由 O05/O28 用 run-tests.cjs 结果回填；本脚本不冒充测试数字
  };
  return b;
}

function main() {
  const argv = process.argv.slice(2);
  const get = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  const out = get('--out', path.join(REPO, 'docs', 'reports', 'LOOP-O', 'o01-baseline.json'));
  const b = buildBaseline();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(b, null, 2) + '\n');
  const hardFacts = [
    `node=${b.node.version} npm=${b.node.npm.version || 'MISSING'}`,
    `bash=${b.probes.bash.available} docker=${b.probes.docker.available} wsl=${b.probes.wsl.available} nginx=${b.probes.nginx.available}`,
    `base HEAD=${(b.repos.base.head || 'n/a').slice(0, 8)} docs HEAD=${(b.repos.docs.head || 'n/a').slice(0, 8)}`,
    `protectedDb=${b.protectedDb.exists ? 'exists sha256=' + b.protectedDb.sha256.slice(0, 12) + '…' : 'MISSING'}`,
  ];
  console.log('[o01-baseline] baseline written: ' + out);
  for (const l of hardFacts) console.log('  ' + l);
  if (argv.includes('--json')) console.log(JSON.stringify(b, null, 2));
}

if (require.main === module) main();
module.exports = { buildBaseline, probe, gitFacts, protectedDbFingerprint, fileSha256 };
