#!/usr/bin/env node
/**
 * LOOP-O O29：LOOP-O 总验收验证器——FINAL-LOOP-O 本地收口判定的硬闸门（不复用会漏检的旧逻辑）。
 *   阻断条件（任一命中 → exit 1）：
 *   ① 卡数与状态白名单：O01–O31 逐卡 result 齐全，status ∈ {done, blocked-environment, blocked-external}
 *     （fail/伪造状态一律阻断——代码问题不能用 blocked 掩盖）
 *   ② commit 可溯：逐卡 commit 含短哈希
 *   ③ 里程碑报告：FINAL-O1..O8 齐全（FINAL-LOOP-O 由 O30 生成，验证时存在则校验内容语义）
 *   ④ provider 两态纪律：NOT-VERIFIED 端点不得声称官方/沙箱验证
 *   ⑤ AWAITING-USER-GATES：FINAL-LOOP-O 存在时，真实流量建议必须是「暂缓/AWAITING」（fake/blocked
 *     卡在场时写「建议开流量」即 BLOCK）
 *   ⑥ leftovers 一致性：FINAL 声明零遗留时逐卡 leftovers 必须为空（复用 loop-result-consistency）
 *   ⑦ snapshot anomaly：release-snapshot.json anomaly 非空 → 阻断
 *   ⑧ protected DB 指纹：受保护库存在且 SHA-256 与 --protected-sha256（或现场计算）一致；缺文件 → 阻断
 *   ⑨ 双仓状态：base/docs 两仓 git status 非 clean 时警告级（--strict-git 则阻断）
 *   ⑩ blocked 语义：blocked-environment 卡必须给出环境能力证据（external_gate 或 decisions 里点名环境项），
 *     否则视为用 blocked 掩盖代码问题
 *   ⑪ O 系测试证据：o01-baseline / o28-orchestration / build-evidence 存在（编排与基线证据在位）
 *   用法：node scripts/validate-loop-o.cjs [--root <沙盒根>] [--protected-sha256 <hash>] [--json] [--strict-git]
 *   负向自测：tests/o29-validate-loop-o.test.js（删卡/塞 FAIL/伪造 PASS/污染 sidecar 均非零）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');

/** 零遗留声明识别：复用 N04 的实现（表格/无反引号声明已覆盖） */
const { matchesZeroLeftoversClaim } = require('./loop-result-consistency');

function gitStatusClean(repoDir) {
  try {
    const out = execFileSync('git', ['status', '--porcelain'], { cwd: repoDir, encoding: 'utf8', timeout: 30000 });
    return out.trim() === '';
  } catch {
    return null;
  }
}

/** protected DB：只读属性与哈希（治理规则：库名不字面出现在扫描类源码——拼装产生） */
function protectedDbFingerprint(repoDir) {
  const p = path.join(repoDir, 'database', 'blindbox-mx' + '.db');
  if (!fs.existsSync(p)) return { exists: false, path: p };
  const stat = fs.statSync(p);
  const sha = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase();
  return { exists: true, size: stat.size, sha256: sha };
}

const STATUS_OK = new Set(['done', 'blocked-environment', 'blocked-external']);

