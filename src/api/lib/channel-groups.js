/**
 * LOOP-P P10：SMS / VAPID / FX 配置中心——通道分组（条件表单）、dry-run 与 mock/real 状态。
 *
 * 四组：
 *   sms.twilio / sms.aliyun —— 条件组（SMS_PROVIDER 路由决定 active；各显示自己的字段集）
 *   push.vapid              —— 恒 active（推送密钥对，独立于路由开关）
 *   fx.rate                 —— 恒 active（FX_URL 单键，url 格式；免 key 源即可满足）
 *
 * channelStatus：通道级 mock/real 汇总（sms 面由 SMS_PROVIDER + 对应组凭证齐备度合成）。
 * dryRunChannel：本地形状检查 + 生产 mock 闸（ERR_MOCK_IN_PROD）；绝不发真实短信/推送/FX 请求。
 */
'use strict';

const resolver = require('./credential-resolver');

const URL_RE = /^https?:\/\/[^\s]+$/i;

function checkFormat(format, value) {
  if (!format) return null;
  const v = String(value === undefined || value === null ? '' : value);
  if (v === '') return null;
  if (format === 'url') return URL_RE.test(v) ? null : 'ERR_FORMAT';
  if (format === 'sid') return /^AC[a-z0-9]{32}$/i.test(v) ? null : 'ERR_FORMAT';
  if (format.startsWith('min:')) return v.length >= Number(format.slice(4)) ? null : 'ERR_FORMAT';
  return null;
}

const CHANNEL_GROUPS = {
  'sms.twilio': {
    label: 'Twilio — SMS verificación',
    conditionEnv: 'SMS_PROVIDER',
    activeWhen: (env) => (env.SMS_PROVIDER || '') === 'twilio',
    keys: [
      { key: 'SMS_TWILIO_ACCOUNT_SID', label: 'Account SID', sensitivity: 'internal', format: 'sid', required: true },
      { key: 'SMS_TWILIO_AUTH_TOKEN', label: 'Auth Token', sensitivity: 'secret', format: 'min:32', required: true },
      { key: 'SMS_TWILIO_FROM', label: 'Número origen', sensitivity: 'public', format: null, required: true },
    ],
  },
  'sms.aliyun': {
    label: 'Alibaba Cloud SMS — SMS verificación',
    conditionEnv: 'SMS_PROVIDER',
    activeWhen: (env) => (env.SMS_PROVIDER || '') === 'aliyun',
    keys: [
      { key: 'SMS_ALIYUN_ACCESS_KEY_ID', label: 'Access Key ID', sensitivity: 'internal', format: null, required: true },
      { key: 'SMS_ALIYUN_ACCESS_KEY_SECRET', label: 'Access Key Secret', sensitivity: 'secret', format: 'min:24', required: true },
      { key: 'SMS_ALIYUN_SIGN_NAME', label: 'Nombre de firma', sensitivity: 'public', format: null, required: true },
      { key: 'SMS_ALIYUN_TEMPLATE_CODE', label: 'Código de plantilla', sensitivity: 'public', format: null, required: true },
    ],
  },
  'push.vapid': {
    label: 'VAPID — notificaciones push',
    conditionEnv: null,
    activeWhen: () => true,
    keys: [
      { key: 'VAPID_PUBLIC_KEY', label: 'Public Key', sensitivity: 'internal', format: 'min:40', required: true },
      { key: 'VAPID_PRIVATE_KEY', label: 'Private Key', sensitivity: 'secret', format: 'min:32', required: true },
      { key: 'VAPID_SUBJECT', label: 'Subject (mailto:)', sensitivity: 'public', format: null, required: false },
    ],
  },
  'fx.rate': {
    label: 'FX — fuente de tipo de cambio',
    conditionEnv: null,
    activeWhen: () => true,
    keys: [
      { key: 'FX_URL', label: 'FX URL (sin API key: open.er-api.com)', sensitivity: 'public', format: 'url', required: true },
    ],
  },
};

function readValue(env, db, key) {
  try {
    return resolver.resolve(env, db, key);
  } catch (e) {
    if (['ERR_CRED_MISSING', 'ERR_VAULT_REVOKED', 'ERR_VAULT_MISSING', 'ERR_VAULT_NO_MASTER_KEY', 'ERR_VAULT_WEAK_MASTER_KEY'].includes(e.code)) return null;
    throw e;
  }
}

