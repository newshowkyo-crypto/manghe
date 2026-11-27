#!/usr/bin/env node
/**
 * R8 安全启动脚本
 * 
 * 修复：
 * 1. DB_PATH 路径规范化（相对路径基于项目根目录而非 lib 目录）
 * 2. 支持 V6_PROFILE 从 config/ports.json 读取端口
 * 3. 记录 PID 到文件用于精确停止
 * 4. 启动前验证 DB_PATH 身份（非主库）
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// 路径规范化：相对路径基于项目根目录
function resolveDbPath(dbPath) {
  if (!dbPath) return null;
  if (path.isAbsolute(dbPath)) return dbPath;
  // __dirname = src/api/scripts → ../../../ 到项目根
  return path.resolve(__dirname, '../../../', dbPath);
}

// G-90：不设默认库路径——未显式指定 MX_DB_PATH 即报错退出
const DB_PATH = resolveDbPath(process.env.MX_DB_PATH);
if (!DB_PATH) {
  console.error('未指定 MX_DB_PATH：启动脚本拒绝运行（G-90，不设默认库路径）');
  process.exit(1);
}
const portProfiles = require('../../../config/ports.json');
const portGroup = portProfiles[process.env.V6_PROFILE || 'dev'];
if (!portGroup) {
  console.error(`Unknown V6_PROFILE: ${process.env.V6_PROFILE}`);
  process.exit(1);
}
const API_PORT = process.env.PORT || portGroup.api;

// 验证不是主库（仅当 NODE_ENV 不是 production 时）
const mainDbPath = path.resolve(__dirname, '../../../database/v6max.db');
if (process.env.NODE_ENV !== 'production' && DB_PATH.toLowerCase() === mainDbPath.toLowerCase()) {
  console.error('ERROR: Refusing to start with main database in non-production mode');
  console.error(`  DB_PATH: ${DB_PATH}`);
  console.error('  Use a test copy for development');
  process.exit(1);
}

console.log(`Starting API server on port ${API_PORT}...`);
console.log(`Database: ${DB_PATH}`);
console.log(`Profile: ${process.env.V6_PROFILE || 'dev'}`);

const server = spawn('node', [path.join(__dirname, '../index.js')], {
  stdio: 'inherit',
  env: { ...process.env, PORT: API_PORT, DB_PATH, MX_DB_PATH: DB_PATH }
});

// 记录 PID 用于精确停止
const pidFile = path.join(__dirname, '../../../.api-pid');
fs.writeFileSync(pidFile, String(server.pid));
console.log(`PID: ${server.pid} (recorded to ${pidFile})`);

server.on('error', (error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});

server.on('exit', (code) => {
  console.log(`Server exited with code ${code}`);
  try { fs.unlinkSync(pidFile); } catch (e) {}
  process.exit(code);
});

process.on('SIGINT', () => {
  console.log('Received SIGINT, shutting down...');
  server.kill('SIGINT');
});

process.on('SIGTERM', () => {
  console.log('Received SIGTERM, shutting down...');
  server.kill('SIGTERM');
});
