/**
 * LOOP-P P03：配置中心权限、重新认证与审计（P09+ 的 API 基座）。
 *
 * 权限点（走既有 RBAC 资源-动作机制，auth_group.rules 里配 "config_center.list/update"）：
 *   GET  /admin/config/center               —— 盘点总览（config_center.list）
 *   POST /admin/config/center/value         —— 普通配置写（config_center.update + 重新认证）
 *   GET  /admin/config/center/audit         —— 审计查询（config_center.list）
 *
 * 重新认证（requireReauth）：敏感写操作必须带 body.confirm_password 且匹配当前管理员
 * 的 bcrypt 口令；缺失 → 422 ERR_REAUTH_REQUIRED，错误 → 422 ERR_REAUTH_FAILED 并写
 * reauth_failed 审计。口令明文不入审计（audit.js 的 SENSITIVE_KEYS 脱敏兜底 + 本路由
 * 只把 { key, source } 交给 logEvent）。
 *
 * 响应形状（全路由恒守）：任何配置值都不含凭证明文——secret/sensitive 只回
 * { configured, masked, updated_at, source, validation, restart_required, revoked, last_verified_at }。
 */
'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const inventory = require('../lib/config-inventory');
const { stateOf } = require('../lib/config-model');

const router = express.Router();
const modes = require('../lib/service-modes');

function protectedKey(db, key) {
  return modes.routingKeys.has(key) ||
    (key.startsWith('GENERIC_PAYOUT_') && modes.blocked(db, 'PAYOUT_MODE'));
}

function writable(req, res, next) {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}

// Saving credentials never switches a service. Switching requires its own authenticated action.
router.post('/config/center/mode', adminAuth, writable, requireReauth, (req, res) => {
  const { group, mock } = req.body;
  if (typeof group !== 'string' || !Object.hasOwn(modes.routes, group) || typeof mock !== 'boolean') {
    return res.json({ code: 422, msg: '请选择有效的服务和模式', data: null });
  }
  const db = getDB();
  const result = modes.switchMode(db, group, mock, req.admin.username);
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'service_mode', resource: 'config_center', resourceId: group,
    details: { group, mock, previous: result.previous, outcome: result.ok ? 'success' : 'blocked' },
  });
  if (!result.ok) return res.json({ code: 422, msg: result.errors.join('、'), data: result });
  return res.json({ code: 200, msg: 'success', data: result });
});

// P01 盘点 → 后台索引（一次构建；secret/sensitive/internal 的可见性在 visibilityFor）
function centerIndex(db) {
  let vault = null;
  try {
    vault = vaultHandle(db);
    vault.status(db, '__probe__'); // 探测 vault 表可用性（缺表/缺 key → 降级为「不可用」而非 500）
  } catch { vault = null; }
  const vaultStatusSafe = (key) => {
    if (!vault) return { configured: false, masked: null, version: 0, revoked: false, updated_at: null };
    try { return vault.status(db, key); } catch { return { configured: false, masked: null, version: 0, revoked: false, updated_at: null }; }
  };
  const rows = [];
  for (const item of inventory.CONFIG_INVENTORY) {
    const visibility = inventory.visibilityFor(item);
    let state;
    if (visibility === 'hidden') {
      state = 'unconfigured'; // 服务器内部参数不进后台——恒不可见状态
    } else if (modes.fields.has(item.key) && vaultStatusSafe(item.key).version) {
      const st = vaultStatusSafe(item.key);
      state = st.revoked ? 'revoked' : (modes.routingKeys.has(item.key) ? 'configured' : 'pending_verification');
    } else if (item.store === 'vault' || item.sensitivity === 'secret' || item.sensitivity === 'sensitive') {
      // secret/sensitive 面（vault 键或尚未迁移的 env secret）：以 vault 状态为准
      const st = vaultStatusSafe(item.key);
      state = st.revoked ? 'revoked' : (st.configured ? 'pending_verification' : 'unconfigured');
    } else {
      state = stateOf(db, { key: item.key, store: item.store, sensitivity: item.sensitivity, validate: undefined });
    }
    rows.push({
      key: item.key,
      domain: item.domain,
      store: item.store,
      visibility,
      state,
      restart_required: !!item.restart_required,
      notes: item.notes || '',
    });
  }
  return { items: rows, summary: inventory.summarize() };
}

/** 重新认证中间件：body.confirm_password 必须匹配当前管理员口令（bcrypt） */
function requireReauth(req, res, next) {
  const db = getDB();
  const pwd = req.body && req.body.confirm_password;
  const fail = (code, msg, action) => {
    require('../lib/audit').logEvent(db, {
      req, admin: req.admin, action, resource: 'config_center',
      resourceId: String((req.body || {}).key || ''), details: { outcome: 'failure', reason: code },
    });
    return res.json({ code, msg, data: null });
  };
  if (!pwd || typeof pwd !== 'string') {
    return fail(422, 'ERR_REAUTH_REQUIRED: confirma tu contraseña para guardar en el centro de configuración', 'reauth_missing');
  }
  const row = db.prepare('SELECT password FROM admin WHERE id = ?').get(req.admin.id);
  if (!row || !bcrypt.compareSync(pwd, row.password)) {
    return fail(422, 'ERR_REAUTH_FAILED: la contraseña no coincide', 'reauth_failed');
  }
  delete req.body.confirm_password; // 口令不进后续管线/审计
  return next();
}

// ───────────────────────── vault（P05/P07：secret 写入/轮换/撤销） ─────────────────────────

// 服务器边界键（P01 盘点 internal/JWT/master key 面）——永不经后台写（README 安全边界）
const SERVER_ONLY_KEYS = new Set(['JWT_SECRET', 'CONFIG_ENCRYPTION_KEY', 'MX_DB_PATH', 'DB_PATH', 'NODE_ENV', 'PORT', 'HOST']);

function vaultHandle(db) {
  return require('../lib/config-vault').withDb({ getDB: () => db });
}

// secret 写入/轮换：config_center.update + 重新认证；值只进 vault（AES-256-GCM），响应只回 masked/version
router.post('/config/center/secret', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, requireReauth, (req, res) => {
  const db = getDB();
  const { key, value } = req.body || {};
  const item = inventory.CONFIG_INVENTORY.find((i) => i.key === key);
  if (item && protectedKey(db, key)) return res.json({ code: 409, msg: '请通过通道设置切换模式或先处理在途订单', data: null });
  if (!item) return res.json({ code: 404, msg: 'ERR_CONFIG_KEY_UNKNOWN: la clave no existe en el inventario', data: null });
  if (['SKYDROPX_URL','ESTAFETA_URL','GENERIC_PAYOUT_BASE_URL'].includes(key)) return res.json({ code: 422, msg: '请通过分组表单设置服务地址', data: null });
  if (SERVER_ONLY_KEYS.has(key)) {
    return res.json({ code: 422, msg: 'ERR_CONFIG_KEY_SERVER_ONLY: ' + key + ' solo se gestiona en el entorno/KMS del servidor (nunca por el panel)', data: null });
  }
  const v = String(value === undefined || value === null ? '' : value);
  if (!v.trim()) return res.json({ code: 422, msg: 'ERR_CONFIG_VALUE_EMPTY: el valor del secreto no puede estar vacío', data: null });
  try {
    const vault = vaultHandle(db);
    const out = vault.set(key, v, { updatedBy: req.admin.username });
    const st = vault.status(db, key);
    require('../lib/audit').logEvent(db, {
      req, admin: req.admin, action: 'secret_set', resource: 'config_center', resourceId: key,
      details: { version: out.version, masked: st.masked, outcome: 'success' },
    });
    return res.json({ code: 200, msg: 'success', data: { key, version: out.version, masked: st.masked, updated_at: st.updated_at } });
  } catch (e) {
    return res.json({ code: 500, msg: 'ERR_VAULT_WRITE: ' + e.message, data: null });
  }
});

