/**
 * LOOP-L L54（G-89）：商业 readiness 单一真相。
 * 三个入口（commercial-readiness / preflight-check / prod-startup-check）共用的检查核心：
 *   - runChecks({ env, db }) → { summary: 'ok'|'fail', checks: [{ id, name, status: ok|gate|fail, reasons }] }
 *   - 稳定 reason code：ERR_ENV_MISSING:<KEY> / ERR_ENV_FORMAT:<KEY> / ERR_MOCK_IN_PROD / ERR_AML_PROVISIONAL / …
 *   - 收口决策：pending external gate（真实凭证待填/合规定值待复核）报为 status='gate'，不计 fail——
 *     「缺用户输入」不等于「实现失败」；本机应过项（local）缺失才是 fail。
 * 三脚本只做壳：取 db/env → runChecks → 按各自输出形态打印/写报告（不再各持第二份判定逻辑）。
 */
'use strict';

// 本机应过项（local）：缺失/错误 = 实现或部署失败 → fail
// 用户待填项（credential）：真实凭证/合规定值 → 未配 = gate（待用户），乱配（格式错）= fail
const CREDENTIAL_KEYS = [
  'SMS_PROVIDER', 'SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE',
  'DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET',
  'SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'SKYDROPX_API_KEY', 'ESTAFETA_KEY',
  'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'FX_URL',
];

function has(env, k) { const v = env[k]; return v !== undefined && String(v).trim() !== ''; }

/**
 * 模拟通道检查（与 lib/prod-startup-check.checkMockChannels 同判据，但返回稳定 code）
 */
function mockReasons(env) {
  const reasons = [];
  if (String(env.NODE_ENV) === 'production') {
    if (String(env.TRACK_MOCK) !== 'false') reasons.push('ERR_MOCK_IN_PROD:TRACK_MOCK');
    if (String(env.DLOCAL_MOCK) !== 'off') reasons.push('ERR_MOCK_IN_PROD:DLOCAL_MOCK');
    if (String(env.MX_PSP_MOCK) !== 'false') reasons.push('ERR_MOCK_IN_PROD:MX_PSP_MOCK');
    if (String(env.TPL_MODE) === 'mock') reasons.push('ERR_MOCK_IN_PROD:TPL_MODE');
  }
  return reasons;
}

/**
 * 核心检查。返回 { summary, checks }；不打印、不写文件、不 process.exit。
 * @param {{ env: object, db: SQLite }} env 环境变量对象（注入可测），db 库连接
 */
