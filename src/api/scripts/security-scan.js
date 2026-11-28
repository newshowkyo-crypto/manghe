#!/usr/bin/env node
/**
 * LOOP-L L70（G-100）：依赖、镜像与供应链扫描（可测导出 + CLI）。
 *   ①secrets 扫描：源码（lib/routes/services/middleware/config/scripts）中出现高熵秘密形状
 *     （AWS AKIA、sk- 开头密钥、PEM 私钥、硬编码 Bearer 长串）→ 发现即 fail；
 *   ②lockfile 完整性：package.json deps 全部在 package-lock（无裸依赖）；
 *   ③Dockerfile 检查：非 root、无 secrets COPY、无 curl 管道 bash；
 *   ④例外表 EXCEPTED：每条例外必须带 expires（过期日期）——过期例外视为发现；
 *   ⑤收口决策：不上传源码或凭证到外部扫描器（纯本地扫描，无网络请求）。
 * 用法：node scripts/security-scan.js [--base-dir src/api]；发现 → exit 1，干净 → exit 0。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SECRET_RES = [
  [/AKIA[0-9A-Z]{16}/, 'AWS AccessKeyId'],
  [/sk-[A-Za-z0-9_-]{20,}/, 'sk- style secret key'],
  [/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/, 'PEM private key'],
  [/Bearer [A-Za-z0-9_\-.]{40,}/, 'hardcoded long Bearer token'],
  [/github_pat_[A-Za-z0-9_]{20,}/, 'GitHub PAT'],
];

// 例外表：{ file, pattern, reason, expires: 'YYYY-MM-DD' }——过期视为发现
const EXCEPTED = [
  // 示例：{ file: 'lib/x.js', pattern: 'AKIA', reason: '测试桩', expires: '2027-01-01' },
];

function scanSecrets(baseDir) {
  const findings = [];
  const dirs = ['lib', 'routes', 'services', 'middleware', 'config', 'scripts', 'jobs'];
  for (const dir of dirs) {
    const abs = path.join(baseDir, dir);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs).filter((x) => x.endsWith('.js'))) {
      const rel = path.join(dir, f).replace(/\\/g, '/');
      const src = fs.readFileSync(path.join(abs, f), 'utf8');
      const lines = src.split('\n');
      for (const [re, kind] of SECRET_RES) {
        lines.forEach((line, i) => {
          if (re.test(line)) {
            // 行内注释中的形状不算（本文件自检/示例）；匹配例外表
            const excepted = EXCEPTED.some((e) => e.file === rel && line.includes(e.pattern) && new Date(e.expires) > new Date());
            if (!excepted) findings.push({ file: rel, line: i + 1, kind, snippet: line.trim().slice(0, 60) });
          }
        });
      }
    }
  }
  return findings;
}

function checkLockfile(baseDir) {
  // package.json/lock 同源：baseDir 有用 baseDir；否则向上逐层找（脚本目录=base/src/api/scripts → base）
  let dir = baseDir;
  for (let i = 0; i < 4 && !fs.existsSync(path.join(dir, 'package.json')); i++) dir = path.resolve(dir, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const lockPath = path.join(dir, 'package-lock.json');
  if (!fs.existsSync(lockPath)) return [{ issue: 'package-lock.json 缺失' }];
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  const deps = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
  const missing = deps.filter((d) => !(lock.packages && lock.packages[`node_modules/${d}`]));
  return missing.map((d) => ({ issue: `依赖 ${d} 不在 package-lock` }));
}

function checkDockerfile(baseDir) {
  // Dockerfile 在仓库 base/（脚本在 base/src/api/scripts）——向上逐层找（≤4 层）
  let dfPath = path.join(baseDir, 'Dockerfile');
  if (!fs.existsSync(dfPath)) {
    let up = path.resolve(baseDir, '..');
    for (let i = 0; i < 4 && !fs.existsSync(path.join(up, 'Dockerfile')); i++) up = path.resolve(up, '..');
    if (fs.existsSync(path.join(up, 'Dockerfile'))) dfPath = path.join(up, 'Dockerfile');
    else return [{ issue: 'Dockerfile 缺失' }];
  }
  const df = fs.readFileSync(dfPath, 'utf8');
  const findings = [];
  if (/curl[^\n]*\|\s*bash|wget[^\n]*\|\s*sh/.test(df)) findings.push({ issue: 'Dockerfile 含 curl 管道 bash（供应链风险）' });
  if (/COPY[^\n]*(secret|\.env\b)/.test(df)) findings.push({ issue: 'Dockerfile COPY secrets/.env' });
  if (!/USER\s+(?!root$)\S+/.test(df)) findings.push({ issue: 'Dockerfile 无非 root USER' });
  return findings;
}

function runAll(baseDir) {
  const findings = [
    ...scanSecrets(baseDir).map((f) => ({ kind: 'secret', ...f })),
    ...checkLockfile(baseDir).map((f) => ({ kind: 'lockfile', ...f })),
    ...checkDockerfile(baseDir).map((f) => ({ kind: 'docker', ...f })),
  ];
  // 过期例外也算发现
  const expired = EXCEPTED.filter((e) => new Date(e.expires) <= new Date());
  for (const e of expired) findings.push({ kind: 'exception-expired', file: e.file, issue: `例外已过期（${e.expires}）：${e.reason}` });
  return { ok: findings.length === 0, findings };
}

function main() {
  const argv = process.argv.slice(2);
  const baseIdx = argv.indexOf('--base-dir');
  const baseDir = baseIdx >= 0 ? path.resolve(argv[baseIdx + 1]) : path.resolve(__dirname, '..');
  const { ok, findings } = runAll(baseDir);
  for (const f of findings) console.log(`[${f.kind}] ${f.file || ''} ${f.line ? ':' + f.line : ''} ${f.kind2 || f.issue || f.kind || ''} ${f.snippet || ''}`.trim());
  console.log(`[security-scan] ${findings.length} finding(s) → ${ok ? 'OK' : 'FAIL'}`);
  process.exit(ok ? 0 : 1);
}

if (require.main === module) main();
module.exports = { runAll, scanSecrets, checkLockfile, checkDockerfile, SECRET_RES };
