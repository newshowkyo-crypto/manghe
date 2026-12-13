'use strict';

const resolver = require('./credential-resolver');
const providers = require('./provider-groups');
const channels = require('./channel-groups');
const vault = require('./config-vault');

const routes = {
  'sms.twilio': ['SMS_PROVIDER', 'twilio'],
  'sms.aliyun': ['SMS_PROVIDER', 'aliyun'],
  'tpl.skydropx': ['TPL_MODE', 'skydropx'],
  'tpl.estafeta': ['TPL_MODE', 'estafeta'],
  'payout.generic': ['PAYOUT_MODE', 'real'],
};
const routingKeys = new Set(['SMS_PROVIDER', 'TPL_MODE', 'PAYOUT_MODE', 'PAYOUT_PROVIDER']);
const fields = new Set(routingKeys);
for (const name of Object.keys(routes)) {
  const def = providers.PROVIDER_GROUPS[name] || channels.CHANNEL_GROUPS[name];
  for (const { key } of def.keys) fields.add(key);
}

// Only these services allow an administrator to override deployment defaults.
function effectiveEnv(db, env = process.env) {
  const out = { ...env };
  for (const key of fields) {
    try { out[key] = resolver.resolve(env, db, key).value; }
    catch (err) {
      if (!['ERR_CRED_MISSING', 'ERR_VAULT_REVOKED'].includes(err.code)) throw err;
      delete out[key];
    }
  }
  return out;
}

function httpsBase(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

function previewOnly(env) {
  return env.MANGHE_PREVIEW_ONLY === '1' || env.MX_DB_PATH === '/var/lib/manghe-preview/demo.db';
}

function check(db, name, env, mock = false) {
  const [key, value] = routes[name];
  const current = env[key] || 'mock';
  const errors = [];
  if (mock) {
    if (env.NODE_ENV === 'production') errors.push('生产环境禁止模拟模式');
  } else {
    const target = { ...env, [key]: value };
    const state = (key === 'SMS_PROVIDER' ? channels : providers).groupState(target, db, name);
    errors.push(...state.missing, ...state.keys.filter(f => !f.format_ok).map(f => f.key));
    if (name === 'sms.aliyun' && !/^(?:[a-z0-9]{1,11}|\d{12,15})$/i.test(env.SMS_ALIYUN_SIGN_NAME || '')) errors.push('SMS_ALIYUN_SIGN_NAME');
    if (key === 'PAYOUT_MODE') {
      if (!httpsBase(env.PUBLIC_BASE_URL)) errors.push('服务器需配置 HTTPS PUBLIC_BASE_URL');
      if (!httpsBase(env.GENERIC_PAYOUT_BASE_URL)) errors.push('GENERIC_PAYOUT_BASE_URL');
    }
    if (key === 'TPL_MODE') {
      const urlKey = name === 'tpl.skydropx' ? 'SKYDROPX_URL' : 'ESTAFETA_URL';
      if (env[urlKey] && !httpsBase(env[urlKey])) errors.push(urlKey);
      if (name === 'tpl.skydropx' && (!env.SKYDROPX_URL || (httpsBase(env.SKYDROPX_URL) && new URL(env.SKYDROPX_URL).hostname === 'api-pro.skydropx.com'))) {
        if (env.SHIP_FROM_ZIP && !/^\d{5}$/.test(env.SHIP_FROM_ZIP)) errors.push('SHIP_FROM_ZIP');
        if (env.SHIP_FROM_EMAIL && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.SHIP_FROM_EMAIL)) errors.push('SHIP_FROM_EMAIL');
        for (const k of ['SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'SHIP_FROM_NAME', 'SHIP_FROM_STREET', 'SHIP_FROM_PHONE', 'SHIP_FROM_CITY', 'SHIP_FROM_STATE', 'SHIP_FROM_ZIP', 'SHIP_FROM_DISTRICT', 'SHIP_FROM_EMAIL', 'SHIP_FROM_COMPANY', 'SHIP_FROM_REFERENCE', 'SHIP_PACKAGE_TYPE', 'SHIP_CONSIGNMENT_NOTE']) {
          if (!env[k]) errors.push(k);
        }
      }
      if (name === 'tpl.estafeta' && !env.ESTAFETA_URL) errors.push('ESTAFETA_URL');
    }
  }
  return { current, active: current === value, errors: [...new Set(errors)], ok: errors.length === 0 };
}

function blocked(db, key) {
  if (key === 'PAYOUT_MODE') return !!db.prepare("SELECT 1 FROM cashout WHERE provider_status IN ('accepted','processing','retryable') LIMIT 1").get();
  if (key === 'TPL_MODE') return !!db.prepare("SELECT 1 FROM mx_shipping WHERE status IN ('creating','queued','picked','in_transit') LIMIT 1").get();
  return false;
}

function switchMode(db, name, mock, username) {
  const [key, value] = routes[name];
  const next = mock ? 'mock' : value;
  return db.transaction(() => {
    const env = effectiveEnv(db);
    const result = check(db, name, env, mock);
    if (!result.ok) return result;
    if (!mock && previewOnly(env)) {
      return { ok: false, errors: ['预览服务仅允许模拟，请在可访问供应商的业务服务中启用'] };
    }
    if (next !== result.current && blocked(db, key)) return { ok: false, errors: ['存在处理中订单，请先完成对账或发货'] };
    const store = vault.withDb({ getDB: () => db });
    store.set(key, next, { updatedBy: username });
    if (key === 'PAYOUT_MODE') store.set('PAYOUT_PROVIDER', mock ? 'mock' : 'generic', { updatedBy: username });
    if (key === 'SMS_PROVIDER' && next !== result.current) {
      db.prepare("UPDATE sms_code_log SET used=1 WHERE purpose='login' AND used=0").run();
    }
    return { ok: true, previous: result.current, current: next };
  }).immediate();
}

module.exports = { fields, previewOnly, routes, routingKeys, effectiveEnv, check, switchMode, httpsBase, blocked };