// secret 撤销：config_center.update + 重新认证；撤销后读取拒绝（ERR_VAULT_REVOKED）
router.post('/config/center/secret/revoke', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, requireReauth, (req, res) => {
  const db = getDB();
  const key = String((req.body || {}).key || '');
  const item = inventory.CONFIG_INVENTORY.find((i) => i.key === key);
  if (item && protectedKey(db, key)) return res.json({ code: 409, msg: '请通过通道设置切换模式或先处理在途订单', data: null });
  if (!item) return res.json({ code: 404, msg: 'ERR_CONFIG_KEY_UNKNOWN: la clave no existe en el inventario', data: null });
  try {
    vaultHandle(db).revoke(key, { updatedBy: req.admin.username });
    require('../lib/audit').logEvent(db, {
      req, admin: req.admin, action: 'secret_revoke', resource: 'config_center', resourceId: key,
      details: { outcome: 'success' },
    });
    return res.json({ code: 200, msg: 'success', data: { key, revoked: true } });
  } catch (e) {
    const code = e.code === 'ERR_VAULT_MISSING' ? 404 : 500;
    return res.json({ code, msg: e.message, data: null });
  }
});

// secret 版本回滚：config_center.update + 重新认证；回滚产生新版本（历史不可覆盖）
router.post('/config/center/secret/rollback', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, requireReauth, (req, res) => {
  const db = getDB();
  const { key, version } = req.body || {};
  const item = inventory.CONFIG_INVENTORY.find((i) => i.key === key);
  if (item && protectedKey(db, key)) return res.json({ code: 409, msg: '请通过通道设置切换模式或先处理在途订单', data: null });
  if (!item) return res.json({ code: 404, msg: 'ERR_CONFIG_KEY_UNKNOWN: la clave no existe en el inventario', data: null });
  const ver = Number(version);
  if (!Number.isInteger(ver) || ver < 1) return res.json({ code: 422, msg: 'ERR_BAD_VERSION: la versión debe ser un entero ≥ 1', data: null });
  try {
    const out = vaultHandle(db).rollback(key, ver, { updatedBy: req.admin.username });
    const st = vaultHandle(db).status(db, key);
    require('../lib/audit').logEvent(db, {
      req, admin: req.admin, action: 'secret_rollback', resource: 'config_center', resourceId: key,
      details: { from_version: ver, to_version: out.version, masked: st.masked, outcome: 'success' },
    });
    return res.json({ code: 200, msg: 'success', data: { key, version: out.version, masked: st.masked } });
  } catch (e) {
    const code = e.code === 'ERR_VAULT_VERSION_MISSING' ? 404 : 500;
    return res.json({ code, msg: e.message, data: null });
  }
});

// ───────────────────────── provider 分组（P09：分组表单/dry-run/保存） ─────────────────────────

// 分组状态总览（无明文——public 键显值、secret/internal 键掩码）
router.get('/config/center/providers', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const pg = require('../lib/provider-groups');
  const db = getDB();
  const groups = {};
  const env = modes.effectiveEnv(db);
  for (const name of Object.keys(pg.PROVIDER_GROUPS)) {
    groups[name] = pg.groupState(env, db, name);
    if (Object.hasOwn(modes.routes, name)) groups[name].control = modes.check(db, name, env);
  }
  return res.json({ code: 200, msg: 'success', data: { groups } });
});

// 分组 dry-run（本地形状检查；不发真实请求——真实联调属 G1–G9）
router.post('/config/center/providers/dry-run', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const pg = require('../lib/provider-groups');
  const db = getDB();
  const group = String((req.body || {}).group || '');
  if (!pg.PROVIDER_GROUPS[group]) return res.json({ code: 404, msg: 'ERR_GROUP_UNKNOWN: grupo desconocido ' + group, data: null });
  return res.json({ code: 200, msg: 'success', data: pg.dryRunGroup(modes.effectiveEnv(db), db, group) });
});

// 分组凭证保存：逐键格式校验（ERR_FORMAT 拒整单）→ vault.set（每键版本+1）→ 审计
router.post('/config/center/providers/save', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, requireReauth, (req, res) => {
  const pg = require('../lib/provider-groups');
  const db = getDB();
  const { group, values } = req.body || {};
  if (!pg.PROVIDER_GROUPS[group]) return res.json({ code: 404, msg: 'ERR_GROUP_UNKNOWN: grupo desconocido ' + group, data: null });
  if (!values || typeof values !== 'object') return res.json({ code: 422, msg: 'ERR_BAD_VALUES: values debe ser un objeto', data: null });
  // 服务器边界键绝不经表单
  const serverOnly = require('../lib/config-inventory').CONFIG_INVENTORY.filter((i) => Object.keys(values).includes(i.key)).filter((i) => ['JWT_SECRET', 'CONFIG_ENCRYPTION_KEY', 'MX_DB_PATH', 'NODE_ENV'].includes(i.key));
  if (serverOnly.length) return res.json({ code: 422, msg: 'ERR_CONFIG_KEY_SERVER_ONLY: ' + serverOnly.map((s) => s.key).join(','), data: null });
  // 格式校验（只校验提交的键）
  const bad = pg.validateGroupValues(values, group);
  if (Object.keys(values).some(k => protectedKey(db, k))) return res.json({ code: 409, msg: '请单独切换通道模式，出金处理中不能更换凭证', data: null });
  // An endpoint change must not forward existing credentials to a different host.
  for (const [key, secrets] of Object.entries({
    SKYDROPX_URL: ['SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'SKYDROPX_API_KEY'],
    ESTAFETA_URL: ['ESTAFETA_KEY'],
    GENERIC_PAYOUT_BASE_URL: ['GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET'],
  })) {
    if (!values[key]) continue;
    if (!modes.httpsBase(values[key])) bad.push({ key, code: 'ERR_HTTPS_REQUIRED' });
    const env = modes.effectiveEnv(db);
    if (env[key] !== values[key] && secrets.some(k => env[k] && !String(values[k] || '').trim())) {
      return res.json({ code: 422, msg: '更换服务地址时请重新填写该服务已保存的凭证', data: null });
    }
  }
  if (bad.length) {
    return res.json({ code: 422, msg: 'ERR_FORMAT: valores con formato inválido → ' + bad.map((b) => b.key).join(','), data: { errors: bad } });
  }
  const vault = vaultHandle(db);
  const saved = [];
  const rejected = [];
  db.transaction(() => {
    for (const [k, v] of Object.entries(values)) {
      const def = pg.PROVIDER_GROUPS[group].keys.find((d) => d.key === k);
      if (!def) { rejected.push(k); continue; }
      if (def.routing) { rejected.push(k); continue; } // 模式切换必须独立确认
      const s = String(v === undefined || v === null ? '' : v);
      if (!s.trim()) { rejected.push(k); continue; }
      const out = vault.set(k, s, { updatedBy: req.admin.username });
      saved.push({ key: k, version: out.version, masked: vault.status(db, k).masked });
    }
  })();
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'provider_save', resource: 'config_center', resourceId: group,
    details: { group, saved_keys: saved.map((s) => s.key), rejected_keys: rejected, outcome: 'success' },
  });
  return res.json({ code: 200, msg: 'success', data: { group, saved, rejected } });
});

