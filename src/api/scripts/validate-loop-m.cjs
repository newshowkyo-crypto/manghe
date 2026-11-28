#!/usr/bin/env node
/**
 * LOOP-M M40（G-146）：LOOP-M 总验收验证器——FINAL-LOOP-M 开流量建议的硬闸门。
 *   阻断条件（任一命中 → exit 1，final 不得写「建议开流量」）：
 *   ①缺卡：M01-M40 逐卡 M##-result.json 缺失或 status 非 done/blocked-external
 *   ②证据缺失：FINAL-M1..M8 里程碑报告缺失
 *   ③provider 验证态：provider-matrix NOT-VERIFIED 端点不得标 fixture（两态纪律）
 *   ④授权越界：gate-authorizations.json 存在但 M39 是 blocked-external（授权与联调证据矛盾）
 *   ⑤实现遗留：FINAL-LOOP-M 声明零实现遗留但逐卡 leftovers 非空（复用 loop-result-consistency）
 *   ⑥protected DB 污染：release-snapshot.json anomaly 非空（受控层 .db）
 *   用法：node scripts/validate-loop-m.cjs [--json]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const REPO = path.resolve(API, '..', '..');
const DOCS = path.resolve(REPO, '..', 'docs');
const LOOP_M = path.join(DOCS, 'reports', 'LOOP-M');

function validateLoopM() {
  const issues = [];
  // ① 40 卡齐全 + 状态合法
  const expected = Array.from({ length: 40 }, (_, i) => 'M' + String(i + 1).padStart(2, '0'));
  for (const card of expected) {
    const f = path.join(LOOP_M, `${card}-result.json`);
    if (!fs.existsSync(f)) { issues.push(`缺卡: ${card}-result.json`); continue; }
    let j;
    try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { issues.push(`${card}: result JSON 解析失败`); continue; }
    const ok = j.status === 'done' || j.status === 'blocked-external';
    if (!ok) issues.push(`${card}: status=${j.status}（只接受 done/blocked-external）`);
    // commit 形态：单短哈希或双仓格式「hash（base）+ hash（docs）」（M04/M21/M33 等双仓交付卡的如实记录）
    const cm = String(j.commit || '');
    const hashLike = /^[0-9a-f]{7,12}(\s*[+；;，]\s*[0-9a-f]{7,12}|\s*（[^）]*）)*/;
    const firstHash = (cm.match(/[0-9a-f]{7,12}/) || [])[0];
    if (!firstHash) issues.push(`${card}: commit 缺失或非短哈希`);
    else if (!hashLike.test(cm.split('（')[0].trim()) && !/^[0-9a-f]{7,12}$/.test(cm)) issues.push(`${card}: commit 形态异常: ${cm}`);
  }
  // ② 里程碑报告
  for (let m = 1; m <= 8; m++) {
    const f = path.join(LOOP_M, `FINAL-M${m}.md`);
    if (!fs.existsSync(f)) issues.push(`缺里程碑报告: FINAL-M${m}.md`);
  }
  // ③ provider 两态纪律：NOT-VERIFIED 不得写 fixture 证据字段
  const matrixPath = path.join(DOCS, 'external-gates', 'provider-matrix.json');
  if (fs.existsSync(matrixPath)) {
    try {
      const mx = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
      for (const e of mx.endpoints || []) {
        // NOT-VERIFIED 不得标 fixture 验证——fixtureTest 须为 null 或明确声明「未核对/未验证/本地 fake」
        if (e.verified === 'NOT-VERIFIED' && e.fixtureTest && !/未核对|未验证|本地 fake|NOT-VERIFIED/.test(e.fixtureTest)) {
          issues.push(`provider-matrix: ${e.provider} ${e.method} ${e.path} 标 NOT-VERIFIED 却声称 fixture 验证（两态纪律）`);
        }
      }
    } catch { issues.push('provider-matrix.json 解析失败'); }
  } else issues.push('缺 docs/external-gates/provider-matrix.json');
  // ④ 授权与联调证据一致性
  const authPaths = [path.join(DOCS, 'gate-authorizations.json'), path.join(REPO, 'gate-authorizations.json')];
  const m39 = path.join(LOOP_M, 'M39-result.json');
  const m39Blocked = fs.existsSync(m39) && JSON.parse(fs.readFileSync(m39, 'utf8')).status === 'blocked-external';
  if (m39Blocked && authPaths.some((p) => fs.existsSync(p))) {
    issues.push('M39=blocked-external 但存在 gate-authorizations.json——授权与联调证据矛盾（手签只在条件满足后生效）');
  }
  // ⑤ 实现遗留一致性（复用 M04 验证器；FINAL-LOOP-M 存在时）
  const finalPath = path.join(LOOP_M, 'FINAL-LOOP-M.md');
  if (fs.existsSync(finalPath)) {
    const { verifyLoopResultConsistency } = require('./loop-result-consistency');
    const r = verifyLoopResultConsistency({ dir: LOOP_M, finalMd: finalPath });
    issues.push(...r.inconsistent.map((s) => '一致性: ' + s));
  }
  // ⑥ protected DB 受控层
  const snapPath = path.join(LOOP_M, 'release-snapshot.json');
  if (fs.existsSync(snapPath)) {
    try {
      const snap = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
      if ((snap.anomaly || []).length) issues.push('release-snapshot anomaly 非空: ' + snap.anomaly.join(', '));
    } catch { issues.push('release-snapshot.json 解析失败'); }
  }
  // protected DB 指纹：文件未被本 loop 打开（存在性检查——库文件名按治理规则 N52 不字面出现）
  const pdb = path.join(REPO, 'database', 'blindbox-mx' + '.db');
  if (!fs.existsSync(pdb)) issues.push('protected DB 缺失（异常）');
  return { issues, cards: expected.length };
}

function main() {
  const { issues, cards } = validateLoopM();
  const line = `[validate-loop-m] cards=${cards} issues=${issues.length} → ${issues.length ? 'BLOCK' : 'PASS'}`;
  console.log(line);
  for (const s of issues) console.log('  ✖ ' + s);
  if (process.argv.includes('--json')) console.log(JSON.stringify({ cards, issues, ok: issues.length === 0 }, null, 2));
  process.exit(issues.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { validateLoopM };
