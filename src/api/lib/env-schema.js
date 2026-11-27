/**
 * LOOP-L L18：统一 env schema——启动期配置自检的单一判定源。
 *
 * 用途：prod-startup-check 第 1 项与 readiness（L24/L46/L54）共用；测试直接调 validateEnv(env)。
 * 输出：{ items, comboIssues, hasErrors }
 *   items: 每个受检键 { key, present, formatOk, kind, diagnostic? }
 *     kind: 'secret'（≥16 或按各自阈值）| 'url'（http(s) 绝对地址）| 'enum'（合法取值集）| 'format'（专用形状）| 'optional'
 *     diagnostic: ERR_ENV_MISSING:<KEY> 或 ERR_ENV_FORMAT:<KEY> —— 稳定可 grep
 *   comboIssues: 跨键组合问题 { diagnostic } —— ERR_ENV_COMBO:<FAMILY>[:<KEY>]
 *     - MOCK_IN_PROD：生产环境任一通道 mock
 *     - DLOCAL:<KEY>：PSP_* 启用 dLocal 且 DLOCAL_MOCK=off 时缺 DLOCAL_ 凭证
 *     - GENERIC:<KEY>：PSP_* 启用 generic 时缺 GENERIC_PSP_*
 * 输出不含任何密钥值（只含键名与状态布尔）。
 */

const URL_RE = /^https?:\/\/[^\s]+$/i;

/** 受检键定义：key → { kind, required(env), check?(v) } */
function buildRules(env) {
  const isProd = env.NODE_ENV === 'production';
  const smsProvider = env.SMS_PROVIDER || '';
  const pspKeys = ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE'];
  return [
    { key: 'JWT_SECRET', kind: 'secret', required: true, min: 16 },
    { key: 'MX_PSP_SECRET', kind: 'secret', required: true, min: 32 },
    { key: 'CORS_ORIGIN', kind: 'url', required: true },
    { key: 'PUBLIC_BASE_URL', kind: 'url', required: true },
    { key: 'MX_DB_PATH', kind: 'optional', required: true }, // 非空即可（存在性由启动检查管）
    { key: 'SMS_PROVIDER', kind: 'enum', required: true, values: ['twilio', 'aliyun', 'mock'] },
  ]
    .concat(
      smsProvider === 'twilio' ? [
        { key: 'SMS_TWILIO_ACCOUNT_SID', kind: 'format', required: true, re: /^AC[a-z0-9]{32}$/i },
        { key: 'SMS_TWILIO_AUTH_TOKEN', kind: 'secret', required: true, min: 32 },
        { key: 'SMS_TWILIO_FROM', kind: 'optional', required: true },
      ] : [],
      smsProvider === 'aliyun' ? [
        { key: 'SMS_ALIYUN_ACCESS_KEY_ID', kind: 'optional', required: true },
        { key: 'SMS_ALIYUN_ACCESS_KEY_SECRET', kind: 'secret', required: true, min: 24 },
        { key: 'SMS_ALIYUN_SIGN_NAME', kind: 'optional', required: true },
        { key: 'SMS_ALIYUN_TEMPLATE_CODE', kind: 'optional', required: true },
      ] : [],
    )
    .concat(pspKeys.map((k) => ({ key: k, kind: 'enum', required: false, values: ['generic', 'dlocal', 'mock'] })))
    .concat([
      { key: 'GENERIC_PSP_BASE_URL', kind: 'url', required: false },
      { key: 'GENERIC_PSP_API_KEY', kind: 'optional', required: false },
      { key: 'GENERIC_PSP_SECRET', kind: 'secret', required: false, min: 32 },
      { key: 'DLOCAL_LOGIN', kind: 'optional', required: false },
      { key: 'DLOCAL_TRANS_KEY', kind: 'optional', required: false },
      { key: 'DLOCAL_SECRET', kind: 'secret', required: false, min: 32 },
      { key: 'DLOCAL_MOCK', kind: 'enum', required: false, values: ['on', 'off'] },
      { key: 'PAYOUT_MODE', kind: 'enum', required: false, values: ['real', 'mock'] },
      { key: 'PAYOUT_PROVIDER', kind: 'enum', required: false, values: ['generic', 'mock'] },
      { key: 'GENERIC_PAYOUT_BASE_URL', kind: 'url', required: false },
      { key: 'GENERIC_PAYOUT_API_KEY', kind: 'optional', required: false },
      { key: 'GENERIC_PAYOUT_SECRET', kind: 'secret', required: false, min: 32 },
      { key: 'TPL_MODE', kind: 'enum', required: false, values: ['mock', 'estafeta', 'skydropx'] },
      { key: 'TPL_CARRIER', kind: 'enum', required: false, values: ['estafeta', 'skydropx', 'dhl', 'fedex'] },
      { key: 'SKYDROPX_API_KEY', kind: 'optional', required: false },
      { key: 'ESTAFETA_KEY', kind: 'optional', required: false },
    ]);
}

