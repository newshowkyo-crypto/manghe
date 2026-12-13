/**
 * LOOP-P P21：后台 readiness/dashboard 聚合——与命令行同一事实源。
 *
 * summary/checks：直接委托 scripts/readiness-core.runChecks（CLI 三入口同款判定，零复制）。
 * gates：委托 scripts/external-gate-report.checkPrerequisites（M35 三态合成：PENDING/READY/AUTHORIZED
 * ——AUTHORIZED 只可能来自用户手签 gate-authorizations.json）。
 * 输出无敏感值（只含状态与稳定 reason 码）。
 * 后台响应面纪律（G-61：后台消息运营人员也看）：checks 只透出 id/status/稳定 reason 码，
 * gates 只透出 id/state/blockedBy/next——不透传 readiness-core/external-gate-report 的中文
 * 显示名（name 留在 CLI 输出，面板由前端按 id 映射西语标签）。
 */
'use strict';

function dashboardSummary(db, env, opts = {}) {
  const core = require('../scripts/readiness-core');
  const gateMod = require('../scripts/external-gate-report');
  const e = require('./service-modes').effectiveEnv(db, env || process.env);
  const run = core.runChecks({ env: e, db });
  const checks = run.checks.map((c) => ({ id: c.id, status: c.status, reasons: c.reasons || [] }));
  // gate 三态合成（与 external-gate-report --dry-run 同实现；authFile 不注入 = 无授权 → 全 PENDING/READY）
  let gates = [];
  try {
    const auth = opts.authFile ? gateMod.report(opts.authFile, { env: e, evidence: opts.evidence || {} }).rows || [] : null;
    if (auth) {
      gates = auth;
    } else {
      const { rows } = gateMod.checkPrerequisites({}, { env: e, evidence: opts.evidence || {} });
      gates = rows;
    }
  } catch (err) {
    gates = gateMod.GATES.map((g) => ({ id: g.id, state: 'PENDING', blockedBy: ['error: ' + err.message.slice(0, 60)] }));
  }
  // gates 同纪律：只透出 id/state/next；blockedBy 原文（CLI 中文诊断）不下发——面板只看状态，
  // 具体缺什么由 config_center 各分组端点的西语 missing 清单承载。
  const gatesClean = gates.map((g) => ({ id: g.id, state: g.state, blocked: Array.isArray(g.blockedBy) ? g.blockedBy.length : 0, next: g.next || null }));
  const counts = {
    ok: checks.filter((c) => c.status === 'ok').length,
    gate: checks.filter((c) => c.status === 'gate').length,
    fail: checks.filter((c) => c.status === 'fail').length,
    gates_pending: gatesClean.filter((g) => g.state === 'PENDING').length,
    gates_ready: gatesClean.filter((g) => g.state === 'READY').length,
    gates_authorized: gatesClean.filter((g) => g.state === 'AUTHORIZED').length,
  };
  return {
    summary: run.summary,
    checks,
    gates: gatesClean,
    counts,
    generated_at: new Date().toISOString(),
    source: 'readiness-core.runChecks + external-gate-report.checkPrerequisites (misma fuente que CLI)',
  };
}

module.exports = { dashboardSummary };
