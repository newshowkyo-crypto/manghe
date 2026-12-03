#!/usr/bin/env node
/**
 * LOOP-L L79（G-108）：用户真实联调闸门包——external-gate-report。
 *   汇总全部 external gates（真实凭证/真实小额支付/短信/物流/FX/推送/CAPI/域名/法务）为逐项授权表；
 *   每个闸门解锁条件 = 输入校验（L77 validate）+ sandbox 通过（L25/L39 沙箱）+ 用户明确授权（gate-authorizations.json 用户手签）；
 *   --dry-run：只生成 pending 清单与小额联调计划，不执行真实动作（收口决策：真实动作由用户后续触发）。
 * 用法：node scripts/external-gate-report.js --dry-run [--auth <gate-authorizations.json>]
 */
'use strict';
const fs = require('fs');
const path = require('path');

// 闸门总表：{ id, name, unlock 条件链, rollback }
const GATES = [
  { id: 'G1', name: 'dLocal 真实收款（MX/CO/CL/PE）', requires: ['validate:DLOCAL_*', 'sandbox:payments'], auth: true, rollback: '回退 DLOCAL_MOCK=on + 停收款入口（feature flag）' },
  { id: 'G2', name: 'Skydropx/Estafeta 真实物流', requires: ['validate:TPL_MODE', 'validate:SKYDROPX_*|ESTAFETA_KEY', 'sandbox:shipping'], auth: true, rollback: '回退 TPL_MODE=mock + 停发货入口' },
  { id: 'G3', name: 'Meta/TikTok CAPI 真实回传', requires: ['validate:capi token', 'mock-check:track_mock=false'], auth: true, rollback: '回退 track_mock=true（事件只落日志）' },
  { id: 'G4', name: 'SMS 真实短信（验证码登录）', requires: ['validate:SMS_*'], auth: true, rollback: '回退 SMS_PROVIDER=mock' },
  { id: 'G5', name: '推送 VAPID + FX_URL 真实源', requires: ['validate:VAPID_*|FX_URL'], auth: true, rollback: 'FX 缺省 mock 参考值（不入定价链）' },
  { id: 'G6', name: '生产域名 + TLS + CORS/PUBLIC_BASE_URL', requires: ['validate:CORS_ORIGIN|PUBLIC_BASE_URL', 'cert:>=14 days'], auth: true, rollback: 'DNS 切回维护页' },
  { id: 'G7', name: '法务确认 + AML 阈值合规定值', requires: ['legal:approved', 'aml:provisional=false'], auth: true, rollback: 'legal_status=pending_legal（协议不可读）+ AML provisional=true' },
  { id: 'G8', name: '真实小额支付联调（首个真实订单）', requires: ['G1', 'amount:<=200 MXN'], auth: true, rollback: '全额退款 + 回退 G1' },
  // M36（G-143）：真实出金独立闸门——出金是真金流出的第二个资金面，与收款联调（G8）互不连带。
  // requires 条件组语义：PAYOUT_MODE=real ⇒ 三件套（BASE_URL/API_KEY/SECRET）逐键必查（与 M13 readiness 同判）
  { id: 'G9', name: '真实出金联调（SPEI 首笔打款）', requires: ['payout-real-kit', 'sandbox:payout', 'amount:<=200 MXN'], auth: true, rollback: '冻结出金队列 + 已打款项人工追回 + 回退 PAYOUT_MODE=mock' },
];

function readAuthorizations(p) {
  if (!p || !fs.existsSync(p)) return {};
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return {}; }
}