// ───────────────────────── 路由 ─────────────────────────

// 总览：盘点 + 每键状态（只含状态布尔与掩码位，无值）
router.get('/config/center', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, () => audit('list')(req, res, next));
}, (req, res) => {
  return res.json({ code: 200, msg: 'success', data: centerIndex(getDB()) });
});

// 审计查询：config_center 相关动作最近 100 条（脱敏已在写入侧完成）
router.get('/config/center/audit', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const rows = db.prepare("SELECT id, admin_username, action, resource, resource_id, details, created_at FROM admin_audit_log WHERE resource = 'config_center' ORDER BY id DESC LIMIT 100").all();
  return res.json({ code: 200, msg: 'success', data: { items: rows } });
});

// 普通配置写（P09+ 的写入口先接普通键；secret 键写走 P05 vault 端点）：
// 权限 + 重新认证 + 审计。本卡只放行 track_settings 的 JSON 键（ shipping_mx / service_config 等）
const WRITABLE_TRACK_KEYS = new Set(['shipping_mx', 'service_config', 'wallet_grant', 'mxpay']);

router.post('/config/center/value', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, requireReauth, audit('update'), (req, res) => {
  const db = getDB();
  const { key, value } = req.body || {};
  const item = inventory.CONFIG_INVENTORY.find((i) => i.key === key);
  if (!item) return res.json({ code: 404, msg: 'ERR_CONFIG_KEY_UNKNOWN: la clave no existe en el inventario', data: null });
  if (item.store !== 'track_settings' || !WRITABLE_TRACK_KEYS.has(key)) {
    return res.json({ code: 422, msg: 'ERR_CONFIG_KEY_NOT_WRITABLE: esta clave no se edita por esta vía (env/vault/proveedor dedicado)', data: null });
  }
  const raw = String(value === undefined || value === null ? '' : value);
  try { JSON.parse(raw); } catch {
    return res.json({ code: 422, msg: 'ERR_CONFIG_INVALID_JSON: el valor debe ser JSON válido', data: null });
  }
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(key, raw);
  const state = stateOf(db, { key, store: 'track_settings', sensitivity: item.sensitivity });
  return res.json({ code: 200, msg: 'success', data: { key, state } });
});

// ───────────────────────── SMS / VAPID / FX 通道（P10：条件表单/dry-run/保存） ─────────────────────────

// 通道状态总览（sms/push/fx 三通道；条件组字段视图）
router.get('/config/center/channels', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const cg = require('../lib/channel-groups');
  const db = getDB();
  const channels = {};
  const env = modes.effectiveEnv(db);
  for (const ch of ['sms', 'push', 'fx']) channels[ch] = cg.channelStatus(env, db, ch);
  for (const [name, group] of Object.entries(channels.sms.groups)) group.control = modes.check(db, name, env);
  const preview = modes.previewOnly(env);
  let canSave = true;
  try { require('../lib/config-vault').assertMasterKey(); } catch { canSave = false; }
  return res.json({ code: 200, msg: 'success', data: { channels, preview, canSave, production: env.NODE_ENV === 'production' } });
});

// 通道 dry-run（本地形状 + 生产 mock 闸；无真实外呼）
router.post('/config/center/channels/dry-run', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const cg = require('../lib/channel-groups');
  const db = getDB();
  const channel = String((req.body || {}).channel || '');
  if (!['sms', 'push', 'fx'].includes(channel)) return res.json({ code: 404, msg: 'ERR_CHANNEL_UNKNOWN: canal desconocido ' + channel, data: null });
  return res.json({ code: 200, msg: 'success', data: cg.dryRunChannel(modes.effectiveEnv(db), db, channel) });
});

// 通道凭证保存（复用 provider save 的闸门形状：格式校验→vault→审计；键白名单=通道组键）
router.post('/config/center/channels/save', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, requireReauth, (req, res) => {
  const cg = require('../lib/channel-groups');
  const db = getDB();
  const { channel, values } = req.body || {};
  if (!['sms', 'push', 'fx'].includes(channel)) return res.json({ code: 404, msg: 'ERR_CHANNEL_UNKNOWN: canal desconocido ' + channel, data: null });
  if (!values || typeof values !== 'object') return res.json({ code: 422, msg: 'ERR_BAD_VALUES: values debe ser un objeto', data: null });
  // 键白名单：只有通道组的已注册键可写；SMS_PROVIDER（路由）拒改
  const validKeys = new Set(Object.entries(cg.CHANNEL_GROUPS).filter(([name]) => name.startsWith(channel + '.')).flatMap(([,g]) => g.keys.map((k) => k.key)));
  const badKeys = Object.keys(values).filter((k) => !validKeys.has(k));
  if (badKeys.length) {
    return res.json({ code: 422, msg: 'ERR_KEY_NOT_IN_CHANNEL: claves ajenas al canal → ' + badKeys.join(','), data: null });
  }
  // 逐键格式校验（通道组定义）
  const fmtErrors = [];
  for (const [k, v] of Object.entries(values)) {
    const def = Object.values(cg.CHANNEL_GROUPS).flatMap((g) => g.keys).find((d) => d.key === k);
    const err = cg.checkFormat(def.format, v);
    if (err) fmtErrors.push({ key: k, code: err });
  }
  if (fmtErrors.length) {
    return res.json({ code: 422, msg: 'ERR_FORMAT: valores con formato inválido → ' + fmtErrors.map((b) => b.key).join(','), data: { errors: fmtErrors } });
  }
  const vault = vaultHandle(db);
  const saved = [];
  db.transaction(() => {
    for (const [k, v] of Object.entries(values)) {
      const s = String(v === undefined || v === null ? '' : v);
      if (!s.trim()) continue;
      const out = vault.set(k, s, { updatedBy: req.admin.username });
      saved.push({ key: k, version: out.version, masked: vault.status(db, k).masked });
    }
  })();
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'channel_save', resource: 'config_center', resourceId: channel,
    details: { channel, saved_keys: saved.map((s) => s.key), outcome: 'success' },
  });
  return res.json({ code: 200, msg: 'success', data: { channel, saved } });
});

// ───────────────────────── CAPI 与追踪（P11：聚合视图/保存/事件白名单/gate 状态） ─────────────────────────

