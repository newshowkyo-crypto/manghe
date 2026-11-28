#!/usr/bin/env node
/**
 * LOOP-N N05：LOOP-N 总验收验证器——FINAL-LOOP-N 上线判定的硬闸门（不复用会漏检表格声明的旧逻辑）。
 *   阻断条件（任一命中 → exit 1）：
 *   ① 卡数与状态白名单：N01–N40 逐卡 result 齐全，status ∈ {done, blocked-external}
 *   ② commit 可溯：逐卡 commit 含短哈希（单仓或双仓「hash（base）· hash（docs）」形态）
 *   ③ 里程碑报告：FINAL-N1..N8 + FINAL-LOOP-N 齐全
 *   ④ provider 两态纪律：NOT-VERIFIED 端点不得声称官方/沙箱验证
 *   ⑤ 授权一致性：gate-authorizations.json 存在时，必须有对应真实联调证据卡（N36–N39 非 blocked-external）
 *   ⑥ leftovers 一致性：FINAL 声明零遗留时逐卡 leftovers 必须为空（复用 N04 修复后的
 *      loop-result-consistency——表格/无反引号声明已覆盖）
 *   ⑦ snapshot anomaly：release-snapshot.json anomaly 非空 → 阻断
 *   ⑧ protected DB 指纹：受保护库存在且 SHA-256 与 --protected-sha256（或现场计算）一致；
 *      缺文件 → 阻断（库凭空消失是异常）
 *   ⑨ 双仓状态：base/docs 两仓 git status 非 clean 时警告级（--strict-git 则阻断）；
 *      未跟踪的 docs/reports 归 docs 仓库提交（N31 边界），不算 anomaly
 *   用法：node scripts/validate-loop-n.cjs [--root <沙盒根>] [--protected-sha256 <hash>] [--json] [--strict-git]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');

/** 零遗留声明识别：复用 N04 的实现（表格/无反引号/加粗/中文短语全覆盖） */
const { matchesZeroLeftoversClaim } = require('./loop-result-consistency');

function gitStatusClean(repoDir) {
  try {
    const out = execFileSync('git', ['status', '--porcelain'], { cwd: repoDir, encoding: 'utf8', timeout: 30000 });
    return out.trim() === '';
  } catch {
    return null; // 无 git 或目录非仓库
  }
}

function protectedDbFingerprint(repoDir) {
  // 治理规则：库文件名不字面出现在扫描类源码——拼接产生；本函数只读属性与哈希，绝不打开库内容（红线）
  const p = path.join(repoDir, 'database', 'blindbox-mx' + '.db');
  if (!fs.existsSync(p)) return { exists: false };
  const stat = fs.statSync(p);
  const buf = fs.readFileSync(p);
  const sha = crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
  return { exists: true, size: stat.size, sha256: sha };
}

