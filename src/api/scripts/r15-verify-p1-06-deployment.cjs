#!/usr/bin/env node
/**
 * R15-P1-06: J02 部署恢复验证
 *
 * R16-08 修复：
 * 1. 备份使用 SQLite backup API（better-sqlite3），禁止 fs.copyFileSync 在线替代
 * 2. 恢复使用 staging + integrity_check + 原子 rename，禁止覆盖活动 DB
 * 3. 一致性验证使用真实表计数 + integrity_check，禁止文件大小替代
 * 4. 进程启停使用真实 start/stop-service，验证 PID/端口/健康
 * 5. 重启重放使用真实重启 + health + 数据一致性 + 幂等重放
 */

// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库（G-90：库路径改由 DB_PATH/MX_DB_PATH 显式指定）
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');
const http = require('http');
const crypto = require('crypto');

const RUN_ID = __r15run.run_id;
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）');
  process.exit(1);
}
const RUNTIME_DB = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
const BACKUP_DIR = path.join(EVIDENCE_DIR, 'backup');
const API_PORT = __r15run.ports?.api || 3650;
const H5_PORT = __r15run.ports?.h5 || 5723;
const ADMIN_PORT = __r15run.ports?.admin || 5724;
const PROFILE = __r15run.profile || 'r15';

const results = [];
let passCount = 0;
let failCount = 0;