// CAPI 事件白名单（与 services/capi defaultSettings 的七事件对齐；FirstOpen 主转化恒 on）
const CAPI_EVENTS = ['PageView', 'Register', 'FirstDeposit', 'FirstOpen', 'Purchase', 'Recycle', 'ROAS_UPDATE'];
const CAPI_PRIMARY_EVENT = 'FirstOpen';

// GET capi：track_settings.capi 聚合（token 掩码）+ readiness 判据 + G3 gate 状态
router.get('/config/center/capi', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const capi = require('../services/capi');
  const s = capi.getSettings(db);
  const maskToken = (t) => (t && t.length > 4 ? '*'.repeat(String(t).length - 4) + String(t).slice(-4) : '');
  const metaHas = !!(s.meta && s.meta.access_token);
  const ttHas = !!(s.tiktok && s.tiktok.access_token);
  const events = {};
  for (const name of CAPI_EVENTS) {
    const m = (s.events && s.events[name]) || {};
    events[name] = { on: m.on !== false, meta: m.meta || name, tt: m.tt || name, primary: name === CAPI_PRIMARY_EVENT };
  }
  // G3 gate 状态（M35 三态口径，本地合成）：凭证齐+mock 关 = READY；否则 PENDING；授权永远来自手签文件（不在此判）
  const capiReady = !s.track_mock && metaHas && !!(s.meta.pixel_id);
  const gate = { G3: capiReady
    ? { state: 'READY', reason: 'track_mock=false + token/pixel de meta configurados', next: 'pendiente la firma manual de gate-authorizations.json (entrada G3)' }
    : { state: 'PENDING', reason: 'track_mock=true o faltan credenciales (token/pixel de meta)', next: 'configura token/pixel en CAPI y desactiva track_mock' } };
  return res.json({
    code: 200, msg: 'success',
    data: {
      settings: {
        track_mock: !!s.track_mock,
        meta: { pixel_id: (s.meta && s.meta.pixel_id) || '', access_token_masked: maskToken(s.meta && s.meta.access_token), has_token: metaHas, test_event_code: (s.meta && s.meta.test_event_code) || '' },
        tiktok: { pixel_id: (s.tiktok && s.tiktok.pixel_id) || '', access_token_masked: maskToken(s.tiktok && s.tiktok.access_token), has_token: ttHas, test_event: (s.tiktok && s.tiktok.test_event) || '' },
        s2s_secret_masked: maskToken(s.s2s_secret),
      },
      events,
      gate,
    },
  });
});

// POST capi：保存（track_mock/meta/tiktok/events 白名单；token 空值保旧；FirstOpen 恒 on）
router.post('/config/center/capi', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const capi = require('../services/capi');
  const { track_mock, meta, tiktok, events } = req.body || {};
  // 事件白名单 + 主转化守卫
  if (events !== undefined) {
    if (!events || typeof events !== 'object') return res.json({ code: 422, msg: 'ERR_BAD_EVENTS: events debe ser un objeto', data: null });
    for (const name of Object.keys(events)) {
      if (!CAPI_EVENTS.includes(name)) {
        return res.json({ code: 422, msg: 'ERR_EVENT_NOT_ALLOWED: evento fuera de lista blanca → ' + name, data: null });
      }
    }
    if (events[CAPI_PRIMARY_EVENT] && events[CAPI_PRIMARY_EVENT].on === false) {
      return res.json({ code: 422, msg: 'ERR_PRIMARY_EVENT: FirstOpen es la conversión principal y no puede desactivarse', data: null });
    }
  }
  const s = capi.getSettings(db);
  const patch = {};
  if (track_mock !== undefined) patch.track_mock = !!track_mock;
  if (meta) patch.meta = { ...s.meta, ...meta, access_token: (meta.access_token || '').trim() !== '' ? meta.access_token : s.meta.access_token };
  if (tiktok) patch.tiktok = { ...s.tiktok, ...tiktok, access_token: (tiktok.access_token || '').trim() !== '' ? tiktok.access_token : s.tiktok.access_token };
  if (events) {
    const merged = { ...(s.events || {}) };
    for (const name of Object.keys(events)) merged[name] = { ...(merged[name] || {}), ...events[name] };
    patch.events = merged;
  }
  const next = capi.setSettings(db, patch);
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'capi_save', resource: 'config_center', resourceId: 'capi',
    details: { track_mock: next.track_mock, events_touched: events ? Object.keys(events) : [], outcome: 'success' },
  });
  return res.json({ code: 200, msg: 'success', data: { track_mock: next.track_mock } });
});

// ───────────────────────── 域名 / CORS / TLS 资料中心（P13） ─────────────────────────

const URL_RE_DEPLOY = /^https?:\/\/[^\s]+$/i;
const TLS_STATE_KEY = 'tls_material';

// GET deployment：域名配置显示 + TLS 资料状态
router.get('/config/center/deployment', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const db = getDB();
  let tls = { uploaded: false };
  try {
    const row = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(TLS_STATE_KEY);
    if (row) tls = { uploaded: true, ...JSON.parse(row.value) };
  } catch { /* 缺省态 */ }
  return res.json({
    code: 200, msg: 'success',
    data: {
      public_base_url: { value: process.env.PUBLIC_BASE_URL || '', source: 'env', restart_required: true },
      cors_origin: { value: process.env.CORS_ORIGIN || '', source: 'env', restart_required: true },
      tls,
    },
  });
});

// POST deployment：校验（URL 形状 + 两域一致性）→ 生成 .env 安装包行（不写活进程 env）
router.post('/config/center/deployment', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res) => {
  const { public_base_url, cors_origin } = req.body || {};
  const pUrl = public_base_url !== undefined ? String(public_base_url) : process.env.PUBLIC_BASE_URL || '';
  const cUrl = cors_origin !== undefined ? String(cors_origin) : process.env.CORS_ORIGIN || '';
  if (!URL_RE_DEPLOY.test(pUrl)) return res.json({ code: 422, msg: 'ERR_FORMAT: PUBLIC_BASE_URL debe ser una URL http(s) absoluta', data: null });
  if (!URL_RE_DEPLOY.test(cUrl)) return res.json({ code: 422, msg: 'ERR_FORMAT: CORS_ORIGIN debe ser una URL http(s) absoluta', data: null });
  const pH = new URL(pUrl).hostname;
  const cH = new URL(cUrl).hostname;
  if (pH !== cH) {
    return res.json({ code: 422, msg: `ERR_ORIGIN_MISMATCH: CORS_ORIGIN (${cH}) debe ser el mismo host que PUBLIC_BASE_URL (${pH}) — misma fuente (G-78/G-92)`, data: null });
  }
  const db = getDB();
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'deployment_validate', resource: 'config_center', resourceId: pH,
    details: { host: pH, outcome: 'success', note: 'validado; bundle generado, proceso vivo sin cambios' },
  });
  return res.json({
    code: 200, msg: 'success',
    data: {
      valid: true,
      host: pH,
      env_bundle: { PUBLIC_BASE_URL: pUrl, CORS_ORIGIN: cUrl }, // 交部署层落 .env + 重启
      note: 'El backend no cambia el proceso vivo; el paquete lo aplica la capa de despliegue (G-92)',
    },
  });
});