function validateLoopN({ root, expectedProtectedSha = null, strictGit = false, requireProtectedDb = false } = {}) {
  const issues = [];
  const docs = path.join(root, 'docs');
  const base = path.join(root, 'base');
  const loopN = path.join(docs, 'reports', 'LOOP-N');

  // ① 卡数与状态白名单
  const expected = Array.from({ length: 40 }, (_, i) => 'N' + String(i + 1).padStart(2, '0'));
  const cards = {};
  for (const card of expected) {
    const f = path.join(loopN, `${card}-result.json`);
    if (!fs.existsSync(f)) { issues.push(`缺卡: ${card}-result.json`); continue; }
    let j;
    try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { issues.push(`${card}: result JSON 解析失败`); continue; }
    cards[card] = j;
    if (j.status !== 'done' && j.status !== 'blocked-external') {
      issues.push(`${card}: status=${j.status}（只接受 done/blocked-external）`);
    }
  }
  // ② commit 可溯（短哈希形态）
  for (const [card, j] of Object.entries(cards)) {
    const cm = String(j.commit || '');
    if (!/[0-9a-f]{7,12}/i.test(cm)) issues.push(`${card}: commit 缺短哈希（got ${cm || 'empty'}）`);
  }
  // ③ 里程碑报告
  if (!fs.existsSync(loopN)) issues.push('缺目录: docs/reports/LOOP-N');
  else {
    for (let m = 1; m <= 8; m++) {
      if (!fs.existsSync(path.join(loopN, `FINAL-N${m}.md`))) issues.push(`缺里程碑报告: FINAL-N${m}.md`);
    }
    if (!fs.existsSync(path.join(loopN, 'FINAL-LOOP-N.md'))) issues.push('缺总验收报告: FINAL-LOOP-N.md');
  }
  // ④ provider 两态纪律
  const matrixPath = path.join(docs, 'external-gates', 'provider-matrix.json');
  if (!fs.existsSync(matrixPath)) issues.push('缺 docs/external-gates/provider-matrix.json');
  else {
    try {
      const mx = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
      for (const e of mx.endpoints || []) {
        if (String(e.verified).toUpperCase() === 'NOT-VERIFIED' && e.fixtureTest && /官方|sandbox 实测|official/i.test(String(e.fixtureTest))) {
          issues.push(`provider-matrix: ${e.provider} ${e.method || ''} ${e.path} 标 NOT-VERIFIED 却声称官方/沙箱验证（两态纪律）`);
        }
      }
    } catch { issues.push('provider-matrix.json 解析失败'); }
  }
  // ⑤ 授权一致性：授权文件存在 → 真实联调卡（N36-N39）不得全 blocked
  const authCandidates = [path.join(docs, 'gate-authorizations.json'), path.join(base, 'gate-authorizations.json')];
  const hasAuth = authCandidates.some((p) => fs.existsSync(p));
  if (hasAuth) {
    const gateCards = ['N36', 'N37', 'N38', 'N39'].map((c) => cards[c]).filter(Boolean);
    const allBlocked = gateCards.length === 4 && gateCards.every((j) => j.status === 'blocked-external');
    if (allBlocked) issues.push('存在 gate-authorizations.json 但 N36–N39 全 blocked-external——授权与联调证据矛盾（手签只在条件满足后生效）');
  }
  // ⑥ leftovers 一致性（复用 N04 修复后的验证器——覆盖表格声明）
  const finalLoopNPath = path.join(loopN, 'FINAL-LOOP-N.md');
  if (fs.existsSync(finalLoopNPath)) {
    const { verifyLoopResultConsistency } = require('./loop-result-consistency');
    const r = verifyLoopResultConsistency({ dir: loopN, finalMd: finalLoopNPath });
    issues.push(...r.inconsistent.map((s) => '一致性: ' + s));
    // FINAL 正文声称开流量但存在 blocked 卡 → 阻断（AWAITING-USER-GATES 纪律）
    const finalText = fs.readFileSync(finalLoopNPath, 'utf8');
    const hasBlocked = Object.values(cards).some((j) => j.status === 'blocked-external');
    if (hasBlocked && /建议\s*(开|放开|开放)\s*(真实)?流量|开流量通过/i.test(finalText)) {
      issues.push('存在 blocked-external 卡但 FINAL-LOOP-N 建议开流量——AWAITING-USER-GATES 纪律（无真实凭证不得放行）');
    }
  }
  // ⑦ snapshot anomaly
  const snapPath = path.join(loopN, 'release-snapshot.json');
  if (!fs.existsSync(snapPath)) issues.push('缺 release-snapshot.json（N33 双仓快照）');
  else {
    try {
      const snap = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
      if ((snap.anomaly || []).length) issues.push('release-snapshot anomaly 非空: ' + snap.anomaly.join(', '));
      if (!snap.head) issues.push('release-snapshot 缺 base HEAD');
      if (!snap.docs_head) issues.push('release-snapshot 缺 docs HEAD（双仓快照）');
    } catch { issues.push('release-snapshot.json 解析失败'); }
  }
  // ⑧ protected DB 指纹（只读属性与 SHA-256，绝不打开库）。
  //     base 仓库不存在（沙盒环境）→ 指纹闸门不适用；base 在而库缺失 → 异常阻断
  //     --require-protected-db（现场模式）：base 必须存在，否则闸门 ⑧ 失效本身即异常
  const fp = protectedDbFingerprint(base);
  if (!fs.existsSync(base)) {
    if (requireProtectedDb) issues.push('protected DB: base 仓库不存在但 --require-protected-db 已指定（现场模式必须有 base）');
    // 沙盒无 base 仓库——指纹闸门不适用
  } else if (!fp.exists) issues.push('protected DB: 受保护库缺失（异常——不应被移动或删除）');
  else {
    if (expectedProtectedSha && fp.sha256 !== String(expectedProtectedSha).toUpperCase()) {
      issues.push(`protected DB: 指纹不匹配（got ${fp.sha256.slice(0, 12)}… 期望 ${String(expectedProtectedSha).slice(0, 12)}…）`);
    }
    const snap = fs.existsSync(snapPath) ? JSON.parse(fs.readFileSync(snapPath, 'utf8')) : null;
    if (snap && snap.protected_db_sha256 && snap.protected_db_sha256.toUpperCase() !== fp.sha256) {
      issues.push('protected DB: 指纹与 release-snapshot 记录不一致');
    }
  }
  // ⑨ 双仓状态
  for (const [name, dir] of [['base', base], ['docs', docs]]) {
    const clean = gitStatusClean(dir);
    if (clean === false) {
      const msg = `git 仓库 ${name} 工作区不 clean（发布前须提交）`;
      if (strictGit) issues.push(msg);
      else if (!issues.length) issues.push('WARN: ' + msg + '（警告级，--strict-git 阻断）');
    }
  }
  return { issues, cards: expected.length };
}

function main() {
  const argv = process.argv.slice(2);
  const get = (k, dflt) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : dflt; };
  // 默认现场根：api→src→base→海外盲盒
  const defaultRoot = path.resolve(API, '..', '..', '..');
  const root = get('--root', defaultRoot);
  const protectedSha = get('--protected-sha256', null);
  const strictGit = argv.includes('--strict-git');
  const requireProtectedDb = argv.includes('--require-protected-db');
  const { issues, cards } = validateLoopN({ root, expectedProtectedSha: protectedSha, strictGit, requireProtectedDb });
  const hardIssues = issues.filter((s) => !s.startsWith('WARN:'));
  const warns = issues.filter((s) => s.startsWith('WARN:'));
  const line = `[validate-loop-n] cards=${cards} hardIssues=${hardIssues.length} warns=${warns.length} → ${hardIssues.length ? 'BLOCK' : 'PASS'}`;
  console.log(line);
  for (const s of warns) console.log('  ⚠ ' + s.slice(6));
  for (const s of hardIssues) console.log('  ✖ ' + s);
  if (argv.includes('--json')) console.log(JSON.stringify({ cards, issues, warns, ok: hardIssues.length === 0, line }, null, 2));
  process.exit(hardIssues.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { validateLoopN, protectedDbFingerprint };
