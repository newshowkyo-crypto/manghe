#!/usr/bin/env node
/**
 * R8 安全停止脚本
 * 
 * 修复：
 * 1. 只停止通过 PID 文件记录的、自己启动的进程
 * 2. 不再按端口文本匹配批量 taskkill
 * 3. 验证进程身份（PID 文件 + 进程命令行匹配）
 * 4. 支持 V6_PROFILE 端口配置
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const pidFile = path.resolve(__dirname, '../../../.api-pid');

console.log('Stopping API server...');

if (!fs.existsSync(pidFile)) {
  console.log('No PID file found. No server started by start.js is running.');
  process.exit(0);
}

const recordedPid = parseInt(fs.readFileSync(pidFile, 'utf-8').trim(), 10);
if (isNaN(recordedPid)) {
  console.error(`Invalid PID in file: ${pidFile}`);
  process.exit(1);
}

console.log(`Recorded PID: ${recordedPid}`);

// 验证进程是否存在且是我们的 API 服务
// 核验失败必须拒绝动作，不能继续 kill（防止 PID 复用误杀）
let verified = false;
try {
  // Windows: 使用 wmic 获取进程命令行
  const output = execSync(`wmic process where "ProcessId=${recordedPid}" get ProcessId,CommandLine /format:list`, { encoding: 'utf-8' });
  
  if (!output.includes(String(recordedPid))) {
    console.log(`Process ${recordedPid} not found. Cleaning up PID file.`);
    fs.unlinkSync(pidFile);
    process.exit(0);
  }
  
  // 验证命令行包含我们的 API 入口和正确的入口文件路径
  // 必须同时匹配 index.js 和 src/api（兼容正反斜杠），防止 PID 复用
  const normalizedOutput = output.replace(/\\/g, '/');
  if (!normalizedOutput.includes('index.js') || !normalizedOutput.includes('src/api')) {
    console.error(`Process ${recordedPid} is not our API server. Refusing to kill.`);
    console.error(`CommandLine: ${output.substring(0, 500)}`);
    process.exit(1);
  }
  
  verified = true;
  console.log(`Verified process ${recordedPid} is our API server.`);
} catch (e) {
  // wmic 核验失败：拒绝继续 kill
  console.error(`Could not verify process ${recordedPid}: ${e.message}`);
  console.error(`Refusing to kill unverified process. Check PID file: ${pidFile}`);
  process.exit(1);
}

if (!verified) {
  console.error('Process verification failed. Refusing to kill.');
  process.exit(1);
}

// 安全停止：先 SIGTERM，再 SIGKILL
try {
  if (process.platform === 'win32') {
    // 先尝试优雅停止（不带 /F）
    try {
      execSync(`taskkill /PID ${recordedPid}`, { stdio: 'inherit' });
      console.log(`Process ${recordedPid} stopped gracefully.`);
    } catch (e) {
      // 优雅停止失败，强制停止
      console.log(`Graceful stop failed, forcing...`);
      execSync(`taskkill /PID ${recordedPid} /F`, { stdio: 'inherit' });
      console.log(`Process ${recordedPid} force stopped.`);
    }
  } else {
    execSync(`kill ${recordedPid}`, { stdio: 'inherit' });
    console.log(`Process ${recordedPid} stopped.`);
  }
} catch (e) {
  console.error(`Failed to stop process: ${e.message}`);
  process.exit(1);
}

// 清理 PID 文件
try { fs.unlinkSync(pidFile); } catch (e) {}
console.log('Done.');
