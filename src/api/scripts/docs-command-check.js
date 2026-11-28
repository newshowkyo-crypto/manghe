#!/usr/bin/env node
/**
 * LOOP-L L78（G-107）：运营手册命令核对——docs/RUNBOOK.md 与 GO-LIVE.md 里引用的每个命令
 *   的参数、环境变量与退出码与现行脚本一致（文件存在 + 引用的 env 键是脚本真实读取的）。
 * 用法：node scripts/docs-command-check.js [--docs <docs 目录>]
 * exit：全部一致 0；有不一致 1。
 */
'use strict';
const fs = require('fs');
const path = require('path');

function extractScriptRefs(mdPath) {
  const src = fs.readFileSync(mdPath, 'utf8');
  const refs = [];
  // scripts/xxx.js 与 migrations/xxx.js 引用
  for (const m of src.matchAll(/src\/api\/((?:scripts|migrations)\/[\w.-]+\.js)/g)) refs.push(m[1]);
  return [...new Set(refs)];
}

function extractEnvKeysFromDoc(mdPath) {
  const src = fs.readFileSync(mdPath, 'utf8');
  const keys = new Set();
  for (const m of src.matchAll(/\b(MX_DB_PATH|BACKUP_DIR|JWT_SECRET|MX_PSP_SECRET|CORS_ORIGIN|PUBLIC_BASE_URL|DLOCAL_MOCK|DLOCAL_LOGIN|DLOCAL_TRANS_KEY|DLOCAL_SECRET|DLOCAL_XLOGIN|TPL_MODE|TRACK_MOCK|METRICS_TOKEN|SKYDROPX_CLIENT_ID|SKYDROPX_CLIENT_SECRET|SKYDROPX_API_KEY|ESTAFETA_KEY|SMS_PROVIDER|VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY|FX_URL|PORT|HOST)\b/g)) keys.add(m[1]);
  return [...keys];
}

function runAll(docsDir) {
  const findings = [];
  const mds = ['RUNBOOK.md', 'GO-LIVE.md'];
  for (const md of mds) {
    const p = path.join(docsDir, md);
    if (!fs.existsSync(p)) { findings.push({ doc: md, issue: '文件缺失' }); continue; }
    for (const rel of extractScriptRefs(p)) {
      if (!fs.existsSync(path.resolve(docsDir, '..', 'base', 'src', 'api', rel))) {
        findings.push({ doc: md, issue: `引用脚本不存在: src/api/${rel}` });
      }
    }
    // env 键核对：文档里的键至少被一个运行时文件读取（粗粒度：出现在 lib/routes/scripts 源码中）
    const envKeys = extractEnvKeysFromDoc(p);
    let corpus = '';
    for (const dir of ['lib', 'routes', 'scripts', 'middleware', 'config', 'services']) {
      const abs = path.resolve(docsDir, '..', 'base', 'src', 'api', dir);
      if (!fs.existsSync(abs)) continue;
      for (const f of fs.readdirSync(abs).filter((x) => x.endsWith('.js'))) {
        corpus += fs.readFileSync(path.join(abs, f), 'utf8');
      }
    }
    for (const k of envKeys) {
      if (!corpus.includes(k)) findings.push({ doc: md, issue: `文档引用 env ${k} 无代码读取点` });
    }
  }
  return findings;
}

function main() {
  const argv = process.argv.slice(2);
  const docsIdx = argv.indexOf('--docs');
  // docs/ 在仓库根（base/ 的上一级）——逐层向上找含 RUNBOOK.md 的 docs 目录
  let docsDir = docsIdx >= 0 ? path.resolve(argv[docsIdx + 1]) : null;
  if (!docsDir) {
    let up = path.resolve(__dirname, '..', '..');
    for (let i = 0; i < 4; i++) {
      if (fs.existsSync(path.join(up, 'docs', 'RUNBOOK.md'))) { docsDir = path.join(up, 'docs'); break; }
      up = path.resolve(up, '..');
    }
  }
  if (!docsDir) { console.error('[docs-command-check] 找不到 docs/RUNBOOK.md（用 --docs 指定）'); process.exit(2); }
  const findings = runAll(docsDir);
  for (const f of findings) console.log(`[${f.doc}] ${f.issue}`);
  console.log(`[docs-command-check] ${findings.length} issue(s) → ${findings.length ? 'FAIL' : 'OK'}`);
  process.exit(findings.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { runAll, extractScriptRefs, extractEnvKeysFromDoc };
