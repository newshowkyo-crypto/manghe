/**
 * LOOP-P P09：provider 配置中心——分组 schema、条件字段、格式校验与本地 dry-run。
 *
 * 五个 provider 分组（P01 盘点对齐；真实凭证一律 vault 存储，env 只作 resolver 兜底）：
 *   psp.dlocal      dLocal 收款（三件套 + MOCK 开关）
 *   psp.generic     D0 自有通道（三件套）
 *   payout.generic  出金通道（三件套）
 *   tpl.skydropx    物流 Skydropx（OAuth 二件 或 API_KEY——O14 或组判据）
 *   tpl.estafeta    物流 Estafeta（单键）
 *
 * groupState：按 env 的路由开关（PSP_<CC>/PAYOUT_MODE/TPL_MODE）判定组是否 active，
 * 缺失凭证列表（vault/env 双源对账），mock 态标注。dryRunGroup：本地形状检查（present +
 * format），绝不发真实网络请求（真实联调属于 G1–G9 闸门，P22 只做显式触发的 fake/dry-run）。
 */
'use strict';

const resolver = require('./credential-resolver');

/** 键定义：key/label/sensitivity/format（url|enum:..|min:N|ac|可选） */
const senderKeys = ['NAME', 'PHONE', 'STREET', 'CITY', 'STATE', 'ZIP', 'DISTRICT', 'EMAIL', 'COMPANY', 'REFERENCE'].map(suffix => ({
  key: 'SHIP_FROM_' + suffix, label: suffix, sensitivity: 'internal', required: false,
}));
const callbackKey = { key: 'TPL_CALLBACK_SECRET', label: '物流回调签名密钥', sensitivity: 'secret', format: 'min:32', required: false };
const PROVIDER_GROUPS = {
  'psp.dlocal': {
    label: 'dLocal — cobros MX/CO/CL/PE',
    conditionEnv: 'PSP_<CC>',
    activeWhen: (env) => ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE'].some((k) => (env[k] || '') === 'dlocal'),
    mockKey: 'DLOCAL_MOCK',
    keys: [
      { key: 'PSP_MX', label: 'PSP México', sensitivity: 'public', format: 'enum:dlocal,generic,mock', required: false, routing: true },
      { key: 'PSP_CO', label: 'PSP Colombia', sensitivity: 'public', format: 'enum:dlocal,generic,mock', required: false, routing: true },
      { key: 'PSP_CL', label: 'PSP Chile', sensitivity: 'public', format: 'enum:dlocal,generic,mock', required: false, routing: true },
      { key: 'PSP_PE', label: 'PSP Perú', sensitivity: 'public', format: 'enum:dlocal,generic,mock', required: false, routing: true },
      { key: 'DLOCAL_MOCK', label: 'DLOCAL_MOCK (on|off)', sensitivity: 'public', format: 'enum:on,off', required: false },
      { key: 'DLOCAL_SANDBOX', label: 'DLOCAL_SANDBOX (on = sandbox)', sensitivity: 'public', format: 'enum:on,off', required: false },
      { key: 'DLOCAL_LOGIN', label: 'DLOCAL_LOGIN', sensitivity: 'internal', format: null, required: true },
      { key: 'DLOCAL_TRANS_KEY', label: 'DLOCAL_TRANS_KEY', sensitivity: 'secret', format: 'min:16', required: true },
      { key: 'DLOCAL_SECRET', label: 'DLOCAL_SECRET', sensitivity: 'secret', format: 'min:32', required: true },
    ],
  },
  'psp.generic': {
    label: 'PSP genérico — canal propio D0',
    conditionEnv: 'PSP_<CC>',
    activeWhen: (env) => ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE'].some((k) => (env[k] || '') === 'generic'),
    keys: [
      { key: 'GENERIC_PSP_BASE_URL', label: 'Base URL', sensitivity: 'public', format: 'url', required: true },
      { key: 'GENERIC_PSP_API_KEY', label: 'API Key', sensitivity: 'internal', format: 'min:8', required: true },
      { key: 'GENERIC_PSP_SECRET', label: 'Secret', sensitivity: 'secret', format: 'min:32', required: true },
      { key: 'GENERIC_PSP_LABEL', label: 'Etiqueta visible', sensitivity: 'public', format: null, required: false },
    ],
  },
  'payout.generic': {
    label: 'Payout genérico — SPEI (PAYOUT_MODE=real)',
    conditionEnv: 'PAYOUT_MODE',
    activeWhen: (env) => (env.PAYOUT_MODE || '') === 'real',
    mockKey: 'PAYOUT_MODE',
    keys: [
      { key: 'PAYOUT_MODE', label: 'PAYOUT_MODE (real|mock)', sensitivity: 'public', format: 'enum:real,mock', required: false, routing: true },
      { key: 'PAYOUT_PROVIDER', label: 'PAYOUT_PROVIDER', sensitivity: 'public', format: 'enum:generic,mock', required: false, routing: true },
      { key: 'GENERIC_PAYOUT_BASE_URL', label: 'Base URL', sensitivity: 'public', format: 'url', required: true },
      { key: 'GENERIC_PAYOUT_API_KEY', label: 'API Key', sensitivity: 'internal', format: 'min:8', required: true },
      { key: 'GENERIC_PAYOUT_SECRET', label: 'Secret', sensitivity: 'secret', format: 'min:32', required: true },
    ],
  },
  'tpl.skydropx': {
    label: 'Skydropx — 3PL envíos (TPL_MODE=skydropx)',
    conditionEnv: 'TPL_MODE',
    activeWhen: (env) => (env.TPL_MODE || '') === 'skydropx',
    // O14 或组：OAuth 二件 或 API_KEY 任一满足即凭证齐
    anyGroup: [['SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET'], ['SKYDROPX_API_KEY']],
    keys: [
      { key: 'TPL_MODE', label: 'TPL_MODE', sensitivity: 'public', format: 'enum:mock,estafeta,skydropx', required: false, routing: true },
      { key: 'TPL_CARRIER', label: 'TPL_CARRIER', sensitivity: 'public', format: 'enum:estafeta,dhl,fedex', required: false },
      ...senderKeys, callbackKey,
      { key: 'SHIP_PACKAGE_TYPE', label: '包装代码', sensitivity: 'public', required: false },
      { key: 'SHIP_CONSIGNMENT_NOTE', label: '货物分类代码', sensitivity: 'public', required: false },
      { key: 'SKYDROPX_URL', label: 'Skydropx URL', sensitivity: 'public', format: 'url', required: false },
      { key: 'SKYDROPX_CLIENT_ID', label: 'OAuth Client ID', sensitivity: 'internal', format: null, required: false, orGroup: 0 },
      { key: 'SKYDROPX_CLIENT_SECRET', label: 'OAuth Client Secret', sensitivity: 'secret', format: 'min:16', required: false, orGroup: 0 },
      { key: 'SKYDROPX_API_KEY', label: 'API Key (alternativa)', sensitivity: 'secret', format: 'min:8', required: false, orGroup: 1 },
    ],
  },
  'tpl.estafeta': {
    label: 'Estafeta — 3PL envíos (TPL_MODE=estafeta)',
    conditionEnv: 'TPL_MODE',
    activeWhen: (env) => (env.TPL_MODE || '') === 'estafeta',
    keys: [
      callbackKey,
      { key: 'ESTAFETA_URL', label: 'Estafeta URL', sensitivity: 'public', format: 'url', required: false },
      { key: 'ESTAFETA_KEY', label: 'API Key', sensitivity: 'secret', format: 'min:8', required: true },
    ],
  },
};