function runChecks({ env, db }) {
  const e = env || process.env;
  const isProd = String(e.NODE_ENV) === 'production';
  const checks = [];
  const add = (id, name, status, reasons) => checks.push({ id, name, status, reasons: reasons || [] });

  // 1. 密钥与基础配置（local——生产必配）
  const baseReasons = [];
  if (!has(e, 'JWT_SECRET') || String(e.JWT_SECRET).length < 16) baseReasons.push('ERR_ENV_MISSING:JWT_SECRET');
  if (!has(e, 'MX_PSP_SECRET') || String(e.MX_PSP_SECRET) === 'dev-mx-psp-secret' || String(e.MX_PSP_SECRET).length < 32) baseReasons.push('ERR_ENV_MISSING:MX_PSP_SECRET');
  if (!has(e, 'CORS_ORIGIN')) baseReasons.push('ERR_ENV_MISSING:CORS_ORIGIN');
  if (!has(e, 'PUBLIC_BASE_URL') || !/^https?:\/\//.test(String(e.PUBLIC_BASE_URL))) baseReasons.push('ERR_ENV_FORMAT:PUBLIC_BASE_URL');
  add('secrets', '密钥与基础配置', baseReasons.length ? 'fail' : 'ok', baseReasons);

  // 2. 模拟通道（生产必须全关）
  const mock = mockReasons(e);
  add('mock', '模拟通道关闭（生产）', mock.length ? 'fail' : 'ok', mock);

  // 3. 收款 Provider（按路由：dlocal 需四件套+DLOCAL_MOCK=off；generic 需三件套；无 dLocal/generic 的国不要求）
  try {
    const choice = require('../config/providers');
    const bad = [];
    for (const cc of ['MX', 'CO', 'CL', 'PE']) {
      const ch = choice.resolveProviderChoice(cc);
      if (ch === 'dlocal') {
        for (const k of ['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET']) if (!has(e, k)) bad.push('ERR_ENV_MISSING:' + k);
        if (String(e.DLOCAL_MOCK) !== 'off') bad.push('ERR_MOCK_IN_PROD:DLOCAL_MOCK');
      } else if (ch === 'generic') {
        for (const k of ['GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET']) if (!has(e, k)) bad.push('ERR_ENV_MISSING:' + k);
      }
      // mock 选择在 mock 检查里已覆盖生产场景；非生产留 gate 由脚本层自由呈现
    }
    add('psp', '收款 Provider 凭证（按路由）', bad.length ? 'fail' : 'ok', bad);
  } catch (err) { add('psp', '收款 Provider', 'fail', ['ERR_PSP_CHECK:' + err.message]); }

  // 3.5 出金 Provider（M13 独立检查项，与 psp/3pl 平级）：
  //   显式 PAYOUT_MODE=real → GENERIC_PAYOUT_* 三件套缺一 fail（稳定码 ERR_ENV_MISSING:<KEY>）；
  //   显式 PAYOUT_MODE=mock（生产）→ ERR_MOCK_IN_PROD:PAYOUT_MODE；
  //   未配置 → 与其他通道缺省语义一致（不算 mock-in-prod fail；真实出金闸门在 external gate G9）。
  {
    const payoutMode = String(e.PAYOUT_MODE || '');
    const reasons = [];
    if (payoutMode === 'real') {
      for (const k of ['GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET']) if (!has(e, k)) reasons.push('ERR_ENV_MISSING:' + k);
    } else if (payoutMode === 'mock' && isProd) {
      reasons.push('ERR_MOCK_IN_PROD:PAYOUT_MODE');
    }
    add('payout', '出金 Provider 凭证（PAYOUT_MODE=' + (payoutMode || 'unset') + '）', reasons.length ? 'fail' : 'ok', reasons);
  }

  // 4. 3PL（按 TPL_MODE 取键；mock 不要求凭证）
  {
    const knownMode = e.TPL_MODE === 'skydropx' || e.TPL_MODE === 'estafeta' || e.TPL_MODE === 'mock';
    if (e.TPL_MODE && !knownMode) {
      // O14：未知模式不再静默当 mock——TPL_MODE 非法值显式报格式错（防错拼模式时凭证面全跳过的假 ok）
      add('3pl', '物流 Provider 凭证（TPL_MODE=' + String(e.TPL_MODE) + '）', 'fail', ['ERR_ENV_FORMAT:TPL_MODE']);
    } else {
      const tplMode = e.TPL_MODE === 'skydropx' ? 'skydropx' : (e.TPL_MODE === 'estafeta' ? 'estafeta' : 'mock');
      const reasons = [];
      // O14：skydropx 分支对齐运行时 ready() 判据（services/3pl/skydropx.js——OAuth 二件或 API_KEY 任一）；
      // 旧实现只查 OAuth 二件，只配 API_KEY 的部署被 readiness 假报缺凭证（运行时其实 ready）
      if (tplMode === 'skydropx') {
        const oauthOk = has(e, 'SKYDROPX_CLIENT_ID') && has(e, 'SKYDROPX_CLIENT_SECRET');
        const apiKeyOk = has(e, 'SKYDROPX_API_KEY');
        if (!oauthOk && !apiKeyOk) reasons.push('ERR_ENV_MISSING:SKYDROPX_CLIENT_*/SKYDROPX_API_KEY');
      } else if (tplMode === 'estafeta') { if (!has(e, 'ESTAFETA_KEY')) reasons.push('ERR_ENV_MISSING:ESTAFETA_KEY'); }
      else if (isProd) reasons.push('ERR_MOCK_IN_PROD:TPL_MODE');
      add('3pl', '物流 Provider 凭证（TPL_MODE=' + tplMode + '）', reasons.length ? 'fail' : 'ok', reasons);
    }
  }

  // 5. 数据外发（CAPI 配置态 + 汇率源）——凭证未配 = gate（用户待填）
  {
    let capiMock = true;
    try {
      const s = JSON.parse((db.prepare("SELECT value FROM track_settings WHERE key = 'capi'").get() || { value: '{}' }).value);
      capiMock = !!s.track_mock;
    } catch { /* 缺表 */ }
    const reasons = [];
    if (!has(e, 'FX_URL')) reasons.push('ERR_ENV_MISSING:FX_URL');
    if (isProd && capiMock) reasons.push('ERR_MOCK_IN_PROD:track_mock');
    add('outbound', '数据外发（CAPI/汇率源）', reasons.length ? (reasons.every((r) => r.includes('FX_URL')) ? 'gate' : 'fail') : 'ok', reasons);
  }

  // 6. AML 阈值（provisional=true = 合规定值待复核 → gate，不计 fail——收口决策）
  {
    const provisional = [];
    try {
      for (const cc of ['CO', 'CL', 'PE']) {
        const r = db.prepare("SELECT value FROM track_settings WHERE key = ?").get('aml_' + cc.toLowerCase());
        if (!r || (JSON.parse(r.value).provisional !== false)) provisional.push(cc);
      }
    } catch { /* 缺表 */ }
    add('aml', 'AML 阈值合规定稿（CO/CL/PE）', provisional.length ? 'gate' : 'ok', provisional.map((c) => 'ERR_AML_PROVISIONAL:' + c));
  }

  // 7. 法律协议（agreement 表 approved 态——L46 语义）
  {
    const reasons = [];
    try {
      const cnt = db.prepare("SELECT COUNT(*) c FROM agreement WHERE status = 1 AND (legal_status = 'approved' OR legal_status IS NULL)").get().c;
      if (!cnt) reasons.push('ERR_LEGAL_NO_APPROVED');
      const pending = db.prepare("SELECT COUNT(*) c FROM agreement WHERE legal_status = 'pending_legal'").get().c;
      if (pending) reasons.push('ERR_LEGAL_PENDING:' + pending);
    } catch (err) { reasons.push('ERR_LEGAL_CHECK:' + err.message); }
    add('legal', '法律协议（approved 态可下发）', reasons.length ? 'fail' : 'ok', reasons);
  }

  const failed = checks.filter((c) => c.status === 'fail');
  return { summary: failed.length ? 'fail' : 'ok', checks };
}

/** 汇总行（三入口共用打印形状） */
function summarize(result) {
  const n = result.checks.length;
  const ok = result.checks.filter((c) => c.status === 'ok').length;
  const gates = result.checks.filter((c) => c.status === 'gate').length;
  return `[readiness] ${ok}/${n} ok, ${gates} gate, ${n - ok - gates} fail → ${result.summary.toUpperCase()}`;
}

module.exports = { runChecks, summarize, mockReasons, CREDENTIAL_KEYS };