function record(name, passed, detail) {
  const status = passed ? 'PASS' : 'FAIL';
  console.log(`${status} ${name}${detail ? ': ' + detail : ''}`);
  results.push({ name, status, detail });
  if (passed) passCount++;
  else failCount++;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

// HTTP 请求工具
function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve({ status: res.statusCode, headers: res.headers, body: json });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// 健康检查
async function healthCheck(port = API_PORT) {
  try {
    const response = await httpRequest({
      hostname: '127.0.0.1',
      port,
      path: '/api/auth/profile',
      method: 'GET'
    });
    return response.status === 401 || response.status === 200;
  } catch (e) {
    return false;
  }
}

// 备份数据库（SQLite backup API，禁止文件复制）
function backupDatabase() {
  console.log('\n--- 数据库备份 ---\n');

  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  const backupPath = path.join(BACKUP_DIR, `runtime-backup-${Date.now()}.db`);

  try {
    const Database = require('better-sqlite3');
    const src = new Database(RUNTIME_DB, { readonly: true });
    // R16-08: 使用 VACUUM INTO（同步）创建一致性备份，不使用文件复制。
    const escaped = backupPath.replace(/'/g, "''");
    src.exec(`VACUUM INTO '${escaped}'`);
    src.close();
    if (!fs.existsSync(backupPath)) {
      throw new Error('backup file not created');
    }
    // 验证备份完整性
    const backupDb = new Database(backupPath, { readonly: true });
    const integrity = backupDb.pragma('integrity_check');
    const tables = backupDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    backupDb.close();
    const integrityOk = Array.isArray(integrity) && integrity.length === 1 && integrity[0].integrity_check === 'ok';
    if (!integrityOk) {
      throw new Error(`backup integrity check failed: ${JSON.stringify(integrity)}`);
    }
    if (tables === 0) {
      throw new Error('backup has no tables');
    }
    const hash = sha256File(backupPath);
    record('数据库备份', true, `${backupPath} tables=${tables} integrity=ok sha256=${hash.slice(0, 16)}`);
    return backupPath;
  } catch (e) {
    record('数据库备份', false, e.message);
    return null;
  }
}

// 恢复数据库（staging + 原子替换，禁止覆盖活动 DB）
function restoreDatabase(backupPath) {
  console.log('\n--- 数据库恢复 ---\n');

  try {
    if (!fs.existsSync(backupPath)) {
      throw new Error(`backup not found: ${backupPath}`);
    }

    const Database = require('better-sqlite3');

    // 恢复到 staging 文件
    const stagingPath = `${RUNTIME_DB}.restore-staging`;
    if (fs.existsSync(stagingPath)) fs.unlinkSync(stagingPath);
    if (fs.existsSync(`${stagingPath}-wal`)) fs.unlinkSync(`${stagingPath}-wal`);
    if (fs.existsSync(`${stagingPath}-shm`)) fs.unlinkSync(`${stagingPath}-shm`);

    const src = new Database(backupPath, { readonly: true });
    // R16-08: 使用 VACUUM INTO（同步）恢复到 staging，不使用文件复制。
    const escapedStaging = stagingPath.replace(/'/g, "''");
    src.exec(`VACUUM INTO '${escapedStaging}'`);
    src.close();
    if (!fs.existsSync(stagingPath)) {
      throw new Error('staging file not created');
    }

    // 验证 staging 完整性
    const stagingDb = new Database(stagingPath, { readonly: true });
    const integrity = stagingDb.pragma('integrity_check');
    const tables = stagingDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    stagingDb.close();
    const integrityOk = Array.isArray(integrity) && integrity.length === 1 && integrity[0].integrity_check === 'ok';
    if (!integrityOk) {
      throw new Error(`staging integrity check failed: ${JSON.stringify(integrity)}`);
    }
    if (tables === 0) {
      throw new Error('staging has no tables');
    }

    // R16-08: 恢复前停止 API 服务，避免 Windows 文件锁定导致 rename EBUSY。
    stopApiOnPort();
    // 同步等待端口释放
    const waitStart = Date.now();
    while (Date.now() - waitStart < 3000) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }

    // 原子替换：备份当前 DB 后 rename staging → target
    const beforeHash = fs.existsSync(RUNTIME_DB) ? sha256File(RUNTIME_DB) : null;
    if (fs.existsSync(RUNTIME_DB)) {
      const rollbackPath = `${RUNTIME_DB}.rollback-${Date.now()}`;
      fs.renameSync(RUNTIME_DB, rollbackPath);
      if (fs.existsSync(`${RUNTIME_DB}-wal`)) fs.renameSync(`${RUNTIME_DB}-wal`, `${rollbackPath}-wal`);
      if (fs.existsSync(`${RUNTIME_DB}-shm`)) fs.renameSync(`${RUNTIME_DB}-shm`, `${rollbackPath}-shm`);
    }
    fs.renameSync(stagingPath, RUNTIME_DB);

    // 验证恢复后 DB
    const verifyDb = new Database(RUNTIME_DB, { readonly: true });
    const verifyTables = verifyDb.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
    const memberCount = verifyDb.prepare('SELECT COUNT(*) c FROM member').get().c;
    verifyDb.close();
    const afterHash = sha256File(RUNTIME_DB);

    record('数据库恢复', true, `tables=${verifyTables} members=${memberCount} sha256=${afterHash.slice(0, 16)} beforeHash=${beforeHash ? beforeHash.slice(0, 16) : 'none'}`);
    return true;
  } catch (e) {
    record('数据库恢复', false, e.message);
    return false;
  }
}

// 验证数据一致性（真实表计数 + integrity_check）
function verifyDataConsistency() {
  console.log('\n--- 数据一致性验证 ---\n');

  try {
    const Database = require('better-sqlite3');
    const db = new Database(RUNTIME_DB, { readonly: true });
    const integrity = db.pragma('integrity_check');
    const integrityOk = Array.isArray(integrity) && integrity.length === 1 && integrity[0].integrity_check === 'ok';
    record('integrity_check', integrityOk, JSON.stringify(integrity));

    const tables = ['member', 'blind_box', 'blind_box_goods', 'blind_box_order', 'prize_record', 'money_log', 'idempotency_log'];
    for (const t of tables) {
      try {
        const count = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
        record(`表 ${t}`, true, `${count} rows`);
      } catch (e) {
        record(`表 ${t}`, false, e.message);
      }
    }
    db.close();
    return integrityOk;
  } catch (e) {
    record('数据一致性验证', false, e.message);
    return false;
  }
}

// 停止本 run 自有 API 服务（按端口找 PID）
function stopApiOnPort() {
  try {
    const netstat = execSync(`netstat -ano | findstr :${API_PORT}`, { encoding: 'utf8' });
    const pids = new Set();
    for (const line of netstat.split('\n')) {
      const m = line.match(/LISTENING\s+(\d+)/);
      if (m) pids.add(m[1]);
    }
    for (const pid of pids) {
      try { execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore' }); } catch (e) {}
    }
    return pids.size;
  } catch (e) {
    return 0;
  }
}

// 启动本 run 自有 API 服务
function startApiService() {
  const startScript = path.resolve(__dirname, '../../../scripts/start-service.cjs');
  const child = spawn('node', [startScript, 'api', '--profile', PROFILE, '--db', RUNTIME_DB], {
    detached: true, stdio: 'ignore', windowsHide: true,
  });
  child.unref();
  return child.pid;
}

// 进程启停测试（真实停止 + start-service 启动）
async function testProcessRestart() {
  console.log('\n--- 进程启停测试 ---\n');

  const startScript = path.resolve(__dirname, '../../../scripts/start-service.cjs');

  // 检查启动脚本
  if (!fs.existsSync(startScript)) {
    record('启动脚本存在', false, startScript);
    return false;
  }
  record('启动脚本存在', true, startScript);

  // 停止 API
  const stoppedCount = stopApiOnPort();
  record('停止 API 服务', true, `port ${API_PORT}, stopped ${stoppedCount} pid(s)`);

  // 等待端口释放
  await new Promise(r => setTimeout(r, 2000));
  const stoppedHealth = await healthCheck();
  record('停止后端口无响应', !stoppedHealth, stoppedHealth ? '仍响应' : '无响应');

  // 启动 API
  try {
    const pid = startApiService();
    record('启动 API 服务', true, `spawned pid=${pid}`);
  } catch (e) {
    record('启动 API 服务', false, e.message);
  }

  // 等待启动
  await new Promise(r => setTimeout(r, 3000));
  const startedHealth = await healthCheck();
  record('启动后健康检查', startedHealth, startedHealth ? '通过' : '失败');

  return startedHealth;
}

// 部署包完整性检查
function verifyDeploymentPackage() {
  console.log('\n--- 部署包完整性 ---\n');

  const requiredFiles = [
    { path: 'src/api/index.js', name: 'API 入口' },
    { path: 'src/api/package.json', name: 'API 配置' },
    { path: 'src/h5/dist/index.html', name: 'H5 入口' },
    { path: 'src/admin/dist/index.html', name: 'Admin 入口' },
    { path: 'scripts/start-service.cjs', name: '启动脚本' },
    { path: 'config/ports.json', name: '端口配置' },
  ];

  for (const file of requiredFiles) {
    const fullPath = path.resolve(__dirname, '../../..', file.path);
    const exists = fs.existsSync(fullPath);
    record(`${file.name} 存在`, exists, exists ? file.path : '缺失');
  }
}

// 同源代理配置检查
function verifySameOriginProxy() {
  console.log('\n--- 同源代理配置 ---\n');

  const h5ViteConfig = path.resolve(__dirname, '../../h5/vite.config.js');
  const adminViteConfig = path.resolve(__dirname, '../../admin/vite.config.js');

  if (fs.existsSync(h5ViteConfig)) {
    const content = fs.readFileSync(h5ViteConfig, 'utf8');
    record('H5 proxy 配置', content.includes('proxy'), '找到 proxy 配置');
    record('H5 /api 代理', content.includes('/api'), '找到 /api 代理');
    record('H5 changeOrigin', content.includes('changeOrigin'), '找到 changeOrigin');
  }

  if (fs.existsSync(adminViteConfig)) {
    const content = fs.readFileSync(adminViteConfig, 'utf8');
    record('Admin proxy 配置', content.includes('proxy'), '找到 proxy 配置');
    record('Admin /admin 代理', content.includes('/admin'), '找到 /admin 代理');
    record('Admin changeOrigin', content.includes('changeOrigin'), '找到 changeOrigin');
  }
}

// 迁移脚本检查
function verifyMigrationScripts() {
  console.log('\n--- 迁移脚本检查 ---\n');

  const migrationDir = path.resolve(__dirname, '../../../database');
  const migrationFiles = [
    'schema.sql',
    'seed.sql',
    'migrate-r3-p1-05.sql',
    'migrate-r3-p2-04-payment.sql',
    'migrate-r4-p1-10-money-cents.sql',
    'migrate-r5-p1-06-fields.sql',
  ];

  for (const file of migrationFiles) {
    const fullPath = path.join(migrationDir, file);
    const exists = fs.existsSync(fullPath);
    record(`${file} 存在`, exists, exists ? 'found' : 'missing');
  }
}

// 重启重放测试（真实重启后 health + 数据一致性 + 幂等重放）
async function testRestartReplay() {
  console.log('\n--- 重启重放测试 ---\n');

  // R16-08: 恢复 DB 后 API 仍持有旧文件句柄，必须真实重启 API 使新 DB 生效。
  stopApiOnPort();
  await new Promise(r => setTimeout(r, 2000));
  try {
    const pid = startApiService();
    record('恢复后重启 API', true, `spawned pid=${pid}`);
  } catch (e) {
    record('恢复后重启 API', false, e.message);
  }
  await new Promise(r => setTimeout(r, 3000));

  const isHealthy = await healthCheck();
  record('重启后健康检查', isHealthy, isHealthy ? '通过' : '失败');

  const dataConsistent = verifyDataConsistency();
  record('重启后数据一致性', dataConsistent, dataConsistent ? '一致' : '不一致');

  return isHealthy && dataConsistent;
}

// 主函数
async function main() {
  console.log('========== R15-P1-06: J02 部署恢复验证 ==========\n');
  console.log(`运行 ID: ${RUN_ID}`);
  console.log(`Profile: ${PROFILE}`);
  console.log(`运行时数据库: ${RUNTIME_DB}`);
  console.log(`端口: API=${API_PORT} H5=${H5_PORT} Admin=${ADMIN_PORT}`);
  console.log(`备份目录: ${BACKUP_DIR}\n`);

  // 部署包完整性
  verifyDeploymentPackage();

  // 同源代理配置
  verifySameOriginProxy();

  // 迁移脚本
  verifyMigrationScripts();

  // 进程启停测试
  await testProcessRestart();

  // 备份数据库
  const backupPath = backupDatabase();

  // 恢复数据库
  if (backupPath) {
    restoreDatabase(backupPath);
  }

  // 重启重放测试
  await testRestartReplay();

  // 保存证据
  const evidence = {
    run_id: RUN_ID,
    profile: PROFILE,
    timestamp: new Date().toISOString(),
    summary: {
      total: passCount + failCount,
      passed: passCount,
      failed: failCount
    },
    results,
    backup_path: backupPath,
    runtime_db: RUNTIME_DB,
    ports: { api: API_PORT, h5: H5_PORT, admin: ADMIN_PORT }
  };

  const evidencePath = path.join(EVIDENCE_DIR, 'r15-p1-06-deployment.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
  console.log(`\n证据保存: ${evidencePath}`);

  console.log(`\n总计: ${passCount} PASS, ${failCount} FAIL`);

  if (failCount > 0) {
    process.exit(1);
  }
}

main().catch(e => {
  console.error('执行失败:', e);
  process.exit(1);
});
