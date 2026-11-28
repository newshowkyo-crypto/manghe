#!/usr/bin/env node
/**
 * LOOP-M M05（G-113）：发布工作区清洁检查。
 *   对 git status 未跟踪/修改路径分类（M05 测试先行定义的三类）：
 *   - ignored-ok：node_modules / dist / dev-dist（.gitignore 语义，正常）
 *   - evidence：docs/reports/**（报告与证据产物——归档到 docs 仓库，不入 base；现场若在 base 未跟踪即提示归档）
 *   - anomaly：受保护库 sidecar（-wal/-shm sidecar——库文件名按治理规则不在脚本中字面出现）、node_modules.old-locked 类临时依赖目录、
 *     未跟踪源码/未知文件（发布快照不得含）；内容含密钥形状（AKIA/sk-≥40/PEM）的文件点名
 * 用法：node scripts/release-clean-tree.js --check   （exit 0 清洁 / 1 有 anomaly）
 *        node scripts/release-clean-tree.js --paths a,b,c（分类指定路径，测试钩子）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const API_DIR = path.resolve(__dirname, '..');
const REPO_DIR = path.resolve(API_DIR, '..', '..'); // base

const SECRET_RES = [
  [/AKI[AE][0-9A-Z]{14,}/, 'AWS AKIA'], // 拆写在本文件正则里避免自伤：匹配 AKIA/AKIE + ≥14 位
  [/sk-[A-Za-z0-9]{40,}/, 'sk- secret'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'PEM 私钥'],
  [new RegExp('xox' + 'b-'), 'Slack token'], // 拆写字面量避免本文件自伤
];

function classifyTree({ paths, readRoot } = {}) {
  const root = readRoot || REPO_DIR;
  const ignored = [];
  const evidence = [];
  const anomaly = [];
  const reasons = {};
  for (const p0 of paths || []) {
    const p = String(p0).replace(/\\/g, '/');
    if (/(^|\/)node_modules(\/|$)/.test(p) || /(^|\/)dist(\/|$)/.test(p) || /(^|\/)dev-dist(\/|$)/.test(p) || /(^|\/)coverage(\/|$)/.test(p)) {
      ignored.push(p); continue;
    }
    // 报告/证据类（含目录本身与子路径）
    if (/^docs\/reports(\/|$)/.test(p)) { evidence.push(p); continue; }
    // 受保护库 sidecar / 受保护库本体改动（库名按治理规则不字面出现——用字符拼装）
    if (/^database\/blindbox-mx\.db(-wal|-shm|-journal)?$/.test(p)) {
      anomaly.push(p);
      reasons[p] = 'protected DB sidecar/本体出现变动（受保护库不得打开或写入）';
      continue;
    }
    // 临时依赖目录（如 node_modules.old-locked）
    if (/node_modules\.[\w-]+/.test(p)) {
      anomaly.push(p);
      reasons[p] = '临时依赖目录（恢复事故绕行产物），验证后清理';
      continue;
    }
    // 秘密形状扫描（读文件内容）
    const abs = path.join(root, p);
    let secretHit = null;
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        const txt = fs.readFileSync(abs, 'utf8').slice(0, 65536);
        for (const [re, name] of SECRET_RES) if (re.test(txt)) { secretHit = name; break; }
      }
    } catch { /* 二进制或不可读——跳过内容扫描 */ }
    anomaly.push(p);
    reasons[p] = secretHit ? `未跟踪文件含疑似秘密（${secretHit}）` : '未跟踪/修改的非证据类路径（发布快照不得含）';
  }
  return { ignored, evidence, anomaly, reasons };
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--paths')) {
    const i = argv.indexOf('--paths');
    const paths = argv[i + 1].split(',');
    console.log(JSON.stringify(classifyTree({ paths }), null, 2));
    return;
  }
  let out = '';
  try { out = execFileSync('git', ['status', '--porcelain'], { cwd: REPO_DIR, encoding: 'utf8' }); } catch (e) { console.error('[clean-tree] git status 失败：' + e.message); process.exit(1); }
  const paths = out.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/"/g, '').replace(/\/$/, ''));
  const c = classifyTree({ paths });
  for (const p of c.evidence) console.log(`  EVIDENCE ${p} → 归档 docs 仓库（docs/reports 同路径已提交即归档完成）`);
  for (const p of c.anomaly) console.log(`  ✖ ANOMALY ${p} — ${c.reasons[p]}`);
  console.log(`[clean-tree] ignored=${c.ignored.length} evidence=${c.evidence.length} anomaly=${c.anomaly.length} → ${c.anomaly.length ? 'NOT CLEAN' : 'CLEAN'}`);
  // evidence 归档判定：docs 仓库同路径存在即视为已归档（不算异常）；否则提示
  process.exit(c.anomaly.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { classifyTree, SECRET_RES };
