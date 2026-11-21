/**
 * 数据库配置
 */

const path = require('path');

const config = {
  // 数据库路径
  dbPath: process.env.DB_PATH || path.resolve(__dirname, '../../data/runtime.db'),
  
  // 数据库选项
  options: {
    verbose: process.env.NODE_ENV === 'development' ? console.log : undefined,
    fileMustExist: false,
  },
  
  // 连接池配置（MySQL迁移时使用）
  pool: {
    min: 2,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  },
  
  // 备份配置
  backup: {
    enabled: process.env.BACKUP_ENABLED === 'true',
    interval: process.env.BACKUP_INTERVAL || '24h',
    retention: process.env.BACKUP_RETENTION || '7d',
    path: process.env.BACKUP_PATH || path.resolve(__dirname, '../../backups'),
  },
};

module.exports = config;