// ── LOOP-N N36：授权文件 schema 校验（G-142 配套——手签文件本身也要结构合法）──
// 形态：{ generatedAt, operator, contact, gates: { G#: { approved, at, amount_limit_mxn, valid_until } } }
// 纪律：G8/G9 金额上限 ≤200 MXN；gate 白名单 G1-G9；gate 条目必须结构化对象（手写 true 不收）。
function validateAuthorizations(auth) {
  const issues = [];
  if (!auth || typeof auth !== 'object') return ['授权文件不是对象'];
  for (const k of ['generatedAt', 'operator', 'contact']) {
    if (!auth[k] || String(auth[k]).trim().length < 2) issues.push(`${k} 缺失或过短（操作者可追溯性）`);
    else if (k === 'generatedAt' && isNaN(Date.parse(auth[k]))) issues.push('generatedAt 非 ISO 时间');
  }
  const gates = auth.gates || {};
  const GATE_IDS = new Set(['G1','G2','G3','G4','G5','G6','G7','G8','G9']);
  for (const [gid, g] of Object.entries(gates)) {
    if (!GATE_IDS.has(gid)) { issues.push(`gate 白名单外: ${gid}（G1-G9）`); continue; }
    if (!g || typeof g !== 'object' || Array.isArray(g)) { issues.push(`${gid} 授权条目必须是结构化对象（手写 true 不是授权）`); continue; }
    if (g.approved !== true) issues.push(`${gid} approved 必须显式 true`);
    if (!g.at || isNaN(Date.parse(g.at))) issues.push(`${gid} 缺 at（授权时间）`);
    if (!g.valid_until || isNaN(Date.parse(g.valid_until))) issues.push(`${gid} 缺 valid_until（时间窗）`);
    else if (Date.parse(g.valid_until) < Date.now()) issues.push(`${gid} valid_until 已过期（时间窗外授权无效）`);
    if (gid === 'G8' || gid === 'G9') {
      const lim = g.amount_limit_mxn;
      if (typeof lim !== 'number' || !Number.isFinite(lim)) issues.push(`${gid} amount_limit_mxn 必须是数字（真实小额联调上限）`);
      else if (lim > 200) issues.push(`${gid} amount_limit_mxn=${lim} 超过 200 MXN 上限`);
    }
  }
  return issues;
}

function report(authFile, opts = {}) {
  const auth = readAuthorizations(authFile);
  // M35：report 集成三态（默认 env=process.env、无外部证据——CLI 场景授权文件不能绕过缺前置）
  const { rows: checked } = checkPrerequisites(auth, { env: opts.env || process.env, evidence: opts.evidence || {} });
  const rows = checked.map((c) => ({
    id: c.id, name: c.name, requires: c.requires, rollback: c.rollback,
    state: c.state,
    blockedBy: c.blockedBy,
    next: c.state === 'AUTHORIZED' ? '可执行真实动作（责任在授权人）'
      : c.state === 'READY' ? '前置齐备——待用户授权（gate-authorizations.json）'
      : `前置未满足，授权不生效（缺：${c.blockedBy.join('；')}）`,
  }));
  const plan = [
    '小额联调计划（G8 解锁后）：',
    '  1. MX 真实收款 1 笔 ≤200 MXN → 确认回调 paid + 对账一致',
    '  2. 全额退款该笔 → 确认 refund 落账',
    '  3. Skydropx 真实面单 1 单 → 确认 label_url + 轨迹拉取',
    '  4. 每步截图+单号入 evidence；任一步失败立即 rollback（见闸门 rollback 列）',
    '小额出金计划（G9 解锁后）：',
    '  1. 出金申请 1 笔 ≤200 MXN（SPEI，测试 CLABE）→ payout_events accepted→processing',
    '  2. 确认 provider 回执 + 银行到账（或原路退回）→ 对账恒等式（冻结/退回恰一次）',
    '  3. 任一步失败 → 立即冻结出金队列（rollback），证据+单号入 docs/reports',
  ];
  return { rows, plan };
}

