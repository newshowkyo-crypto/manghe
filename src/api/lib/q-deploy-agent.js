/**
 * LOOP-Q Q14：部署代理与安装包——受控 deployment agent 协议。
 *
 * 计划（createDeployPlan）：步骤清单 + 每步指纹 + 整体 plan_hash（同输入稳定）。
 * 审批（signPlan）：HMAC(CONFIG_ENCRYPTION_KEY 派生) 签名计划哈希 + 审批人 + 时间——
 *   未签名计划 agent 拒绝执行。
 * 执行（executeWithAgent）：agentUrl 缺失 → blocked（如实 pending，不伪造 executed）；
 *   有 agent 时逐步执行、回读输出、失败即停；rollback 模式逆序回滚。
 * 手动面（bundleForManual）：无代理环境生成未执行安装包（executed 恒 false）。
 * agent 密钥不进普通表单（Q01 契约 server-only）。
 */
'use strict';
const crypto = require('crypto');

function planHash(target, steps) {
  return crypto.createHash('sha256').update(JSON.stringify({ target, steps })).digest('hex');
}

function createDeployPlan({ target, steps, note }) {
  const clean = (steps || []).map((s, i) => ({
    n: s.n || i + 1,
    cmd: String(s.cmd || ''),
    fingerprint: crypto.createHash('sha256').update(String(s.n || i + 1) + '|' + String(s.cmd || '')).digest('hex').slice(0, 16),
    status: 'pending',
    result: null,
  }));
  return {
    target: String(target || ''),
    steps: clean,
    note: note || null,
    plan_hash: planHash(String(target || ''), clean),
    created_at: null, // 执行时由 agent 记录（计划本身保持确定性）
    executed: false,
    state: 'pending',
  };
}

/** 审批签名：HMAC(master key 派生, plan_hash|approver)——CONFIG_ENCRYPTION_KEY 缺失时拒绝（不落默认密钥） */
function signPlan(plan, { approver, at }) {
  const key = process.env.CONFIG_ENCRYPTION_KEY;
  if (!key || typeof key !== 'string' || key.trim() === '') {
    const e = new Error('ERR_PLAN_SIGN_NO_KEY: CONFIG_ENCRYPTION_KEY no está definida; no se puede firmar el plan de despliegue');
    e.code = 'ERR_PLAN_SIGN_NO_KEY';
    throw e;
  }
  const mac = crypto.createHmac('sha256', key).update(plan.plan_hash + '|' + String(approver || '')).digest('hex');
  return { ...plan, signature: mac, approved_by: String(approver || ''), approved_at: at || new Date().toISOString() };
}

function verifyPlanSignature(plan) {
  if (!plan || !plan.signature || !plan.approved_by) return false;
  const key = process.env.CONFIG_ENCRYPTION_KEY;
  if (!key) return false;
  const mac = crypto.createHmac('sha256', key).update(plan.plan_hash + '|' + String(plan.approved_by)).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(plan.signature));
}

/**
 * 经 agent 执行（或回滚）。无 agentUrl → { executed:false, state:'blocked' }（如实）。
 * agentExecutor 是 agent 适配器（生产=HTTP 调部署代理；测试=stub）——本模块只管协议纪律。
 */
function executeWithAgent(db, plan, { agentUrl, agentExecutor, rollback } = {}) {
  if (!agentUrl) {
    return { executed: false, state: 'blocked', reason: 'deployment agent no configurado (pending: genere el paquete manual)', steps: plan.steps };
  }
  if (!verifyPlanSignature(plan)) {
    return { executed: false, state: 'blocked', reason: 'plan sin firma de aprobación (signature) — el agente rechaza ejecutar', steps: plan.steps };
  }
  const steps = plan.steps.map((s) => ({ ...s }));
  const ordered = rollback ? [...steps].reverse() : steps;
  let executed = true;
  for (const s of ordered) {
    const r = agentExecutor(s, { rollback });
    s.result = { output: String(r.output || ''), ok: !!r.ok };
    s.status = r.ok ? (rollback ? 'rolled_back' : 'done') : 'failed';
    if (!r.ok) { executed = false; break; }
  }
  return {
    executed,
    mode: rollback ? 'rollback' : 'apply',
    state: executed ? (rollback ? 'rolled_back' : 'done') : 'blocked',
    plan_hash: plan.plan_hash,
    approved_by: plan.approved_by,
    target: plan.target,
    steps,
  };
}

/** 手动安装包：无代理环境的完整命令清单（executed 恒 false——执行属部署层） */
function bundleForManual(plan) {
  return {
    target: plan.target,
    plan_hash: plan.plan_hash,
    steps: plan.steps.map((s) => ({ n: s.n, cmd: s.cmd, fingerprint: s.fingerprint })),
    executed: false,
    note: 'El paquete es una lista de verificación; la ejecución pertenece a la capa de despliegue con el plan_hash como punto de control',
  };
}

module.exports = { createDeployPlan, signPlan, verifyPlanSignature, executeWithAgent, bundleForManual };