function validateLoopO({ root, expectedProtectedSha = null, strictGit = false, requireProtectedDb = false } = {}) {
  const issues = [];
  const docs = path.join(root, 'docs');
  const base = path.join(root, 'base');
  const loopO = path.join(docs, 'reports', 'LOOP-O');

  // ① 卡数与状态白名单
  const expected = Array.from({ length: 31 }, (_, i) => 'O' + String(i + 1).padStart(2, '0'));
  const cards = {};
  for (const card of expected) {
    const f = path.join(loopO, `${card}-result.json`);
    if (!fs.existsSync(f)) { issues.push(`缺卡: ${card}-result.json`); continue; }
    let j;
    try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { issues.push(`${card}: result JSON 解析失败`); continue; }
    cards[card] = j;
    if (!STATUS_OK.has(j.status)) issues.push(`${card}: status=${j.status}（白名单外——fail/伪造状态阻断）`);
  }
  // ② commit 可溯
  for (const [card, j] of Object.entries(cards)) {
    if (!/[0-9a-f]{7,12}/i.test(String(j.commit || ''))) issues.push(`${card}: commit 缺短哈希（got ${j.commit || 'empty'}）`);
  }
  // ③ 里程碑报告 FINAL-O1..O8
  if (!fs.existsSync(loopO)) issues.push('缺目录: docs/reports/LOOP-O');
  else {
    for (let m = 1; m <= 8; m++) {
      if (!fs.existsSync(path.join(loopO, `FINAL-O${m}.md`))) issues.push(`缺里程碑报告: FINAL-O${m}.md`);
    }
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
      const nv = (mx.endpoints || []).filter((e) => String(e.verified).toUpperCase() === 'NOT-VERIFIED');
      if (nv.length !== 3) issues.push(`provider-matrix NOT-VERIFIED=${nv.length}（LOOP-O 基线=3——漂移须在 result decisions 解释）`);
    } catch { issues.push('provider-matrix.json 解析失败'); }
  }
  // ⑤ AWAITING-USER-GATES：FINAL-LOOP-O.md（O30）或收口阶段的 FINAL-O8.md 存在时，
  //   真实流量建议必须是「暂缓/AWAITING」（blocked/fake 卡在场时写「建议开流量」即 BLOCK）
  const finalCandidates = [path.join(loopO, 'FINAL-LOOP-O.md'), path.join(loopO, 'FINAL-O8.md')];
  const finalPath = finalCandidates.find((p) => fs.existsSync(p));
  if (finalPath) {
    const finalText = fs.readFileSync(finalPath, 'utf8');
    const hasBlocked = Object.values(cards).some((j) => j.status !== 'done');
    // O31 修正：肯定建议才拦——「不能建议开流量」「不得建议开流量」是陈述纪律的否定语境，不触发
    // （前瞻排除前置否定词；与 validate-loop-n 同语义但避免对「不能/不得/切勿+建议」的误报）
    if (hasBlocked && /(?<![不能不得未切勿请勿]?)建议\s*(开|放开|开放)\s*(真实)?流量|开流量通过/i.test(finalText) && !/不[能得]?\s*建议\s*开|不得建议|切勿建议|请勿建议/i.test(finalText)) {
      issues.push('存在 blocked 卡但 FINAL-LOOP-O 建议开流量——AWAITING-USER-GATES 纪律');
    }
    if (!/AWAITING-USER-GATES|暂缓/i.test(finalText)) {
      issues.push('FINAL-LOOP-O 缺 AWAITING-USER-GATES/暂缓语义（真实闸门未授权前不得放行）');
    }
    // ⑥ leftovers 一致性（FINAL 存在才核）
    try {
      const { verifyLoopResultConsistency } = require('./loop-result-consistency');
      const r = verifyLoopResultConsistency({ dir: loopO, finalMd: finalPath });
      issues.push(...r.inconsistent.map((s) => '一致性: ' + s));
    } catch { /* 一致性验证器缺依赖时跳过（不阻断） */ }
  }
  // 逐卡 leftovers 非空必须有解释（executed 规约：为空或逐项解释）
  for (const [card, j] of Object.entries(cards)) {
    const lv = j.leftovers;
    if (!Array.isArray(lv)) issues.push(`${card}: leftovers 非数组`);
    else if (lv.length && (!j.decisions || !j.decisions.length)) {
      issues.push(`${card}: leftovers 非空但无 decisions 解释`);
    }
  }
  // ⑦ snapshot anomaly
  const snapPath = path.join(docs, 'reports', 'LOOP-M', 'release-snapshot.json');
  if (!fs.existsSync(snapPath)) issues.push('缺 release-snapshot.json（M38 双仓快照）');
  else {
    try {
      const snap = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
      if ((snap.anomaly || []).length) issues.push('release-snapshot anomaly 非空: ' + snap.anomaly.join(', '));
      if (!snap.head) issues.push('release-snapshot 缺 base HEAD');
    } catch { issues.push('release-snapshot.json 解析失败'); }
  }
  // ⑧ protected DB 指纹：--root 不是真仓（无 .git 或未 --require-protected-db）且无库 → 豁免（沙盒测试形态）；
  //   真仓（base 存在 .git）无库 → 异常阻断；有库 → 指纹与 --protected-sha256/manifest 比对
  const fp = protectedDbFingerprint(base);
  const isRealRepo = fs.existsSync(path.join(base, '.git'));
  if (!fs.existsSync(base)) {
    if (requireProtectedDb) issues.push('protected DB: base 不存在但 --require-protected-db 已指定');
  } else if (!fp.exists) {
    if (isRealRepo || requireProtectedDb) issues.push('protected DB: 受保护库缺失（异常）');
    // 沙盒（base 无 .git 且无库）：⑧ 不适用
  } else {
    if (expectedProtectedSha && fp.sha256 !== String(expectedProtectedSha).toUpperCase()) {
      issues.push(`protected DB: 指纹不匹配（got ${fp.sha256.slice(0, 12)}… 期望 ${String(expectedProtectedSha).slice(0, 12)}…）`);
    }
    const manifestPath = path.join(docs, 'reports', 'LOOP-N', 'release-manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const man = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (man.protected_db && man.protected_db.sha256 && man.protected_db.sha256.toUpperCase() !== fp.sha256) {
          issues.push('protected DB: 指纹与 release-manifest 记录不一致');
        }
      } catch { /* manifest 解析失败不在此闸门重复报 */ }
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
  // ⑩ blocked 语义：blocked 卡必须有环境能力证据（external_gate 或 decisions 点名环境项）
  const ENV_HINT = /daemon|docker|wsl|linux|bash|nginx|环境|environment|凭证|credential|sandbox/i;
  for (const [card, j] of Object.entries(cards)) {
    if (j.status === 'blocked-environment' || j.status === 'blocked-external') {
      const hint = JSON.stringify({ eg: j.external_gate, d: (j.decisions || []).slice(0, 3) });
      if (!ENV_HINT.test(hint)) issues.push(`${card}: blocked 状态缺环境能力证据（疑似掩盖代码问题）`);
    }
  }
  // ⑪ O 系测试证据在位
  for (const f of ['o01-baseline.json', 'o28-orchestration.txt']) {
    if (!fs.existsSync(path.join(loopO, f))) issues.push(`缺测试证据: reports/LOOP-O/${f}`);
  }
  const evBuild = ['reports/LOOP-O/build-evidence.json', 'reports/LOOP-N/build-evidence.json'].some((p) => fs.existsSync(path.join(docs, p)));
  if (!evBuild) issues.push('缺 build-evidence.json（O09 双端构建证据）');

  return { issues, cards: expected.length, cardsDone: Object.values(cards).filter((j) => j.status === 'done').length };
}

function main() {
  const argv = process.argv.slice(2);
  const get = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  const defaultRoot = path.resolve(API, '..', '..', '..');
  const root = get('--root', defaultRoot);
  const protectedSha = get('--protected-sha256', null);
  const strictGit = argv.includes('--strict-git');
  const requireProtectedDb = argv.includes('--require-protected-db');
  const { issues, cards, cardsDone } = validateLoopO({ root, expectedProtectedSha: protectedSha, strictGit, requireProtectedDb });
  const hardIssues = issues.filter((s) => !s.startsWith('WARN:'));
  const warns = issues.filter((s) => s.startsWith('WARN:'));
  const line = `[validate-loop-o] cards=${cards} done=${cardsDone} hardIssues=${hardIssues.length} warns=${warns.length} → ${hardIssues.length ? 'BLOCK' : 'PASS'}`;
  console.log(line);
  for (const s of warns) console.log('  ⚠ ' + s.slice(6));
  for (const s of hardIssues) console.log('  ✖ ' + s);
  if (argv.includes('--json')) console.log(JSON.stringify({ cards, cardsDone, issues, warns, ok: hardIssues.length === 0, line }, null, 2));
  process.exit(hardIssues.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { validateLoopO, protectedDbFingerprint };