// ── LOOP-M M35（G-142）→ LOOP-N N20 增强一一手签只在条件满足后生效 ──
// 前置判定（静态可判部分，真实动作仍归 --dry-run 报告边界之外）：
//   validate:<KEY 正则>   → N20：不只查非空——取 validate-go-live-inputs 的实际形状结果
//     （ENV_ITEMS 的 shape 校验器；CHANGE_ME/尖括号/格式错/长度不足 → PENDING 并点名键+原因）；
//     '|' = 或（形态组二选一）；X_* 通配须至少 1 键且全形状合规；
//   sandbox:<name>        → 需外部证据：opts.evidence['sandbox:payments']===true 才通过（沙箱实测单据）
//   mock-check/cert/legal/aml:* → 同上，外部证据映射放行
//   G#                    → 依赖闸门必须先 AUTHORIZED（递归，seen 防环）
//   amount:*              → 静态 ok（计划文本已固化 ≤200 MXN）

// N20：形状校验器索引（key → shape(v)）——与 validate-go-live-inputs 单一事实源同步
const ENV_SHAPES = (() => {
  let items = [];
  try { items = require('./validate-go-live-inputs').ENV_ITEMS || []; } catch { /* 依赖缺失时退回兜底 */ }
  return Object.fromEntries(items.map((i) => [i.key, i.shape]));
})();

// 形状判定：显式配了校验器的键走 shape；未配的键退回「非空且非占位符」兜底（CHANGE_ME/尖括号/xxx+/${}）
function shapeOk(key, value) {
  const v = String(value == null ? '' : value).trim();
  if (!v) return { ok: false, reason: '(空)' };
  if (ENV_SHAPES[key]) return ENV_SHAPES[key](v) ? { ok: true } : { ok: false, reason: '(形状不合规——validate-go-live-inputs 校验器)' };
  if (/^(CHANGE_ME|PLACEHOLDER|xxx+|<[^>]*>|\$\{[^}]+\})$/i.test(v)) return { ok: false, reason: '(占位符)' };
  return { ok: true };
}

function evalRequires(g, authMap, env, evidence, seen) {
  const blockedBy = [];
  for (const req of g.requires) {
    if (req.startsWith('validate:')) {
      const pat = req.slice('validate:'.length);
      const missing = [];
      const ok = pat.split('|').some((grp) => {
        const keys = /^[A-Z][A-Z0-9_]+$/.test(grp) ? [grp]
          : grp.endsWith('*') ? Object.keys(env).filter((k) => k.startsWith(grp.slice(0, -1)) && !/_?(PROVIDER|MODE)$/.test(k))
          : [];
        if (!keys.length) { missing.push('validate:' + grp + '(无匹配键)'); return false; }
        for (const k of keys) {
          const s = shapeOk(k, env[k]);
          if (!s.ok) { missing.push('validate:' + k + s.reason); return false; }
        }
        return true;
      });
      // 或组：任一组满足即前置满足；全部失败时把每组的失败原因并报（O14：只报 missing[0] 会吞掉
      // 第二分支的具体失败——如 SKYDROPX_* 无匹配键掩盖了 ESTAFETA_KEY 形状错误，用户看不到错在哪）
      if (!ok) blockedBy.push(missing.join('; '));
    } else if (/^G\d+$/.test(req)) {
      const dep = GATES.find((x) => x.id === req);
      const depGranted = authMap[req] === true || authMap[req] === 'approved';
      const st = dep ? evalRequires(dep, authMap, env, evidence, [...seen, g.id]) : { state: 'PENDING', blockedBy: ['unknown:' + req] };
      if (!(depGranted && st.state === 'READY')) blockedBy.push(req + '(未 AUTHORIZED)');
    }
    // 外部证据类：sandbox/mock-check/cert/legal/aml——由 opts.evidence 映射放行（真实联调时用户提供单据）
    else if (/^(sandbox|mock-check|cert|legal|aml):/.test(req)) {
      if (evidence[req] !== true) blockedBy.push(req + '(待外部证据)');
    }
    // payout-real-kit（M36/G-143）：PAYOUT_MODE=real ⇒ GENERIC_PAYOUT 三件套逐键必查（与 M13 readiness 同判）；
    // PAYOUT_MODE 非 real（mock/未配）时不拦（gate 归 external——真实联调时才要求 real）
    else if (req === 'payout-real-kit') {
      if (String(env.PAYOUT_MODE || '').trim() === 'real') {
        const kit = ['GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET'];
        // N20：kit 逐键形状判定（不只查非空——占位符/格式错也拦）
        for (const k of kit) {
          const s = shapeOk(k, env[k]);
          if (!s.ok) blockedBy.push('validate:' + k + s.reason + '(PAYOUT_MODE=real 必填)');
        }
      } else if (!String(env.PAYOUT_MODE || '').trim()) {
        blockedBy.push('validate:PAYOUT_MODE(未配置——真实出金需 PAYOUT_MODE=real)');
      }
    }
    // amount:* → 静态 ok（计划 ≤200 MXN 已固化），不拦
  }
  // seen 防环：正常表无环，防御性保留
  if (seen.filter((s) => s === g.id).length > 1) blockedBy.push('cycle:' + g.id);
  return { state: blockedBy.length ? 'PENDING' : 'READY', blockedBy };
}

