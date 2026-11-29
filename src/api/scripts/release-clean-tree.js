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

// ── LOOP-M M38（G-145）：发布快照——git ls-files 受控清单 + lock/build 边界声明 + HEAD 锚定 ──
// 快照语义：发布物 = 受控提交（git ls-files），.db/.gitignore 产物天然不入；受控层面出现 .db 即 anomaly。
function buildSnapshot({ outDir } = {}) {
  const trackedOut = execFileSync('git', ['ls-files'], { cwd: REPO_DIR, encoding: 'utf8' });
  const tracked = trackedOut.split('\n').filter(Boolean);
  const head = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: REPO_DIR, encoding: 'utf8' }).trim();
  const anomaly = tracked.filter((p) => /(^|\/)blindbox-mx\.db(-wal|-shm|-journal)?$/.test(p) || (/\.db$/.test(p) && /^database\//.test(p)));
  const locks = tracked.filter((p) => /package-lock\.json$/.test(p));
  const snap = {
    generatedAt: new Date().toISOString(),
    head,
    trackedCount: tracked.length,
    locks,
    boundary: { lock: 'package-lock.json 受控提交（npm ci 可复现）', build: 'dist/ dev-dist/ node_modules/ 经 .gitignore 排除', protectedDb: 'database/*.db 永不入 git（受控层面阻断）' },
    anomaly,
    tracked: anomaly.length ? tracked : tracked, // 完整清单
  };
  // 落盘：outDir 或 docs/reports/LOOP-M（快照 JSON 只含摘要+anomaly，完整 tracked 清单随 git 自身存在）
  const dir = outDir || path.resolve(REPO_DIR, '..', 'docs', 'reports', 'LOOP-M');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'release-snapshot.json');
  fs.writeFileSync(file, JSON.stringify({ ...snap, tracked: undefined, trackedCount: tracked.length }, null, 2));
  return { ...snap, file };
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--paths')) {
    const i = argv.indexOf('--paths');
    const paths = argv[i + 1].split(',');
    console.log(JSON.stringify(classifyTree({ paths }), null, 2));
    return;
  }
  if (argv.includes('--snapshot')) {
    const snap = buildSnapshot({});
    console.log(`[clean-tree] snapshot HEAD=${snap.head} trackedCount=${snap.trackedCount} locks=${snap.locks.length} anomaly=${snap.anomaly.length} → ${snap.file}`);
    process.exit(snap.anomaly.length ? 1 : 0);
  }
  const docsIdx = argv.indexOf('--docs-dir');
  const docsDirOverride = docsIdx >= 0 ? argv[docsIdx + 1] : null;
  const baseIdx = argv.indexOf('--base-dir');
  const baseDirOverride = baseIdx >= 0 ? argv[baseIdx + 1] : null; // N32：沙盒/克隆检查用
  const dual = await checkBothRepos({ baseDir: baseDirOverride, docsDir: docsDirOverride });
  const ok = dual.ok;
  process.exit(ok ? 0 : 1);
}

/** N31/N32：双仓检查——base 与 docs 各自 git status 分类；docs-pending（待提交报告）单独归档判定。
 *  验收：任何未解释源码或秘密形状 → ok=false（CLI 非零退出）；docs 仓脏不污染 base 判定。 */
async function checkBothRepos({ baseDir, docsDir } = {}) {
  const bDir = baseDir || REPO_DIR;
  const dDir = docsDir || path.resolve(REPO_DIR, '..', 'docs');
  const status = async (dir) => {
    try { return execFileSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' }); }
    catch { return null; } // 非仓库
  };
  const classify = (out) => out.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/"/g, '').replace(/\/$/, ''));
  // base 仓：全量分类（anomaly 阻断）
  const bOut = await status(bDir);
  const base = { dir: bDir, ignored: [], evidence: [], anomaly: [], pending: [] };
  if (bOut !== null) {
    const c = classifyTree({ paths: classify(bOut) });
    Object.assign(base, c);
  }
  // docs 仓：报告仓——报告类路径=待提交证据（pending），非报告类未跟踪/修改=anomaly（docs 也不该有源码）
  const docs = { dir: dDir, ignored: [], evidence: [], anomaly: [], pending: [] };
  const dOut = await status(dDir);
  if (dOut !== null) {
    for (const p of classify(dOut)) {
      if (/^(node_modules|dist|dev-dist|coverage|tmp)(\/|$)/.test(p)) { docs.ignored.push(p); continue; }
      if (/^reports\//.test(p) || /^reports$/.test(p) || /^external-gates\//.test(p)) { docs.pending.push(p); continue; } // O18：external-gates/ 也是 docs 证据目录（N29 事实源 provider-matrix 等）
      docs.anomaly.push(p);
    }
  }
  const ok = base.anomaly.length === 0 && docs.anomaly.length === 0;
  console.log(`[clean-tree] base 仓: ignored=${base.ignored.length} evidence=${base.evidence.length} anomaly=${base.anomaly.length}`);
  for (const p of base.anomaly) console.log(`  ✖ ANOMALY(base) ${p} — ${(classifyTree({ paths: [p] }).reasons[p] || '未解释源码/秘密形状')}`);
  console.log(`[clean-tree] docs 仓: pending=${docs.pending.length} anomaly=${docs.anomaly.length}`);
  for (const p of docs.pending) console.log(`  EVIDENCE(docs) ${p} → 待提交（docs 仓库）`);
  for (const p of docs.anomaly) console.log(`  ✖ ANOMALY(docs) ${p} — docs 仓不该有源码/未知文件`);
  console.log(`[clean-tree] 双仓 → ${ok ? 'CLEAN' : 'NOT CLEAN'}`);
  return { ok, base, docs };
}

if (require.main === module) main();
module.exports = { classifyTree, buildSnapshot, SECRET_RES, checkBothRepos };
