/**
 * LOOP-P P02：配置领域模型与状态机——后台配置中心的统一状态判定源。
 *
 * 七态（README 终态）：
 *   unconfigured        未配置
 *   configured          已配置（值在、格式合法，但未做验证）
 *   invalid_format      格式错误（值在但校验不过）
 *   pending_verification 待验证（值在、格式合法，等待 dry-run / provider 验证）
 *   verified            已验证（最近一次验证通过）
 *   restart_required    需重启（值已更新但进程尚未加载——restart_required 类配置）
 *   revoked             已撤销（逻辑删除；值物理上只存在于 vault 加密行或已删除）
 *
 * 事件转移（applyEvent）：write / request_verification / verification_passed /
 * verification_failed / revoke / restart_acknowledged。非法转移一律原状态返回（不抛错——
 * 状态机用于展示层，写入入口各自有 422 守卫）。
 *
 * computeState 是纯函数（五输入定一态）；stateOf 读临时/真实库（track_settings / sys_config /
 * agreement / vault 状态表）。 secret 值永不经此模块读取——只有 vault 行的状态布尔（P05）。
 */
'use strict';

const CONFIG_STATES = new Set([
  'unconfigured', 'configured', 'invalid_format', 'pending_verification', 'verified', 'restart_required', 'revoked',
]);

const CONFIG_DOMAINS = new Set(['provider', 'deployment', 'compliance', 'operations', 'inventory']);

/** 事件转移表：state + event (+context) → next state；未列出的组合 = 状态不变 */
const TRANSITIONS = {
  unconfigured: { write: (c) => (c && c.formatOk === false ? 'invalid_format' : (c && c.restartRequired ? 'restart_required' : 'configured')) },
  configured: {
    write: (c) => (c && c.formatOk === false ? 'invalid_format' : (c && c.restartRequired ? 'restart_required' : 'configured')),
    request_verification: () => 'pending_verification',
    revoke: () => 'revoked',
  },
  invalid_format: {
    write: (c) => (c && c.formatOk === false ? 'invalid_format' : (c && c.restartRequired ? 'restart_required' : 'configured')),
    revoke: () => 'revoked',
  },
  pending_verification: {
    verification_passed: () => 'verified',
    verification_failed: () => 'configured',
    write: (c) => (c && c.formatOk === false ? 'invalid_format' : (c && c.restartRequired ? 'restart_required' : 'pending_verification')),
    revoke: () => 'revoked',
  },
  verified: {
    write: (c) => (c && c.formatOk === false ? 'invalid_format' : (c && c.restartRequired ? 'restart_required' : 'verified')),
    revoke: () => 'revoked',
  },
  restart_required: {
    write: (c) => (c && c.formatOk === false ? 'invalid_format' : 'restart_required'),
    restart_acknowledged: (c) => (c && c.verified ? 'verified' : 'configured'),
    revoke: () => 'revoked',
    verification_passed: () => 'restart_required',
  },
  revoked: {
    write: (c) => (c && c.formatOk === false ? 'invalid_format' : (c && c.restartRequired ? 'restart_required' : 'configured')),
  },
};

/** 状态机转移（非法事件/非法状态 → 原状态） */
function applyEvent(state, event, context) {
  if (!CONFIG_STATES.has(state)) return state;
  const row = TRANSITIONS[state];
  const fn = row && row[event];
  if (!fn) return state;
  const next = fn(context || {});
  return CONFIG_STATES.has(next) ? next : state;
}

/**
 * 纯函数状态合成：五输入定一态。
 * @param {{present?: boolean|string, formatOk?: boolean, revoked?: boolean,
 *          lastVerification?: 'passed'|'failed'|null, restartRequired?: boolean}} inputs
 */
function computeState(inputs) {
  const i = inputs || {};
  const present = i.present === true;
  const formatOk = i.formatOk !== false; // 缺省 true（仅显式 false 判格式错）
  if (!present) return 'unconfigured';
  if (i.revoked === true) return 'revoked';
  if (formatOk === false) return 'invalid_format';
  if (i.restartRequired === true) return 'restart_required';
  if (i.lastVerification === 'passed') return 'verified';
  if (i.lastVerification === 'failed') return 'pending_verification';
  return 'pending_verification';
}

/** store 读取器：从库读 (present, value)。缺失/表不存在 → null */
function readStoredValue(db, store, key) {
  try {
    if (store === 'track_settings') {
      const r = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(key);
      return r ? r.value : null;
    }
    if (store === 'sys_config') {
      const r = db.prepare('SELECT value FROM sys_config WHERE key = ?').get(key);
      return r ? r.value : null;
    }
    if (store === 'vault') {
      // P05 起：vault 状态行（meta_vault）只含布尔与掩码——本函数只回答 present/revoked
      const r = db.prepare('SELECT * FROM config_vault WHERE key = ?').get(key);
      if (!r) return null;
      return JSON.stringify({ revoked: !!r.revoked, has_value: !!r.nonce });
    }
    return null;
  } catch { return null; }
}

/**
 * 库上状态判定（P01 盘点条目 → 七态）。
 * @param db SQLite 连接
 * @param item { key, store, sensitivity, validate?(rawValue)=>{ok,reason}, restartRequired? }
 */
function stateOf(db, item) {
  if (item.store === 'env') {
    // env 类由 readiness/env-schema 判（服务器环境不属于库）；这里只按 process.env 给状态
    const v = process.env[item.key];
    const present = v !== undefined && v !== '';
    const fmt = present ? (item.validate ? item.validate(v) : { ok: true }) : { ok: true };
    return computeState({ present, formatOk: fmt.ok, lastVerification: null, restartRequired: false });
  }
  if (item.store === 'vault') {
    const raw = readStoredValue(db, 'vault', item.key);
    if (!raw) return 'unconfigured';
    const meta = JSON.parse(raw);
    return computeState({ present: meta.has_value, revoked: meta.revoked, formatOk: true, lastVerification: null });
  }
  const raw = readStoredValue(db, item.store, item.key);
  const present = raw !== null && String(raw).trim() !== '';
  let formatOk = true;
  if (present) {
    if (item.validate) formatOk = item.validate(raw).ok !== false;
    else if (item.store === 'track_settings' || item.store === 'sys_config') {
      // 缺省校验：JSON 键必须可解析（banner_config/capi/shipping_mx 等都是 JSON 值）
      try { JSON.parse(raw); } catch { formatOk = false; }
    }
  }
  return computeState({ present, formatOk, lastVerification: null, restartRequired: false });
}

module.exports = { CONFIG_STATES, CONFIG_DOMAINS, applyEvent, computeState, stateOf };