function checkFormat(item, env) {
  const v = env[item.key];
  if (v === undefined || v === '') return true; // missing 由 present 覆盖
  switch (item.kind) {
    case 'secret':
      return typeof v === 'string' && v.length >= (item.min || 16) && !['your-jwt-secret-here', 'default-secret-change-this', 'change-this', 'changeme'].includes(v.toLowerCase());
    case 'url':
      return URL_RE.test(String(v));
    case 'enum':
      return (item.values || []).includes(String(v));
    case 'format':
      return item.re ? item.re.test(String(v)) : true;
    default:
      return true;
  }
}

function validateEnv(env) {
  const rules = buildRules(env);
  const items = rules.map((rule) => {
    const present = env[rule.key] !== undefined && env[rule.key] !== '';
    const requiredMissing = rule.required && !present;
    const formatOk = present ? checkFormat(rule, env) : true;
    const out = { key: rule.key, present, formatOk, kind: rule.kind };
    if (requiredMissing) out.diagnostic = `ERR_ENV_MISSING:${rule.key}`;
    else if (present && !formatOk) out.diagnostic = `ERR_ENV_FORMAT:${rule.key}`;
    return out;
  });
  const hasErrors = items.some((i) => i.diagnostic);
  const isProd = env.NODE_ENV === 'production';
  const comboIssues = [];
  // 组合 1：生产下任一通道 mock
  if (isProd) {
    const mockHits = [];
    for (const k of ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE']) {
      if ((env[k] || '') === 'mock') mockHits.push(k);
    }
    if ((env.SMS_PROVIDER || '') === 'mock') mockHits.push('SMS_PROVIDER');
    if ((env.TPL_MODE || '') === 'mock') mockHits.push('TPL_MODE');
    if ((env.PAYOUT_MODE || '') === 'mock') mockHits.push('PAYOUT_MODE');
    if (mockHits.length) comboIssues.push({ diagnostic: 'ERR_ENV_COMBO:MOCK_IN_PROD:' + mockHits.join(',') });
  }
  // 组合 2：dLocal 启用且 MOCK off → 凭证三件套
  const dlocalOn = ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE'].some((k) => (env[k] || '') === 'dlocal');
  if (dlocalOn && (env.DLOCAL_MOCK || '') !== 'on') {
    for (const k of ['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET']) {
      if (!env[k]) comboIssues.push({ diagnostic: `ERR_ENV_COMBO:DLOCAL:${k}` });
    }
  }
  // 组合 3：generic 启用 → GENERIC_PSP_ 三件套
  const genericOn = ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE'].some((k) => (env[k] || '') === 'generic');
  if (genericOn) {
    for (const k of ['GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET']) {
      if (!env[k]) comboIssues.push({ diagnostic: `ERR_ENV_COMBO:GENERIC:${k}` });
    }
  }
  // 组合 4：TPL_MODE 非 mock → 对应 key
  const tpl = env.TPL_MODE || '';
  if (tpl === 'skydropx' && !env.SKYDROPX_API_KEY) comboIssues.push({ diagnostic: 'ERR_ENV_COMBO:TPL:SKYDROPX_API_KEY' });
  if (tpl === 'estafeta' && !env.ESTAFETA_KEY) comboIssues.push({ diagnostic: 'ERR_ENV_COMBO:TPL:ESTAFETA_KEY' });
  // 组合 5：PAYOUT_MODE=real → GENERIC_PAYOUT_ 三件套
  if ((env.PAYOUT_MODE || '') === 'real') {
    for (const k of ['GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET']) {
      if (!env[k]) comboIssues.push({ diagnostic: `ERR_ENV_COMBO:PAYOUT:${k}` });
    }
  }
  return { items, comboIssues, hasErrors: hasErrors || comboIssues.length > 0 };
}

module.exports = { validateEnv };
