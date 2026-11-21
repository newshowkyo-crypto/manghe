/**
 * 数据库连接模块
 * 
 * R8修复：
 * 1. DB_PATH 相对路径基于项目根目录（src/api 的上两级）解析，而非 lib 目录
 * 2. 与 start.js/backup.js/restore.js 路径解析保持一致
 * 3. 打印实际使用的数据库路径用于身份核验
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

// MX 二开：MX_DB_PATH 优先（独立库 blindbox-mx.db），未设置时保持原行为，不污染原测试库
const dbPath = resolveDbPath(process.env.MX_DB_PATH || process.env.DB_PATH || 'database/v6max.db');
const schemaPath = path.resolve(__dirname, '../../../database/schema.sql');

let db = null;

function getDB() {
  if (!db) {
    // 确保数据库目录存在
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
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
};
