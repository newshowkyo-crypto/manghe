/**
 * LOOP-P P21：后台 readiness/dashboard 聚合——与命令行同一事实源。
 *
 * summary/checks：直接委托 scripts/readiness-core.runChecks（CLI 三入口同款判定，零复制）。
 * gates：委托 scripts/external-gate-report.checkPrerequisites（M35 三态合成：PENDING/READY/AUTHORIZED
 * ——AUTHORIZED 只可能来自用户手签 gate-authorizations.json）。
 * config_center：复用 P03 centerIndex 的盘点状态（config-inventory + config-model）。
 * 输出无敏感值（只含状态与稳定 reason 码）。
 */
'use strict';

function dashboardSummary(db, env, opts = {}) {
  const core = require('../scripts/readiness-core');
  const gateMod = require('../scripts/external-gate-report');
  const e = env || process.env;
  const run = core.runChecks({ env: e, db });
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
    gates = gateMod.GATES.map((g) => ({ id: g.id, name: g.name, state: 'PENDING', blockedBy: ['error en gate-report: ' + err.message.slice(0, 60)] }));
  }
  const counts = {
    ok: run.checks.filter((c) => c.status === 'ok').length,
    gate: run.checks.filter((c) => c.status === 'gate').length,
    fail: run.checks.filter((c) => c.status === 'fail').length,
    gates_pending: gates.filter((g) => g.state === 'PENDING').length,
    gates_ready: gates.filter((g) => g.state === 'READY').length,
    gates_authorized: gates.filter((g) => g.state === 'AUTHORIZED').length,
  };
  return {
    summary: run.summary,
    checks: run.checks,
    gates,
    counts,
    generated_at: new Date().toISOString(),
    source: 'readiness-core.runChecks + external-gate-report.checkPrerequisites (misma fuente que CLI)',
  };
}

module.exports = { dashboardSummary };
