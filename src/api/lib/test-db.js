/**
 * 测试数据库配置
 * R4-P2-01: 测试隔离安全加固
 * 
 * 修复：
 * - 使用 SQLite backup API 创建一致快照（而非 fs.copyFileSync）
 * - 校验目标路径确在独立 run 根且不等于主库
 * - 清理只允许当前 run 创建的测试库
 * - 禁止直接操作主库
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');

// G-90（N52）：快照源不再缺省指向库目录里的库——必须显式指定 MX_DB_PATH/DB_PATH；
// 未指定时 createTestDb 走「空库」分支（隔离夹具自建表，不依赖上游库）。
const MAIN_DB_PATH = (process.env.MX_DB_PATH || process.env.DB_PATH)
  ? path.resolve(process.env.MX_DB_PATH || process.env.DB_PATH)
  : null;
const TEST_DB_DIR = path.resolve(__dirname, '../tests/fixtures');

// 生成唯一的 run ID
const RUN_ID = crypto.randomUUID();
const RUN_DIR = path.join(TEST_DB_DIR, `run-${RUN_ID}`);
const TEST_DB_PATH = path.join(RUN_DIR, 'test.db');

/**
 * 校验路径不在主库目录
 */
function assertNotMainDb(dbPath) {
  const resolved = path.resolve(dbPath);
  const mainDir = path.dirname(MAIN_DB_PATH);
  const mainPath = path.resolve(MAIN_DB_PATH);
  
  if (resolved === mainPath) {
    throw new Error(`Prohibido probar contra la base principal: ${resolved}`);
  }
  
  // 检查是否在主库目录内
  if (resolved.startsWith(mainDir + path.sep)) {
    throw new Error(`Prohibido crear bases de prueba dentro del directorio de la base principal: ${resolved}`);
  }
  
  return resolved;
}

/**
 * 获取测试数据库路径
 */
function getTestDbPath(options = {}) {
  if (options.useMainDb) {
    throw new Error('¡Prohibido probar contra la base principal! Usa una copia aislada.');
  }
  return options.dbPath || TEST_DB_PATH;
}

/**
 * 创建测试数据库副本（使用 SQLite backup API）
 */
function createTestDb(options = {}) {
  const destPath = options.dbPath || TEST_DB_PATH;
  
  // 安全校验
  assertNotMainDb(destPath);
  
  // 确保目录存在
  const destDir = path.dirname(destPath);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }
  
  // 如果测试库已存在且未强制重建，直接返回
  if (fs.existsSync(destPath) && !options.force) {
    return destPath;
  }
  
  // 使用 SQLite backup API 创建一致快照
  if (MAIN_DB_PATH && fs.existsSync(MAIN_DB_PATH)) {
    const sourceDb = new Database(MAIN_DB_PATH);
    
    try {
      // 使用 VACUUM INTO 创建一致快照（不依赖 backup API）
      sourceDb.exec(`VACUUM INTO '${destPath.replace(/'/g, "''")}'`);
    } finally {
      sourceDb.close();
    }
  } else {
    // 如果主库不存在，创建空库
    const db = new Database(destPath);
    db.close();
  }
  
  return destPath;
}

/**
 * 创建内存测试数据库
 */
function createMemoryDb() {
  const db = new Database(':memory:');
  return db;
}

/**
 * 清理测试数据库（只允许清理当前 run 创建的库）
 */
function cleanupTestDb(dbPath) {
  const targetPath = dbPath || TEST_DB_PATH;
  const resolved = path.resolve(targetPath);
  
  // 安全校验：不允许清理主库
  assertNotMainDb(resolved);
  
  // 只允许清理当前 run 目录下的文件
  if (!resolved.startsWith(RUN_DIR)) {
    throw new Error(`Prohibido limpiar una base de prueba que no es del run actual: ${resolved}`);
  }
  
  if (fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
    // 清理 WAL 和 SHM 文件
    for (const suffix of ['-wal', '-shm']) {
      const auxPath = resolved + suffix;
      if (fs.existsSync(auxPath)) {
        fs.unlinkSync(auxPath);
      }
    }
  }
}

/**
 * 清理当前 run 的所有测试文件
 */
function cleanupRun() {
  if (fs.existsSync(RUN_DIR)) {
    fs.rmSync(RUN_DIR, { recursive: true, force: true });
  }
}

module.exports = {
  MAIN_DB_PATH,
  TEST_DB_PATH,
  TEST_DB_DIR,
  RUN_ID,
  RUN_DIR,
  getTestDbPath,
  createTestDb,
  createMemoryDb,
  cleanupTestDb,
  cleanupRun,
  assertNotMainDb,
};