// POST deployment/cert：PEM 上传解析（X509Certificate：subject/SAN/有效期）→ 落私有目录 + 状态摘要入库
router.post('/config/center/deployment/cert', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, requireReauth, (req, res) => {
  const db = getDB();
  const { cert_pem, key_pem } = req.body || {};
  const cert = String(cert_pem || '');
  if (!cert.includes('-----BEGIN CERTIFICATE-----')) {
    return res.json({ code: 422, msg: 'ERR_CERT_PARSE: el PEM no contiene un certificado X.509 válido', data: null });
  }
  let parsed;
  try {
    const { X509Certificate } = require('node:crypto');
    parsed = new X509Certificate(cert);
  } catch (e) {
    return res.json({ code: 422, msg: 'ERR_CERT_PARSE: certificado ilegible (' + e.message.slice(0, 80) + ')', data: null });
  }
  // SAN 提取
  let san = [];
  try {
    const sanLine = (parsed.subjectAltLine || parsed.subjectAltName || '');
    san = String(sanLine).split(',').map((s) => s.trim().replace(/^DNS:/i, '')).filter(Boolean);
  } catch { /* 无 SAN */ }
  const host = process.env.PUBLIC_BASE_URL ? (() => { try { return new URL(process.env.PUBLIC_BASE_URL).hostname; } catch { return null; } })() : null;
  const match_domain = host ? (parsed.subject.includes(host) || san.includes(host)) : undefined;
  // 落私有目录（不可公开访问；同 KYC 私有目录模式——routes/ → api/src → base/private-deploy）
  const dir = process.env.DEPLOY_PRIVATE_DIR || path.join(__dirname, '..', '..', '..', 'private-deploy');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const certPath = path.join(dir, 'server-cert.pem');
  fs.writeFileSync(certPath, cert, { mode: 0o600 });
  if (key_pem && String(key_pem).includes('-----BEGIN')) {
    fs.writeFileSync(path.join(dir, 'server-key.pem'), String(key_pem), { mode: 0o600 });
  }
  const validTo = String(parsed.validTo);
  const daysLeft = Math.round((new Date(validTo) - Date.now()) / 86400000);
  const summary = { uploaded_at: new Date().toISOString(), subject: String(parsed.subject), san, valid_to: validTo, days_left: daysLeft, match_domain, cert_path: certPath };
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(TLS_STATE_KEY, JSON.stringify(summary));
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'tls_upload', resource: 'config_center', resourceId: host || 'cert',
    details: { subject: summary.subject, days_left: summary.daysLeft || daysLeft, match_domain, outcome: 'success' },
  });
  return res.json({ code: 200, msg: 'success', data: summary });
});

// POST deployment/install-bundle：生成部署层待执行命令清单（不执行——Node 不改 nginx/DNS/证书安装）
router.post('/config/center/deployment/install-bundle', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const host = process.env.PUBLIC_BASE_URL ? (() => { try { return new URL(process.env.PUBLIC_BASE_URL).hostname; } catch { return '<tu-dominio>'; } })() : '<tu-dominio>';
  const steps = [
    { n: 1, layer: 'DNS', cmd: `Registro A ${host} → IP del servidor (panel de tu registrador)`, done_by: 'usuario/operador' },
    { n: 2, layer: 'TLS', cmd: `certbot --nginx -d ${host} (o copiar private-deploy/server-*.pem al nginx y reload)`, done_by: 'usuario/operador' },
    { n: 3, layer: 'nginx', cmd: `server_name ${host}; proxy_pass http://127.0.0.1:<PORT>; static root dist/`, done_by: 'usuario/operador' },
    { n: 4, layer: 'env', cmd: 'PUBLIC_BASE_URL/CORS_ORIGIN en .env del servidor → systemctl restart blindbox', done_by: 'usuario/operador' },
  ];
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'install_bundle', resource: 'config_center', resourceId: host,
    details: { steps: steps.length, executed: false, outcome: 'success' },
  });
  return res.json({ code: 200, msg: 'success', data: { host, steps, executed: false, note: 'El paquete es una lista de verificación; la ejecución pertenece a la capa de despliegue' } });
});

// ───────────────────────── 法务与 AML 资料中心（P14） ─────────────────────────

// 文档类型全集：readiness 七类（L46）+ legal-docs 五单篇 + 两族（faq/campaign_rules 下发面）
const LEGAL_TYPES = ['terms', 'privacy', 'faq', 'campaign_rule', 'age_policy', 'lfpiorpi', 'self_exclusion',
  'fairness', 'adult_self_exclusion', 'purchase_shipping', 'campaign_rules'];
const AML_COUNTRIES = ['CO', 'CL', 'PE'];

// GET compliance：文档视图 + AML 三国 + G7 gate
router.get('/config/center/compliance', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const cashoutLib = require('../lib/cashout');
  const documents = db.prepare(`SELECT type, title, version, status, legal_status, language, updated_at FROM agreement WHERE type IN (${LEGAL_TYPES.map(() => '?').join(',')}) ORDER BY type`).all(...LEGAL_TYPES);
  const pending_legal_count = documents.filter((d) => d.legal_status !== 'approved').length;
  const aml = AML_COUNTRIES.map((cc) => {
    const cfg = cashoutLib.getAml(db, cc);
    return { country: cc, provisional: cfg.provisional !== false, mode: cfg.mode || null, kyc_threshold_minor: cfg.kyc_threshold_minor || null, uif_threshold_minor: cfg.uif_threshold_minor || null };
  });
  const allApproved = pending_legal_count === 0;
  const amlFinal = aml.every((a) => !a.provisional);
  const gate = { G7: (allApproved && amlFinal)
    ? { state: 'READY', reason: 'documentos approved + AML provisional=false', next: 'pendiente autorización humana (gate-authorizations.json)' }
    : { state: 'PENDING', reason: allApproved ? 'AML provisional pendiente de revisión' : 'documentos pendientes de aprobación legal', next: 'legal aprueba documentos / compliance cierra AML provisional' } };
  return res.json({ code: 200, msg: 'success', data: { documents, pending_legal_count, aml, gate } });
});

