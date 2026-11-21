/**
 * R4-P2-02: 本地三服务启动脚本
 * 
 * 启动 API/H5/Admin 三个服务，用于本地浏览器链测试
 * 
 * 使用方式：
 *   node scripts/start-local-services.js
 * 
 * 环境变量：
 *   API_PORT=3000
 *   H5_PORT=5173
 *   ADMIN_PORT=5174
 */
const { spawn } = require('child_process');
const path = require('path');

const API_PORT = process.env.API_PORT || 3000;
const H5_PORT = process.env.H5_PORT || 5173;
const ADMIN_PORT = process.env.ADMIN_PORT || 5174;

const services = [
  {
    name: 'API',
    command: 'node',
    args: ['src/api/index.js'],
    cwd: path.resolve(__dirname, '../'),
    env: { ...process.env, PORT: API_PORT },
    color: '\x1b[36m', // 青色
  },
  {
    name: 'H5',
    command: 'npm',
    args: ['run', 'dev', '--', '--port', H5_PORT],
    cwd: path.resolve(__dirname, '../src/h5'),
    env: { ...process.env, PORT: H5_PORT },
    color: '\x1b[32m', // 绿色
  },
  {
    name: 'Admin',
    command: 'npm',
    args: ['run', 'dev', '--', '--port', ADMIN_PORT],
    cwd: path.resolve(__dirname, '../src/admin'),
    env: { ...process.env, PORT: ADMIN_PORT },
    color: '\x1b[35m', // 紫色
  },
];

const children = [];

function log(service, message) {
  const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
  console.log(`${service.color}[${timestamp}] [${service.name}]\x1b[0m ${message}`);
}

function startService(service) {
  return new Promise((resolve, reject) => {
    const child = spawn(service.command, service.args, {
      cwd: service.cwd,
      env: service.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    child.stdout.on('data', (data) => {
      const lines = data.toString().split('\n').filter(Boolean);
      lines.forEach(line => log(service, line));
    });

    child.stderr.on('data', (data) => {
      const lines = data.toString().split('\n').filter(Boolean);
      lines.forEach(line => log(service, `\x1b[31m${line}\x1b[0m`));
    });

    child.on('error', (err) => {
      log(service, `\x1b[31m启动失败: ${err.message}\x1b[0m`);
      reject(err);
    });

    child.on('exit', (code) => {
      log(service, `\x1b[31m进程退出，代码: ${code}\x1b[0m`);
      if (code !== 0) {
        reject(new Error(`服务 ${service.name} 退出，代码: ${code}`));
      }
    });

    children.push(child);
    resolve(child);
  });
}

async function main() {
  console.log('=== R4-P2-02: 本地三服务启动 ===\n');
  console.log(`API:   http://localhost:${API_PORT}`);
  console.log(`H5:    http://localhost:${H5_PORT}`);
  console.log(`Admin: http://localhost:${ADMIN_PORT}`);
  console.log('\n按 Ctrl+C 停止所有服务\n');

  try {
    // 按顺序启动服务
    for (const service of services) {
      log(service, '正在启动...');
      await startService(service);
      // 等待服务启动
      await new Promise(resolve => setTimeout(resolve, 2000));
    }

    console.log('\n所有服务已启动');
  } catch (err) {
    console.error('启动失败:', err.message);
    process.exit(1);
  }
}

// 处理退出信号
process.on('SIGINT', () => {
  console.log('\n\n正在停止所有服务...');
  children.forEach(child => {
    child.kill('SIGTERM');
  });
  setTimeout(() => {
    process.exit(0);
  }, 1000);
});

main();
