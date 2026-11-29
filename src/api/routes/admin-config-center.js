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
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const inventory = require('../lib/config-inventory');
const { stateOf } = require('../lib/config-model');

const router = express.Router();

// P01 盘点 → 后台索引（一次构建；secret/sensitive/internal 的可见性在 visibilityFor）
function centerIndex(db) {
  const rows = [];
  for (const item of inventory.CONFIG_INVENTORY) {
    const visibility = inventory.visibilityFor(item);
    const state = visibility === 'hidden'
      ? 'unconfigured' // 服务器内部参数不进后台——恒不可见状态
      : stateOf(db, { key: item.key, store: item.store, sensitivity: item.sensitivity, validate: undefined });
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

module.exports = router;
