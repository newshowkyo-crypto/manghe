/**
 * L11 健康/就绪探针——liveness 与 readiness 分离：
 *
 * GET /health  → liveness：进程活着即可 200；不查库、不查 provider、不依赖任何外部服务。
 *                探针失败 = 进程死/挂死 → 编排器重启容器。永不返回 H5（挂在 API 服务上，nginx = /health 精确转发）。
 * GET /ready   → readiness：只有真正「能服务」才 200。逐项检查：
 *                (1) 库可写（写探测事务回滚）；(2) 迁移台账不落后（mx_schema_migration
 *                行数 = migrations 目录文件数，L02 的台账）；(3) 库已初始化（admin/member 表）；
 *                (4) provider 配置状态（生产下模拟通道=未就绪；非生产如实上报不阻塞）。
 *                任一项失败 → 503 + 脱敏 reasons（稳定诊断码，不泄露密钥/SQL/绝对路径）。
 *
 * 本路由不经 index.js 挂载（index.js 有自己的 /health liveness 端点，行为一致）；
 * 由测试与编排以子应用或独立端口方式使用：app.use(require('./routes/health')) 的宿主决定路径前缀。
 */

const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();

const STARTED_AT = Date.now();

/** liveness：无外部依赖 */
router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), uptime_s: Math.round((Date.now() - STARTED_AT) / 1000) });
});

router.get('/live', (req, res) => {
  res.json({ status: 'alive', timestamp: new Date().toISOString() });
});

/** 迁移台账是否落后（L02 台账）；true=落后或缺表 */
function migrationsLagging(db) {
  try {
    const dir = path.resolve(__dirname, '../migrations');
    const expected = fs.readdirSync(dir).filter((f) => /^\d{3}_.*\.js$/.test(f)).length;
    const row = db.prepare('SELECT count(*) c FROM mx_schema_migration').get();
    return { lagging: row.c !== expected, recorded: row.c, expected };
  } catch (e) {
    return { lagging: true, recorded: null, expected: null };
  }
}

/** 库可写探测：开事务→写临时表→回滚。只读库/磁盘满在此失败。 */
function dbWritable(db) {
  try {
    db.exec('BEGIN IMMEDIATE');
    db.exec('CREATE TABLE IF NOT EXISTS mx_probe_writable (x)');
    db.exec('INSERT INTO mx_probe_writable VALUES (1)');
    db.exec('ROLLBACK');
    return true;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* 无事务可回滚 */ }
    return false;
  }
}

/** provider 配置状态（脱敏）：生产下模拟通道未关 → blocking；非生产只报告形态 */
function providerStatus(env) {
  const isProd = env.NODE_ENV === 'production';
  const items = [];
  try {
    const sms = require('../services/sms').config();
    items.push({ name: 'sms', mock: sms.unavailable ? null : !!sms.mock });
  } catch { items.push({ name: 'sms', mock: null }); }
  try {
    const tpl = require('../services/3pl');
    items.push({ name: 'shipping', mock: tpl.mode() === 'mock' ? true : tpl[tpl.mode()].ready() ? false : null });
  } catch { items.push({ name: 'shipping', mock: null }); }
  try {
    const payout = require('../services/payout');
    items.push({ name: 'payout', mock: payout.mode() !== 'real' ? true : payout.real.ready() ? false : null });
  } catch { items.push({ name: 'payout', mock: null }); }
  // 生产 readiness 要求全部真实态；非生产不阻塞（如实报告）
  const blocking = isProd && items.some((i) => i.mock !== false);
  return { items, blocking };
}

/** readiness 检查核心（可测）：返回 { ready, reasons, providers }——reasons 是脱敏诊断码（西语摘要，G-61） */
function readinessCore(env, db) {
  const reasons = [];
  if (!db) {
    reasons.push('DB_UNAVAILABLE: base de datos no disponible (ruta de BD no configurada o no se pudo abrir)');
  } else {
    if (!dbWritable(db)) reasons.push('DB_READONLY: la base de datos es de solo lectura o la prueba de escritura fallo');
    const mig = migrationsLagging(db);
    if (mig.lagging) reasons.push(`MIGRATIONS_LAGGING: bitacora de migraciones desactualizada (recorded=${mig.recorded} expected=${mig.expected})`);
    try {
      const t = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name IN ('admin','member')").get().c;
      if (t < 2) reasons.push('DB_NOT_INITIALIZED: base de datos sin inicializar (faltan tablas admin/member)');
    } catch { reasons.push('DB_CHECK_FAILED: fallo en la verificacion de esquema'); }
  }
  const prov = providerStatus(env);
  if (prov.blocking) {
    const mockNames = prov.items.filter((i) => i.mock !== false).map((i) => i.name).join(',');
    reasons.push('PROVIDERS_MOCK_IN_PROD: canales simulados activos en produccion (' + mockNames + ')');
  }
  return { ready: reasons.length === 0, reasons, providers: prov.items.map((i) => ({ name: i.name, mode: i.mock === false ? 'real' : (i.mock === true ? 'mock' : 'unknown') })) };
}

/** readiness：能服务才 200 */
router.get('/ready', (req, res) => {
  let db = null;
  try { db = require('../lib/db').getDB(); } catch { /* 未配置库路径等 */ }
  const r = readinessCore(process.env, db);
  if (!r.ready) {
    return res.status(503).json({ status: 'not-ready', reasons: r.reasons, timestamp: new Date().toISOString() });
  }
  res.json({ status: 'ready', timestamp: new Date().toISOString(), providers: r.providers });
});

module.exports = router;
// 供测试直接调用（行为测试走真实 HTTP，这里导出内部函数便于边界单测）
module.exports._internals = { migrationsLagging, dbWritable, providerStatus, readinessCore };
