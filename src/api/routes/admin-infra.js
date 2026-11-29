/**
 * LOOP-Q Q13/Q18：基础设施运营中心 API——KMS 健康、备份配置、agent 状态、DNS 探测。
 * 全部只读/配置面；真实执行属部署层（Q14 协议）。权限：config_center.*（读写分立）+ 审计。
 */
'use strict';
const express = require('express');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const { kmsHealth } = require('../lib/q-kms');
const { readBackupConfig, configureBackup } = require('../lib/q-backup-console');
const { dnsProbe } = require('../lib/q-dns-tls');

const router = express.Router();
const as = (resource, action) => (req, res, next) => {
  req.params.table = resource;
  return requirePermission(action)(req, res, () => audit(action)(req, res, next));
};

// GET infra/kms：健康面（key_id 指纹/轮换窗口/vault 探针）——key 永不回显
router.get('/infra/kms', adminAuth, as('config_center', 'list'), (req, res) => {
  return res.json({ code: 200, msg: 'success', data: kmsHealth(process.env, { db: getDB() }) });
});

// GET infra/backup：备份配置读取
router.get('/infra/backup', adminAuth, as('config_center', 'list'), (req, res) => {
  return res.json({ code: 200, msg: 'success', data: readBackupConfig(getDB()) });
});

// POST infra/backup：备份配置保存（protected 路径拒绝在 lib 层）
router.post('/infra/backup', adminAuth, as('config_center', 'update'), (req, res) => {
  try {
    const cfg = configureBackup(getDB(), req.body || {});
    require('../lib/audit').logEvent(getDB(), {
      req, admin: req.admin, action: 'backup_config', resource: 'config_center', resourceId: 'backup',
      details: { enabled: cfg.enabled, interval_hours: cfg.interval_hours, retention_days: cfg.retention_days, outcome: 'success' },
    });
    return res.json({ code: 200, msg: 'success', data: cfg });
  } catch (e) {
    if (e.code === 'ERR_BACKUP_PROTECTED' || e.code === 'ERR_BACKUP_CONFIG') return res.json({ code: 422, msg: e.message, data: null });
    throw e;
  }
});

// GET infra/agent：部署代理配置状态（只回布尔——URL/token 是 server-only）
router.get('/infra/agent', adminAuth, as('config_center', 'list'), (req, res) => {
  return res.json({ code: 200, msg: 'success', data: { configured: !!(process.env.DEPLOY_AGENT_URL && process.env.DEPLOY_AGENT_TOKEN) } });
});

// POST infra/dns-probe：DNS 探测（协议形状如实；探测≠变更）
router.post('/infra/dns-probe', adminAuth, as('config_center', 'update'), async (req, res) => {
  const host = String((req.body || {}).host || '').trim();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(host)) {
    return res.json({ code: 422, msg: 'ERR_BAD_HOST: dominio inválido', data: null });
  }
  const r = await dnsProbe(host, { timeoutMs: 2000 });
  require('../lib/audit').logEvent(getDB(), {
    req, admin: req.admin, action: 'dns_probe', resource: 'config_center', resourceId: host,
    details: { resolved: r.resolved, outcome: 'success' },
  });
  return res.json({ code: 200, msg: 'success', data: r });
});

module.exports = router;