// POST compliance：草稿更新（version+1）与 approve 翻转（reauth 闸 + 操作者入审计）
router.post('/config/center/compliance', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res, next) => {
  const { action } = req.body || {};
  if (action === 'approve') return requireReauth(req, res, next); // 法务确认是敏感动作
  return next();
}, (req, res) => {
  const db = getDB();
  const { type, title, content, action } = req.body || {};
  if (!LEGAL_TYPES.includes(type)) return res.json({ code: 422, msg: 'ERR_BAD_DOC_TYPE: tipo de documento fuera de catálogo', data: null });
  const row = db.prepare('SELECT * FROM agreement WHERE type = ?').get(type);
  if (!row) return res.json({ code: 404, msg: 'ERR_DOC_NOT_FOUND: documento inexistente', data: null });
  if (action === 'approve') {
    db.prepare("UPDATE agreement SET legal_status = 'approved', effective_at = datetime('now') WHERE type = ?").run(type);
    require('../lib/audit').logEvent(db, {
      req, admin: req.admin, action: 'legal_approve', resource: 'config_center', resourceId: type,
      details: { approved_by: req.admin.username, type, outcome: 'success' },
    });
    return res.json({ code: 200, msg: 'success', data: { type, legal_status: 'approved', approved_by: req.admin.username } });
  }
  // 草稿更新
  const nextVersion = (row.version || 1) + 1;
  db.prepare("UPDATE agreement SET title = COALESCE(?, title), content = COALESCE(?, content), version = ?, legal_status = CASE WHEN legal_status = 'approved' THEN 'pending_legal' ELSE legal_status END, updated_at = datetime('now') WHERE type = ?")
    .run(title || null, content || null, nextVersion, type);
  const upd = db.prepare('SELECT type, title, version, legal_status FROM agreement WHERE type = ?').get(type);
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'legal_draft_save', resource: 'config_center', resourceId: type,
    details: { version: upd.version, outcome: 'success' },
  });
  return res.json({ code: 200, msg: 'success', data: upd });
});

// POST compliance/aml：阈值更新（无 reauth）与 provisional 定稿（reauth 闸）
router.post('/config/center/compliance/aml', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res, next) => {
  const body = req.body || {};
  if (body.provisional === false) return requireReauth(req, res, next); // 合规定稿是敏感动作
  return next();
}, (req, res) => {
  const db = getDB();
  const cashoutLib = require('../lib/cashout');
  const { country, provisional } = req.body || {};
  const cc = String(country || '').toUpperCase();
  if (!AML_COUNTRIES.includes(cc)) return res.json({ code: 422, msg: 'ERR_BAD_COUNTRY: país fuera de catálogo (CO/CL/PE)', data: null });
  // 数值白名单（负/非数拒绝）
  const numKeys = ['kyc_threshold_minor', 'id_image_threshold_minor', 'uif_threshold_minor'];
  const patch = {};
  for (const k of numKeys) {
    if (req.body[k] !== undefined) {
      const v = Number(req.body[k]);
      if (!Number.isFinite(v) || v <= 0) return res.json({ code: 422, msg: 'ERR_BAD_THRESHOLD: ' + k + ' debe ser un número positivo', data: null });
      patch[k] = v;
    }
  }
  if (req.body.mode !== undefined) patch.mode = String(req.body.mode);
  const cur = cashoutLib.getAml(db, cc);
  let next = { ...cur, ...patch };
  if (provisional !== undefined) {
    next.provisional = !!provisional;
    if (provisional === true) next.provisional_reviewed_by = null;
  }
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run('aml_' + cc.toLowerCase(), JSON.stringify(next));
  const action = provisional === false ? 'aml_finalize' : 'aml_update';
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action, resource: 'config_center', resourceId: cc,
    details: { finalized_by: action === 'aml_finalize' ? req.admin.username : undefined, fields: Object.keys(patch), provisional: next.provisional, outcome: 'success' },
  });
  return res.json({ code: 200, msg: 'success', data: { country: cc, provisional: next.provisional, ...patch } });
});

// ───────────────────────── 客服 / 寄件人 / 运营参数（P15：统一视图与审计） ─────────────────────────

const WHATSAPP_RE = /^(\+?52)?[\s\d]{10,16}$/;

function readTrackJson(db, key, fallback) {
  try {
    const row = db.prepare('SELECT value, updated_at FROM track_settings WHERE key = ?').get(key);
    if (!row) return { ...fallback, updated_at: null };
    return { ...fallback, ...JSON.parse(row.value), updated_at: row.updated_at };
  } catch { return { ...fallback, updated_at: null }; }
}

// GET operations：九类参数聚合（每类标注存储来源；值全部来自既有专用端点的同一存储）
router.get('/config/center/operations', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const cashoutLib = require('../lib/cashout');
  // ship_from：env 是运行面（skydropx.js 直接读 process.env），track_settings.ship_from 是后台面板面——面板值优先展示
  const envShip = {
    name: process.env.SHIP_FROM_NAME || '', phone: process.env.SHIP_FROM_PHONE || '',
    street: process.env.SHIP_FROM_STREET || '', city: process.env.SHIP_FROM_CITY || '',
    state: process.env.SHIP_FROM_STATE || '', zip: process.env.SHIP_FROM_ZIP || '',
  };
  const shipPanel = readTrackJson(db, 'ship_from', {});
  const shipFrom = { ...envShip, ...shipPanel, store: 'track_settings+env (panel precedence)' };
  // 回购率（recycle_rate 专用端点的同一存储）
  let recycle = { store: 'track_settings', updated_at: null };
  try {
    const row = db.prepare("SELECT value, updated_at FROM track_settings WHERE key = 'recycle_rate'").get();
    if (row) recycle = { ...recycle, ...JSON.parse(row.value) };
  } catch { /* 缺省 */ }
  // UIF/UMA（MX 现金线）
  const uma = cashoutLib.getUma(db);
  let ratio = '16 / 9';
  try {
    const row = db.prepare("SELECT value FROM sys_config WHERE key = 'banner_ratio'").get();
    if (row && typeof row.value === 'string') ratio = row.value.trim();
  } catch { /* 缺省 */ }
  return res.json({
    code: 200, msg: 'success',
    data: {
      service_config: readTrackJson(db, 'service_config', { whatsapp: '', store: 'track_settings' }),
      ship_from: shipFrom,
      shipping_mx: { ...readTrackJson(db, 'shipping_mx', { free_threshold_cents: 50000, freight_cents: 12000, eta_days_min: 2, eta_days_max: 5 }), store: 'track_settings' },
      cashout: { ...cashoutLib.getSettings(db), store: 'track_settings' },
      recycle_rate: { ...recycle, store: 'track_settings' },
      region_policy: readTrackJson(db, 'region_policy', { store: 'track_settings' }),
      banner_ratio: { ratio, store: 'sys_config' },
      wallet_grant: { ...readTrackJson(db, 'wallet_grant', { max_single_cents: 50000, max_daily_cents: 200000 }), store: 'track_settings' },
      uif_uma: { ...uma, store: 'track_settings(lfpiorpi)' },
    },
  });
});

// POST operations/service：客服 WhatsApp（清洗 +52；写 service_config 同一存储）
router.post('/config/center/operations/service', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, () => require('../middleware/admin-auth').audit('update')(req, res, next));
}, (req, res) => {
  const db = getDB();
  const raw = String((req.body || {}).whatsapp || '').trim();
  if (!WHATSAPP_RE.test(raw)) return res.json({ code: 422, msg: 'ERR_BAD_WHATSAPP: el número debe ser 10 dígitos (con o sin +52)', data: null });
  const clean = raw.replace(/[\s\-()+]/g, '').replace(/^52/, '');
  const cur = readTrackJson(db, 'service_config', {});
  const next = { ...cur, whatsapp: clean };
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('service_config', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(next));
  logOpsAudit(db, req, 'service_config', { whatsapp_set: true });
  return res.json({ code: 200, msg: 'success', data: { whatsapp: clean } });
});