const URL_RE = /^https?:\/\/[^\s]+$/i;

/** 单键格式校验：返回 null=通过，否则错误码 */
function checkFormat(format, value) {
  const v = String(value === undefined || value === null ? '' : value);
  if (v === '') return null; // 空由 missing 语义管
  if (!format) return null;
  if (format === 'url') return URL_RE.test(v) ? null : 'ERR_FORMAT';
  if (format.startsWith('enum:')) return format.slice(5).split(',').includes(v) ? null : 'ERR_FORMAT';
  if (format.startsWith('min:')) return v.length >= Number(format.slice(4)) ? null : 'ERR_FORMAT';
  return null;
}

/** 值源读取：vault 优先（可解密），env 兜底；返回 { value, source } | null */
function readValue(env, db, key) {
  try {
    return resolver.resolve(env, db, key);
  } catch (e) {
    // vault 不可用（缺表/缺 master key）→ 按该来源无值处理（展示层如实 unconfigured）；
    // 但真正的解密失败（错 master key）仍显式穿透——不能静默落 env。
    if (['ERR_CRED_MISSING', 'ERR_VAULT_REVOKED', 'ERR_VAULT_MISSING', 'ERR_VAULT_NO_MASTER_KEY', 'ERR_VAULT_WEAK_MASTER_KEY'].includes(e.code)) return null;
    throw e;
  }
}

