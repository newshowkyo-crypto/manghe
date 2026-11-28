/**
 * 数据库连接模块
 * 
 * R8修复：
 * 1. DB_PATH 相对路径基于项目根目录（src/api 的上两级）解析，而非 lib 目录
 * 2. 与 start.js/backup.js/restore.js 路径解析保持一致
 * 3. 打印实际使用的数据库路径用于身份核验
 *
 * G-90（N52）：不设默认库路径——MX_DB_PATH / DB_PATH 都没有时，
 * getDB() 在打开任何文件之前报错。旧缺省链（MX_DB_PATH || DB_PATH || 库目录缺省文件）已废止。
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// 路径规范化：相对路径基于项目根目录（src/api 的上两级）
// 这样 DB_PATH=docs/evidence/xxx/runtime.db 会解析为 E:/逆向/1/docs/evidence/xxx/runtime.db
// 而不是 E:/逆向/1/src/api/docs/evidence/xxx/runtime.db
function resolveDbPath(dbPath) {
  if (!dbPath) return null;
  if (path.isAbsolute(dbPath)) return dbPath;
  // 相对于项目根目录（src/api 的上两级）
  return path.resolve(__dirname, '../../../', dbPath);
}

// MX 二开：库路径治理（G-90）——只认显式指定的 MX_DB_PATH / DB_PATH，不设任何默认库路径。
// 两个变量都没有时，getDB() 在打开任何文件之前报错；不再回落库目录里的任何缺省文件。
// L01：缺失时不抛裸异常——以结构化方式打印原因并 process.exit(90)（与 docs/LOOP-K/review-tools/db-tripwire.cjs
// 的「试图打开受保护库」同一退出码约定；清洁检出里所有入口不带库路径运行都得到同一个可判定结果）。
// 测试路径：resolveDbPathFromEnv(env) 保持可测（throw 不变）；仅模块加载路径（process.env 直取）走 exit。
function resolveDbPathFromEnv(env) {
  const raw = env.MX_DB_PATH || env.DB_PATH;
  if (!raw) {
    const e = new Error('ERR_NO_DB_PATH: MX_DB_PATH is required (no default db path, G-90)');
    e.code = 'ERR_NO_DB_PATH';
    throw e;
  }
  return resolveDbPath(raw);
}

const dbPath = (() => {
  try {
    return resolveDbPathFromEnv(process.env);
  } catch (e) {
    if (e.code === 'ERR_NO_DB_PATH' && !process.env.V6_DB_PATH_SOFT_FAIL) {
      // 打开任何库之前退出；诊断打印到 stderr（与守卫/tripwire 的输出通道一致）
      console.error('未指定 MX_DB_PATH：拒绝使用默认库路径（G-90——请显式设置 MX_DB_PATH 指向目标库文件）');
      process.exit(90);
    }
    throw e;
  }
})();
const schemaPath = path.resolve(__dirname, '../../../database/schema.sql');

let db = null;

function getDB() {
  if (!db) {
    // G-90：打开任何文件之前再查一次——防止模块加载后才改坏/清掉环境变量
    if (!dbPath) {
      console.error('未指定 MX_DB_PATH：拒绝使用默认库路径（G-90——请显式设置 MX_DB_PATH 指向目标库文件）');
      process.exit(90);
    }
    // 确保数据库目录存在
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000'); // L69（G-100b）：高延迟/锁冲突容忍——并发写等待 5s 而非立即 SQLITE_BUSY
  }
  return db;
}

function init() {
  const database = getDB();
  
  // 检查是否需要初始化
  const tables = database.prepare(`
    SELECT name FROM sqlite_master WHERE type='table' AND name='member'
  `).all();
  
  if (tables.length === 0) {
    console.log('Initializing database...');
    const schema = fs.readFileSync(schemaPath, 'utf-8');
    database.exec(schema);
    console.log('Database initialized successfully');
  } else {
    console.log('Database already initialized');
  }
  
  return database;
}

function close() {
  if (db) {
    db.close();
    db = null;
  }
}

module.exports = {
  getDB,
  init,
  close,
  dbPath,
  resolveDbPath,
  resolveDbPathFromEnv,
};