// POST operations/ship_from：寄件人六字段（电话/邮编清洗校验；写 track_settings.ship_from——
// 运行时读取面 services/3pl/skydropx.js 仍是 env；面板值由部署层同步进 env，本端点负责采集与校验）
router.post('/config/center/operations/ship_from', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, () => require('../middleware/admin-auth').audit('update')(req, res, next));
}, (req, res) => {
  const db = getDB();
  const b = req.body || {};
  const cur = readTrackJson(db, 'ship_from', {});
  const next = { ...cur };
  if (b.name !== undefined) next.name = String(b.name).slice(0, 80);
  if (b.phone !== undefined) {
    const cleanPhone = String(b.phone).replace(/[\s\-()+]/g, '').replace(/^52/, '');
    if (!/^\d{10}$/.test(cleanPhone)) return res.json({ code: 422, msg: 'ERR_BAD_PHONE: el teléfono debe ser 10 dígitos', data: null });
    next.phone = cleanPhone;
  }
  if (b.street !== undefined) next.street = String(b.street).slice(0, 120);
  if (b.city !== undefined) next.city = String(b.city).slice(0, 60);
  if (b.state !== undefined) next.state = String(b.state).slice(0, 40);
  if (b.zip !== undefined) {
    if (!/^\d{5}$/.test(String(b.zip).trim())) return res.json({ code: 422, msg: 'ERR_BAD_ZIP: el CP debe ser 5 dígitos (G-30)', data: null });
    next.zip = String(b.zip).trim();
  }
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('ship_from', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(next));
  logOpsAudit(db, req, 'ship_from', { fields: Object.keys(b) });
  return res.json({ code: 200, msg: 'success', data: next });
});

function logOpsAudit(db, req, resourceId, extra) {
  require('../lib/audit').logEvent(db, {
    req, admin: req.admin, action: 'operations_update', resource: 'config_center', resourceId,
    details: { ...extra, outcome: 'success' },
  });
}

// ───────────────────────── 估值来源 CSV 向导（P17：预览/导入/错误行下载） ─────────────────────────

// 预览会话（内存暂存，30 秒后由下次调用惰性清理；错误行下载用）
const msrpPreviews = new Map(); // id → { rows: [{ raw, error?, matched? }], at: Date.now() }
function pruneMsrpPreviews() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [k, v] of msrpPreviews) if (v.at < cutoff) msrpPreviews.delete(k);
}

// POST msrp/preview：逐行匹配/校验（复用 import-msrp-sources 的解析器——单一事实源），零写入
router.post('/config/center/msrp/preview', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const csv = String((req.body || {}).csv || '');
  if (!csv.trim()) return res.json({ code: 422, msg: 'ERR_CSV_EMPTY: el contenido csv es obligatorio', data: null });
  const msrp = require('../scripts/import-msrp-sources');
  const rows = msrp.parseCsv(csv);
  const details = [];
  let matched = 0, unmatched = 0, invalid = 0;
  for (const row of rows) {
    if (row.error) { invalid++; details.push({ raw: row.raw, status: 'invalid', error: row.error }); continue; }
    const cents = msrp.toCents(row.pesos);
    const srcOk = msrp.isValidSource(String(row.source || ''));
    if (!cents) { invalid++; details.push({ raw: row.raw, status: 'invalid', error: 'precio inválido' }); continue; }
    if (!srcOk) { invalid++; details.push({ raw: row.raw, status: 'invalid', error: 'fuente inválida (http(s) o nominal)' }); continue; }
    let hit = null;
    if (row.id) hit = db.prepare('SELECT id, name FROM goods WHERE id = ?').get(row.id);
    if (!hit && row.name) {
      const hits = db.prepare('SELECT id, name FROM goods WHERE name = ?').all(row.name);
      if (hits.length === 1) hit = hits[0];
    }
    if (!hit) { unmatched++; details.push({ raw: row.raw, status: 'unmatched', error: 'premio no encontrado' }); continue; }
    matched++;
    details.push({ raw: row.raw, status: 'matched', goods_id: hit.id, name: hit.name, msrp_cents: cents, source: String(row.source) });
  }
  pruneMsrpPreviews();
  const previewId = crypto.randomBytes(8).toString('hex');
  msrpPreviews.set(previewId, { at: Date.now(), details });
  return res.json({ code: 200, msg: 'success', data: { preview_id: previewId, total: rows.length, matched, unmatched, invalid, details: details.slice(0, 50), imported: 0 } });
});

// GET msrp/preview/:id/errors.csv：错误行下载（原文 + 原因）
router.get('/config/center/msrp/preview/:id/errors.csv', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const p = msrpPreviews.get(String(req.params.id));
  if (!p) return res.json({ code: 404, msg: 'ERR_PREVIEW_NOT_FOUND: la vista previa expiró o no existe', data: null });
  const bad = p.details.filter((d) => d.status !== 'matched');
  const lines = ['raw_line,status,error'];
  for (const d of bad) lines.push(`"${d.raw.replace(/"/g, '""')}",${d.status},"${d.error || ''}"`);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="msrp-errors.csv"');
  return res.send(lines.join('\n'));
});

// POST msrp/import：confirm=true 正式事务导入；否则 dry-run（同一 importer 实现）
router.post('/config/center/msrp/import', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const { csv, confirm } = req.body || {};
  if (!csv || !String(csv).trim()) return res.json({ code: 422, msg: 'ERR_CSV_EMPTY: el contenido csv es obligatorio', data: null });
  const msrp = require('../scripts/import-msrp-sources');
  const dryRun = !confirm;
  const stats = msrp.importSources(db, String(csv), { dryRun, operator: 'admin:' + req.admin.username });
  if (!dryRun) {
    require('../lib/audit').logEvent(db, {
      req, admin: req.admin, action: 'msrp_import', resource: 'config_center', resourceId: 'msrp',
      details: { total: stats.total, imported: stats.matched, unmatched: stats.unmatched, invalid: stats.invalid, slots_updated: stats.slots_updated, outcome: 'success' },
    });
  }
  return res.json({ code: 200, msg: 'success', data: { ...stats, dry_run: dryRun } });
});

// ───────────────────────── 数字码库存向导（P18：预览/导入/库存） ─────────────────────────

