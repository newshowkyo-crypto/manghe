/**
 * LOOP-Q Q02：最终配置覆盖矩阵——P01 盘点 ∪ Q01 契约 → 单一矩阵，
 * 每行标注 storage / validator（env-schema kind）/ consumers / gates / panel / resolver_group。
 * validateMatrix 是负向校验（孤儿键、gate 错标），Q39 validator 复用。
 */
'use strict';

// Q14 部署代理键：契约先行豁免（Q14 消费者就位后失效）
const MATRIX_PLANED_EXEMPT = new Set(['DEPLOY_AGENT_URL', 'DEPLOY_AGENT_TOKEN']);

/** gate → 输入键白名单（外部事实源：external-gate-report GATES requires 的键面展开） */
const GATE_INPUTS = {
  G1: ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE', 'DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'DLOCAL_MOCK', 'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET'],
  G2: ['TPL_MODE', 'TPL_CARRIER', 'SKYDROPX_API_KEY', 'SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'ESTAFETA_KEY'],
  G3: ['capi', 'TRACK_MOCK'],
  G4: ['SMS_PROVIDER', 'SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM', 'SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE'],
  G5: ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'FX_URL'],
  G6: ['PUBLIC_BASE_URL', 'CORS_ORIGIN', 'TLS_CERT'],
  G7: ['agreement', 'lfpiorpi', 'aml_co', 'aml_cl', 'aml_pe'],
  G8: ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE', 'DLOCAL_SECRET', 'GENERIC_PSP_SECRET', 'MX_PSP_SECRET'],
  G9: ['PAYOUT_MODE', 'PAYOUT_PROVIDER', 'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET', 'GENERIC_PAYOUT_LABEL'],
};

/** resolver 消费者组（Q06–Q12 接线面，credential-resolver.GROUPS 对齐扩展） */
const RESOLVER_GROUPS = {
  'psp.dlocal': ['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET'],
  'psp.generic': ['GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET'],
  'payout.generic': ['GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET'],
  'sms.twilio': ['SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM'],
  'sms.aliyun': ['SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE'],
  '3pl.skydropx.oauth': ['SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET'],
  '3pl.skydropx.apikey': ['SKYDROPX_API_KEY'],
  '3pl.estafeta': ['ESTAFETA_KEY'],
  'push.vapid': ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'],
  'callbacks.shared': ['CALLBACK_SECRET'],
  'callbacks.tpl': ['TPL_CALLBACK_SECRET'],
  'psp.shared': ['MX_PSP_SECRET'],
  'internal.api': ['INTERNAL_API_KEY'],
  'fx.source': ['FX_URL'],
  'capi.settings': ['capi'],
};

/** 键 → key 组（含 routing/env/server-only 键的 null） */
function resolverGroupOf(key) {
  for (const [g, keys] of Object.entries(RESOLVER_GROUPS)) {
    if (keys.includes(key)) return g;
  }
  return null;
}

/** env-schema kind（来自 lib/env-schema buildRules 的静态展开——kind 校验面） */
function envSchemaKind(key) {
  const kinds = {
    JWT_SECRET: 'secret', MX_PSP_SECRET: 'secret', CORS_ORIGIN: 'url', PUBLIC_BASE_URL: 'url', MX_DB_PATH: 'optional',
    SMS_PROVIDER: 'enum', SMS_TWILIO_ACCOUNT_SID: 'format', SMS_TWILIO_AUTH_TOKEN: 'secret', SMS_ALIYUN_ACCESS_KEY_SECRET: 'secret',
    DLOCAL_SECRET: 'secret', DLOCAL_MOCK: 'enum', GENERIC_PSP_SECRET: 'secret', PAYOUT_MODE: 'enum', PAYOUT_PROVIDER: 'enum',
    GENERIC_PAYOUT_SECRET: 'secret', TPL_MODE: 'enum', TPL_CARRIER: 'enum',
  };
  if (kinds[key]) return kinds[key];
  const enums = { PSP_MX: 'enum', PSP_CO: 'enum', PSP_CL: 'enum', PSP_PE: 'enum' };
  if (enums[key]) return 'enum';
  if (['_URL', '_BASE_URL'].some((s) => key.endsWith(s))) return 'url';
  return null;
}