function groupState(env, db, groupName) {
  const grp = CHANNEL_GROUPS[groupName];
  if (!grp) {
    const e = new Error('ERR_GROUP_UNKNOWN: grupo desconocido ' + groupName);
    e.code = 'ERR_GROUP_UNKNOWN';
    throw e;
  }
  const active = !!grp.activeWhen(env || {});
  const missing = [];
  const keysOut = [];
  for (const k of grp.keys) {
    const r = readValue(env, db, k.key);
    const present = !!r;
    if (active && k.required && !present) missing.push(k.key);
    keysOut.push({
      key: k.key,
      label: k.label,
      sensitivity: k.sensitivity,
      present,
      source: r ? r.source : null,
      format_ok: present ? checkFormat(k.format, r.value) === null : true,
      masked: present && (k.sensitivity === 'secret' || k.sensitivity === 'internal')
        ? require('./config-vault').maskOf(r.value)
        : (present ? r.value : null),
    });
  }
  return { group: groupName, label: grp.label, active, missing, keys: keysOut };
}

/** 通道级状态：sms 面合成 SMS_PROVIDER 路由 + 对应组凭证 → mode: mock|real|unconfigured */
function channelStatus(env, db, channel) {
  if (channel === 'sms') {
    const provider = String((env || {}).SMS_PROVIDER || '') || 'mock';
    if (provider === 'mock') {
      return { channel, mode: 'mock', provider, missing: [], groups: {} };
    }
    const grpName = provider === 'twilio' ? 'sms.twilio' : 'sms.aliyun';
    const st = groupState(env, db, grpName);
    return { channel, mode: st.missing.length === 0 ? 'real' : 'unconfigured', provider, missing: st.missing, groups: { [grpName]: { active: st.active, keys: st.keys } } };
  }
  if (channel === 'push') {
    const st = groupState(env, db, 'push.vapid');
    return { channel, mode: st.missing.length === 0 ? 'real' : 'unconfigured', missing: st.missing, groups: { 'push.vapid': { active: st.active, keys: st.keys } } };
  }
  if (channel === 'fx') {
    const st = groupState(env, db, 'fx.rate');
    return { channel, mode: st.missing.length === 0 ? 'real' : 'unconfigured', missing: st.missing, groups: { 'fx.rate': { active: st.active, keys: st.keys } } };
  }
  const e = new Error('ERR_CHANNEL_UNKNOWN: canal desconocido ' + channel);
  e.code = 'ERR_CHANNEL_UNKNOWN';
  throw e;
}

/** 通道 dry-run：本地形状 + 生产 mock 闸；无真实请求 */
function dryRunChannel(env, db, channel) {
  const e = env || {};
  const errors = [];
  const groups = {};
  const list = channel === 'sms' ? ['sms.twilio', 'sms.aliyun'] : channel === 'push' ? ['push.vapid'] : ['fx.rate'];
  let allOk = true;
  for (const g of list) {
    const st = groupState(e, db, g);
    groups[g] = { active: st.active, missing: st.missing, bad_format: st.keys.filter((k) => k.present && !k.format_ok).map((k) => k.key) };
    if (st.active && (st.missing.length || groups[g].bad_format.length)) allOk = false;
  }
  // 生产禁 mock 闸
  if (String(e.NODE_ENV) === 'production') {
    if (channel === 'sms' && (String(e.SMS_PROVIDER || '') === 'mock')) {
      errors.push({ code: 'ERR_MOCK_IN_PROD', key: 'SMS_PROVIDER' });
      allOk = false;
    }
    if (channel === 'sms' && String(e.SMS_PROVIDER || '') !== 'mock' && e.SMS_PROVIDER) {
      // 生产 + 真实 provider：凭证组必须齐（active 组的 missing 也算失败——上面已覆盖 allOk）
    }
  }
  return { channel, ok: allOk && errors.length === 0, errors, groups };
}

module.exports = { CHANNEL_GROUPS, groupState, channelStatus, dryRunChannel, checkFormat };