// POST codes/preview：逐行校验（格式/库内重复/批内重复/seed_pool/未知商品）——零写入
router.post('/config/center/codes/preview', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const csv = String((req.body || {}).csv || '');
  if (!csv.trim()) return res.json({ code: 422, msg: 'ERR_CSV_EMPTY: el contenido csv es obligatorio', data: null });
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const hasHeader = lines[0].toLowerCase().includes('goods_id');
  const rows = (hasHeader ? lines.slice(1) : lines).map((l) => l.split(',').map((s) => s.trim()));
  const seen = new Set();
  const details = [];
  let valid = 0;
  const rejected_duplicates = [];
  const rejected_unknown_goods = [];
  let rejected_seed_pool = 0;
  let rejected_format = 0;
  for (const [gid, vendor, code] of rows) {
    if (!gid || !vendor || !code) { rejected_format++; details.push({ goods_id: gid || null, code: code || null, status: 'invalid', error: 'campos incompletos' }); continue; }
    if (String(vendor).toLowerCase() === 'seed_pool') { rejected_seed_pool++; details.push({ goods_id: gid, code, status: 'seed_pool', error: 'vendor seed_pool prohibido (código de ensayo)' }); continue; }
    const g = db.prepare('SELECT id FROM blind_box_goods WHERE id = ?').get(Number(gid));
    if (!g) { rejected_unknown_goods.push(Number(gid)); details.push({ goods_id: gid, code, status: 'unknown_goods', error: 'goods inexistente' }); continue; }
    const key = vendor + '|' + code;
    const inDb = db.prepare('SELECT 1 FROM digital_code WHERE code = ? AND vendor = ?').get(code, vendor);
    if (inDb || seen.has(key)) {
      if (!rejected_duplicates.includes(code)) rejected_duplicates.push(code);
      details.push({ goods_id: gid, code, status: 'duplicate', error: inDb ? 'ya existe en la base' : 'duplicado en el lote' });
      continue;
    }
    seen.add(key);
    valid++;
    details.push({ goods_id: gid, code, status: 'valid', vendor });
  }
  return res.json({ code: 200, msg: 'success', data: { total: rows.length, valid, rejected_duplicates, rejected_seed_pool, rejected_unknown_goods, rejected_format, details: details.slice(0, 80) } });
});

// POST codes/import：dry-run（缺省）或 confirm=true 正式导入（复用 importCodes 单一实现——seed_pool 拒绝/幂等/事务）
router.post('/config/center/codes/import', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const { csv, confirm } = req.body || {};
  if (!csv || !String(csv).trim()) return res.json({ code: 422, msg: 'ERR_CSV_EMPTY: el contenido csv es obligatorio (formato goods_id,vendor,code)', data: null });
  const dryRun = !confirm;
  const stats = require('../scripts/import-digital-codes').importCodes(db, String(csv), { dryRun });
  if (!dryRun) {
    require('../lib/audit').logEvent(db, {
      req, admin: req.admin, action: 'codes_import', resource: 'config_center', resourceId: 'digital_code',
      details: { total: stats.total, inserted: stats.inserted, dup: stats.dup, bad_rows: stats.bad_rows, outcome: 'success' },
    });
  }
  const stock = require('../lib/digital-code').realStock(db);
  return res.json({ code: 200, msg: 'success', data: { ...stats, dry_run: dryRun, real_stock_total: Object.values(stock).reduce((s, n) => s + n, 0) } });
});

// GET codes/stock：真实码库存（vendor != seed_pool；与既有 /admin/digital_codes/stock 同实现形状）
router.get('/config/center/codes/stock', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const db = getDB();
  const rows = db.prepare(`
    SELECT g.id AS goods_id, g.goods_name AS name,
      SUM(CASE WHEN c.vendor != 'seed_pool' AND c.status = 'available' THEN 1 ELSE 0 END) AS real_available,
      SUM(CASE WHEN c.vendor = 'seed_pool' AND c.status = 'available' THEN 1 ELSE 0 END) AS seed_available
    FROM blind_box_goods g LEFT JOIN digital_code c ON c.goods_id = g.id
    WHERE g.status = 1 AND g.mx_meta IS NOT NULL AND g.mx_meta LIKE '%digital%'
    GROUP BY g.id ORDER BY real_available ASC, g.id`).all();
  return res.json({ code: 200, msg: 'success', data: { items: rows } });
});

// ───────────────────────── banner 与素材安全上传（P19） ─────────────────────────

// POST materials：统一素材上传（分类白名单 + magic bytes 复核；私有类落不可公开目录）
router.post('/config/center/materials', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('create')(req, res, next);
}, (req, res) => {
  const mu = require('../lib/material-upload');
  const { kind, filename, content_b64 } = req.body || {};
  let buf;
  try {
    buf = Buffer.from(String(content_b64 || ''), 'base64');
  } catch {
    return res.json({ code: 422, msg: 'ERR_MATERIAL_B64: content_b64 inválido', data: null });
  }
  const v = mu.validateMaterial({ filename, buffer: buf, kind });
  if (!v.ok) return res.json({ code: 422, msg: v.reason, data: null });
  const stored = mu.storeMaterial({ buffer: buf, ext: v.ext, kind });
  require('../lib/audit').logEvent(getDB(), {
    req, admin: req.admin, action: 'material_upload', resource: 'config_center', resourceId: kind,
    details: { kind, stored_name: stored.stored_name, sha256: stored.sha256, size: stored.size, outcome: 'success' },
  });
  return res.json({
    code: 200, msg: 'success',
    data: { kind, stored_name: stored.stored_name, sha256: stored.sha256, size: stored.size, public: mu.MATERIAL_KINDS[kind].publicDir },
  });
});

// GET materials：已上传素材清单（审计回放——含 sha256/kind/时间）
router.get('/config/center/materials', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const rows = getDB().prepare("SELECT admin_username, resource_id, details, created_at FROM admin_audit_log WHERE action = 'material_upload' ORDER BY id DESC LIMIT 100").all();
  return res.json({ code: 200, msg: 'success', data: { items: rows } });
});

// ───────────────────────── readiness/dashboard（P21：与 CLI 同一事实源） ─────────────────────────

// GET readiness：七检查项 + G1–G9 gate 三态（无敏感值——只含状态与稳定 reason 码）
router.get('/config/center/readiness', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  const { dashboardSummary } = require('../lib/readiness-dashboard');
  return res.json({ code: 200, msg: 'success', data: dashboardSummary(getDB(), process.env) });
});

// ───────────────────────── 验证动作（P22：显式点击才执行的本地验证面） ─────────────────────────

// POST verify：动作白名单（provider_health/channels_health/fx_check/cert_check/config_audit 本地 dry-run；
// real_* 恒 blocked——显示金额/目标/回滚/授权状态但不执行）
router.post('/config/center/verify', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('update')(req, res, next);
}, (req, res) => {
  const { runVerification } = require('../lib/verification-actions');
  const { action } = req.body || {};
  try {
    const out = runVerification(process.env, getDB(), String(action || ''), { group: (req.body || {}).group, channel: (req.body || {}).channel, admin: req.admin });
    return res.json({ code: 200, msg: 'success', data: out });
  } catch (e) {
    if (e.code === 'ERR_ACTION_UNKNOWN') return res.json({ code: 422, msg: e.message, data: null });
    throw e;
  }
});

// GET verify/evidence：验证证据（滚动 50 条，脱敏）
router.get('/config/center/verify/evidence', adminAuth, (req, res, next) => {
  req.params.table = 'config_center';
  return requirePermission('list')(req, res, next);
}, (req, res) => {
  let list = [];
  try {
    const row = getDB().prepare("SELECT value FROM track_settings WHERE key = 'verification_evidence'").get();
    if (row) list = JSON.parse(row.value);
  } catch { /* 缺省 */ }
  return res.json({ code: 200, msg: 'success', data: { items: list } });
});

module.exports = router;