/**
 * 组状态（无明文）：active/missing[]/mock/keys:[{ key, present, source, format_ok }]
 */
function groupState(env, db, groupName) {
  const grp = PROVIDER_GROUPS[groupName];
  if (!grp) {
    const e = new Error('ERR_GROUP_UNKNOWN: grupo desconocido ' + groupName);
    e.code = 'ERR_GROUP_UNKNOWN';
    throw e;
  }
  const active = !!grp.activeWhen(env || {});
  const missing = [];
  const keysOut = [];
  // 或组判据：任一子组全满足即凭证齐
  const orSatisfied = grp.anyGroup
    ? grp.anyGroup.some((sub) => sub.every((k) => readValue(env, db, k)))
    : null;
  for (const k of grp.keys) {
    if (k.routing) continue; // 路由开关不是凭证
    const r = readValue(env, db, k.key);
    const inOrGroup = grp.anyGroup && orSatisfied && k.orGroup !== undefined && grp.anyGroup[k.orGroup].includes(k.key);
    const need = active && k.required && !inOrGroup && orSatisfied === null && k.orGroup === undefined;
    const orGroupNeeded = active && grp.anyGroup && !orSatisfied; // 或组全缺 → 列全部候选键
    const present = !!r;
    if (active && ((need && !present) || (orGroupNeeded && k.orGroup !== undefined && !present))) missing.push(k.key);
    keysOut.push({
      key: k.key,
      label: k.label,
      sensitivity: k.sensitivity,
      present,
      source: r ? r.source : null,
      format_ok: present ? (checkFormat(k.format, r.value) === null) : true,
      or_group: k.orGroup !== undefined ? k.orGroup : null,
      masked: present && (k.sensitivity === 'secret' || k.sensitivity === 'internal')
        ? require('./config-vault').maskOf(r.value)
        : (present ? r.value : null), // public 键可显示原值
    });
  }
  let mock = null;
  if (active && grp.mockKey) {
    const mv = String((env || {})[grp.mockKey] || '');
    mock = grp.mockKey === 'DLOCAL_MOCK' ? mv !== 'off' : mv === 'mock';
  }
  return { group: groupName, label: grp.label, active, missing, mock, keys: keysOut };
}

/** 组值整体格式校验（保存入口复用）：返回 [{ key, code }] */
function validateGroupValues(values, groupName) {
  const grp = PROVIDER_GROUPS[groupName];
  if (!grp) return [{ key: groupName, code: 'ERR_GROUP_UNKNOWN' }];
  const out = [];
  for (const k of grp.keys) {
    if (k.key in values) {
      const err = checkFormat(k.format, values[k.key]);
      if (err) out.push({ key: k.key, code: err });
    }
  }
  return out;
}

/** 本地 dry-run（无真实请求）：逐键 present/format 检查 + 缺失清单；输出无明文 */
function dryRunGroup(env, db, groupName) {
  const grp = PROVIDER_GROUPS[groupName];
  const st = groupState(env, db, groupName);
  // dry-run 只检凭证键：排除路由开关与纯展示键（enum 路由键 / label 类）
  const checks = st.keys
    .filter((k) => {
      const def = grp.keys.find((d) => d.key === k.key);
      return def && !def.routing && def.format !== null;
    })
    .map((k) => ({ key: k.key, present: k.present, format_ok: k.format_ok, source: k.source }));
  const missing = [...st.missing];
  const badFormat = st.keys.filter((k) => k.present && !k.format_ok).map((k) => ({ key: k.key, code: 'ERR_FORMAT' }));
  return {
    group: groupName,
    ok: st.active && missing.length === 0 && badFormat.length === 0,
    active: st.active,
    mock: st.mock,
    checks,
    missing,
    format_errors: badFormat,
  };
}

module.exports = { PROVIDER_GROUPS, groupState, validateGroupValues, dryRunGroup, checkFormat };