function checkPrerequisites(authMap, { env, evidence } = {}) {
  const e = env || process.env;
  const ev = evidence || {};
  const rows = GATES.map((g) => {
    const granted = authMap[g.id] === true || authMap[g.id] === 'approved';
    const { state: prereqState, blockedBy } = evalRequires(g, authMap || {}, e, ev, [g.id]);
    // 三态（G-142）：PENDING=前置缺（授权在场也被拦——手签只在条件满足后生效）；
    // READY=前置齐未授权；AUTHORIZED=前置齐且手签。
    const state = prereqState === 'PENDING' ? 'PENDING' : (granted ? 'AUTHORIZED' : 'READY');
    return { id: g.id, name: g.name, requires: g.requires, rollback: g.rollback, granted, prereqState, blockedBy, state };
  });
  return { rows };
}

function main() {
  const argv = process.argv.slice(2);
  const dry = argv.includes('--dry-run');
  const authIdx = argv.indexOf('--auth');
  const authFile = authIdx >= 0 ? path.resolve(argv[authIdx + 1]) : null;
  if (!dry) { console.error('[external-gate-report] 需要 --dry-run（本脚本只出报告，不执行真实动作——收口决策）'); process.exit(2); }
  const { rows, plan } = report(authFile);
  console.log('[external-gate-report] 闸门授权表（--dry-run：只出报告不执行真实动作）');
  for (const r of rows) console.log(`  ${r.state.padEnd(10)} ${r.id} ${r.name} | ${r.next}`);
  console.log(plan.join('\n'));
  const count = (s) => rows.filter((r) => r.state === s).length;
  const evPath = process.env.EXTERNAL_GATE_OUT || path.resolve(__dirname, '..', '..', '..', '..', 'docs', 'reports', 'LOOP-L', 'external-gates.txt'); // 默认 docs 契约（L79(c) 断言）；R19：环境变量可指 temp 避免测试运行污染 docs 工作区
  console.log(`[external-gate-report] ${rows.length} gates: AUTHORIZED=${count('AUTHORIZED')} READY=${count('READY')} PENDING=${count('PENDING')} → 证据归 ${evPath}`);
  console.log('[external-gate-report] 手签只在条件满足后生效：授权文件不能绕过缺前置（G-142）');
  const dir = path.dirname(evPath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(evPath,
    `# external gates ${new Date().toISOString()}（--dry-run 报告；真实动作由用户触发）\n` +
    `# 解锁链强制化（M35/G-142）：手签只在条件满足后生效——授权文件不能绕过缺前置\n` +
    rows.map((r) => `${r.state} ${r.id} ${r.name} — requires: ${r.requires.join(', ')} — rollback: ${r.rollback}` +
      (r.blockedBy && r.blockedBy.length ? ` — 缺: ${r.blockedBy.join('；')}` : '')).join('\n') + '\n' + plan.join('\n') + '\n');
  process.exit(0);
}

if (require.main === module) main();
module.exports = { GATES, report, checkPrerequisites, evalRequires, shapeOk, validateAuthorizations };