/** panel 面（P03/P13/P15 端点承载的键） */
const PANEL_KEYS = new Set(['shipping_mx', 'service_config', 'wallet_grant', 'mxpay', 'banner_ratio', 'agreement', 'lfpiorpi', 'aml_co', 'aml_cl', 'aml_pe', 'capi',
  'TLS_CERT', 'PUBLIC_BASE_URL', 'CORS_ORIGIN', 'goods.msrp_mx', 'goods.msrp_source', 'digital_code', 'recycle_rate']);

function buildCoverageMatrix() {
  const inv = require('../lib/config-inventory');
  const contract = require('../lib/q-contract').Q_CONFIG_CONTRACT;
  const storageByContract = new Map(contract.map((c) => [c.key, c.storage]));
  const visibilityByContract = new Map(contract.map((c) => [c.key, c.ui_visibility]));
  const gateByInput = {};
  for (const [gid, keys] of Object.entries(GATE_INPUTS)) {
    for (const k of keys) (gateByInput[k] = gateByInput[k] || []).push(gid);
  }
  const rows = [];
  const seen = new Set();
  for (const item of inv.CONFIG_INVENTORY) {
    const storage = storageByContract.get(item.key) || (item.sensitivity === 'secret' || item.sensitivity === 'sensitive' ? 'vault' : (item.store === 'env' ? (item.sensitivity === 'internal' ? 'server-only' : 'env') : 'env'));
    rows.push({
      key: item.key,
      domain: item.domain,
      storage,
      validator: envSchemaKind(item.key),
      consumers: item.consumers,
      gates: gateByInput[item.key] || [],
      panel: PANEL_KEYS.has(item.key) || visibilityByContract.get(item.key) === 'editable' || visibilityByContract.get(item.key) === 'masked',
      resolver_group: resolverGroupOf(item.key),
      restart_required: !!item.restart_required,
    });
    seen.add(item.key);
  }
  // Q 契约独有键（盘点之外的增量）
  for (const c of contract) {
    if (seen.has(c.key)) continue;
    rows.push({
      key: c.key, domain: 'deployment', storage: c.storage, validator: envSchemaKind(c.key),
      consumers: [], gates: gateByInput[c.key] || [],
      panel: c.ui_visibility !== 'hidden', resolver_group: resolverGroupOf(c.key), restart_required: false,
    });
  }
  return { rows, gate_inputs: GATE_INPUTS, resolver_groups: RESOLVER_GROUPS };
}

/** 负向校验：孤儿键（无出处）、gate 错标、vault 行缺 resolver_group。
 * overrides.GATE_INPUTS 与默认表合并（按 gate id 替换）——测试可注入局部覆盖。 */
function validateMatrix(matrix, overrides = {}) {
  const inv = require('../lib/config-inventory');
  const contract = require('../lib/q-contract').Q_CONFIG_CONTRACT;
  const known = new Set([...inv.CONFIG_INVENTORY.map((i) => i.key), ...contract.map((c) => c.key), ...MATRIX_PLANED_EXEMPT]);
  const gateInputs = { ...GATE_INPUTS, ...(overrides.GATE_INPUTS || {}) };
  const orphans = [];
  const wrong_gate = [];
  for (const r of matrix.rows) {
    if (!known.has(r.key)) orphans.push(r.key);
    if (r.storage === 'vault' && !r.resolver_group && !MATRIX_PLANED_EXEMPT.has(r.key)) orphans.push(r.key + '(vault resolver_group missing)');
    const declared = r.gates || [];
    for (const g of declared) {
      const inputs = gateInputs[g];
      if (!inputs || !inputs.includes(r.key)) wrong_gate.push({ key: r.key, gate: g });
    }
  }
  return { orphans, wrong_gate };
}

module.exports = { buildCoverageMatrix, validateMatrix, MATRIX_PLANED_EXEMPT, GATE_INPUTS, RESOLVER_GROUPS };
