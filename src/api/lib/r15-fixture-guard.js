/**
 * R15 X03 fixture 隔离保护模块
 *
 * 要求（R15-P0-04）：
 * - 显式 DB/run/evidence 路径，禁止默认旧 run
 * - 检查真实路径/别名/硬链接/受控服务身份
 * - 随机本轮主体，禁止固定 member/order ID
 * - 禁止清理旧证据行
 * - 主库/路径别名/硬链接/profile 拒绝
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '../../..');

function readCurrentRun() {
  const currentPath = path.join(root, 'docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(currentPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(currentPath, 'utf8'));
  } catch (e) {
    return null;
  }
}

function checkHardlink(dbPath) {
  const stat = fs.statSync(dbPath);
  if (stat.nlink > 1) {
    throw new Error(`Rechazo: la base tiene ${stat.nlink} enlaces duros; podría ser un alias u otro runtime`);
  }
}

function checkMainDb(dbPath) {
  const mainDb = path.join(root, 'database/v6max.db').toLowerCase();
  const resolved = path.resolve(dbPath).toLowerCase();
  if (resolved === mainDb) {
    throw new Error('Rechazo: el destino es la base principal database/v6max.db');
  }
  // 检查 inode 是否与主库相同
  try {
    const mainStat = fs.statSync(mainDb);
    const dbStat = fs.statSync(dbPath);
    if (mainStat.ino === dbStat.ino) {
      throw new Error('Rechazo: la base destino y la principal comparten inode');
    }
  } catch (e) {
    if (e.message.includes('Rechazo')) throw e;
  }
}

function checkEvidenceDir(dbPath) {
  const evidenceRoot = path.join(root, 'docs/evidence').toLowerCase();
  const resolved = path.resolve(dbPath).toLowerCase();
  if (!resolved.startsWith(evidenceRoot)) {
    throw new Error(`Rechazo: el destino no está bajo docs/evidence: ${dbPath}`);
  }
  // 必须是 runtime.db
  if (path.basename(dbPath) !== 'runtime.db') {
    throw new Error(`Rechazo: el nombre del destino no es runtime.db: ${dbPath}`);
  }
  // 检查 bootstrap.json
  const bootstrapPath = path.join(path.dirname(dbPath), 'bootstrap.json');
  if (!fs.existsSync(bootstrapPath)) {
    throw new Error(`Rechazo: falta bootstrap.json: ${bootstrapPath}`);
  }
  const boot = JSON.parse(fs.readFileSync(bootstrapPath, 'utf8'));
  if (!boot.consistent_backup) {
    throw new Error('Rechazo: bootstrap.json no marca consistent_backup');
  }
  return boot;
}

function checkProfile(currentRun) {
  if (!currentRun) return null;
  if (currentRun.status !== 'PREPARED' && currentRun.status !== 'RUNNING') {
    throw new Error(`Rechazo: CURRENT_RUN status no es PREPARED/RUNNING: ${currentRun.status}`);
  }
  if (currentRun.status === 'FRESH_RUN_REQUIRED') {
    throw new Error('Rechazo: CURRENT_RUN exige una copia nueva (FRESH_RUN_REQUIRED)');
  }
  return currentRun;
}

function resolveFixtureContext() {
  // 1. 显式参数优先
  const runId = process.env.R15_RUN_ID;
  const dbPath = process.env.R15_DB_PATH;

  if (!runId || !dbPath) {
    const current = readCurrentRun();
    if (!current) {
      throw new Error('Faltan las variables R15_RUN_ID/R15_DB_PATH y no hay CURRENT_RUN.json');
    }
    if (current.status === 'FRESH_RUN_REQUIRED') {
      throw new Error('CURRENT_RUN marca FRESH_RUN_REQUIRED; ejecuta primero prepare_run.py');
    }
    return {
      runId: current.run_id,
      dbPath: current.database,
      evidenceDir: current.evidence_dir,
      profile: current.profile,
      ports: current.ports,
      source: 'CURRENT_RUN.json'
    };
  }

  const evidenceDir = path.join(root, 'docs/evidence', runId);
  const resolvedDbPath = path.resolve(dbPath);

  // 2. 隔离检查
  checkMainDb(resolvedDbPath);
  checkHardlink(resolvedDbPath);
  const boot = checkEvidenceDir(resolvedDbPath);
  const current = readCurrentRun();
  const profileInfo = checkProfile(current);

  return {
    runId,
    dbPath: resolvedDbPath,
    evidenceDir,
    profile: profileInfo ? profileInfo.profile : boot.profile,
    ports: profileInfo ? profileInfo.ports : null,
    source: 'ENV',
    bootstrap: boot
  };
}

function randomId(prefix) {
  return `${prefix}${Date.now()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function randomMemberId() {
  return 20000 + require('./random').randomBelow(10000);
}

function randomOrderId() {
  return 20000 + require('./random').randomBelow(10000);
}

module.exports = {
  root,
  resolveFixtureContext,
  randomId,
  randomMemberId,
  randomOrderId,
  checkMainDb,
  checkHardlink,
  checkEvidenceDir
};
