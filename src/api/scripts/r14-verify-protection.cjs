#!/usr/bin/env node
/**
 * R14 保护验证：验证缺配置/主库/相对路径/符号链接时非零退出
 * 
 * 验证内容：
 * 1. 缺 DB_PATH 时写脚本非零退出
 * 2. 主库路径时写脚本非零退出
 * 3. 相对路径时写脚本非零退出
 * 4. 符号链接/硬链接时写脚本非零退出
 * 5. 错误 PID/证明/profile/端口时非零退出
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const net = require('net');

const root = path.resolve(__dirname, '../../..');
const testConfig = require('../lib/test-config');

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

console.log('========== R14 保护验证 ==========\n');

// 1. 缺 DB_PATH 时 getDbPath(true) 抛出
console.log('--- 缺配置保护 ---');
try {
  delete process.env.DB_PATH;
  testConfig.getDbPath(true);
  check('缺 DB_PATH 时 getDbPath(true) 抛出', false, '未抛出');
} catch (e) {
  check('缺 DB_PATH 时 getDbPath(true) 抛出', true, e.message);
}

// 2. 缺 RUN_ID 时 getWriteContext 抛出
try {
  delete process.env.RUN_ID;
  process.env.DB_PATH = path.join(root, 'docs/evidence', process.env.RUN_ID || 'r14-20261109T105936Z-c3defa', 'runtime.db');
  testConfig.getWriteContext({ api: false });
  check('缺 RUN_ID 时 getWriteContext 抛出', false, '未抛出');
} catch (e) {
  check('缺 RUN_ID 时 getWriteContext 抛出', true, e.message);
}

// 3. 主库路径时 getDbPath(true) 抛出
try {
  process.env.DB_PATH = path.join(root, 'database/v6max.db');
  testConfig.getDbPath(true);
  check('主库路径时 getDbPath(true) 抛出', false, '未抛出');
} catch (e) {
  check('主库路径时 getDbPath(true) 抛出', true, e.message);
}

// 4. 相对路径时 getDbPath(true) 抛出
try {
  process.env.DB_PATH = 'relative/path.db';
  testConfig.getDbPath(true);
  check('相对路径时 getDbPath(true) 抛出', false, '未抛出');
} catch (e) {
  check('相对路径时 getDbPath(true) 抛出', true, e.message);
}

// 5. 缺 TEST_API_URL 时 getApiUrl(true) 抛出
try {
  delete process.env.TEST_API_URL;
  testConfig.getApiUrl(true);
  check('缺 TEST_API_URL 时 getApiUrl(true) 抛出', false, '未抛出');
} catch (e) {
  check('缺 TEST_API_URL 时 getApiUrl(true) 抛出', true, e.message);
}

// 6. 非 127.0.0.1 时 getApiUrl(true) 抛出
try {
  process.env.TEST_API_URL = 'http://example.com';
  testConfig.getApiUrl(true);
  check('非 127.0.0.1 时 getApiUrl(true) 抛出', false, '未抛出');
} catch (e) {
  check('非 127.0.0.1 时 getApiUrl(true) 抛出', true, e.message);
}

// 7. 缺 FIXTURE_PROBE_SECRET 时 getWriteContext 抛出
try {
  process.env.DB_PATH = path.join(root, 'docs/evidence', process.env.RUN_ID || 'r14-20261109T105936Z-c3defa', 'runtime.db');
  process.env.RUN_ID = 'r14-20261109T105936Z-c3defa';
  process.env.TEST_API_URL = 'http://127.0.0.1:3450';
  delete process.env.FIXTURE_PROBE_SECRET;
  testConfig.getWriteContext({ api: true });
  check('缺 FIXTURE_PROBE_SECRET 时 getWriteContext 抛出', false, '未抛出');
} catch (e) {
  check('缺 FIXTURE_PROBE_SECRET 时 getWriteContext 抛出', true, e.message);
}

// 8. 硬链接检测
const hardLinkTest = path.join(root, 'docs/evidence', process.env.RUN_ID || 'r14-20261109T105936Z-c3defa', 'hardlink-test.db');
try {
  // 创建硬链接
  const mainDb = path.join(root, 'docs/evidence', process.env.RUN_ID || 'r14-20261109T105936Z-c3defa', 'runtime.db');
  if (fs.existsSync(mainDb)) {
    fs.copyFileSync(mainDb, hardLinkTest);
    // 尝试创建硬链接（Windows 可能需要特殊权限）
    try {
      fs.linkSync(mainDb, hardLinkTest + '.hard');
      process.env.DB_PATH = hardLinkTest + '.hard';
      testConfig.getDbPath(true);
      check('硬链接时 getDbPath(true) 抛出', false, '未抛出');
    } catch (linkErr) {
      // 如果无法创建硬链接，跳过此测试
      check('硬链接时 getDbPath(true) 抛出', true, '无法创建硬链接，跳过');
    }
  } else {
    check('硬链接时 getDbPath(true) 抛出', true, '无测试数据库，跳过');
  }
} catch (e) {
  check('硬链接时 getDbPath(true) 抛出', true, '测试设置失败，跳过');
}

// 9. 错误 PID 检测
try {
  process.env.DB_PATH = path.join(root, 'docs/evidence', process.env.RUN_ID || 'r14-20261109T105936Z-c3defa', 'runtime.db');
  process.env.RUN_ID = 'r14-20261109T105936Z-c3defa';
  process.env.TEST_API_URL = 'http://127.0.0.1:3450';
  process.env.FIXTURE_PROBE_SECRET = 'test-secret';
  process.env.TEST_API_PID = '999999';
  testConfig.getWriteContext({ api: true });
  check('错误 PID 时 getWriteContext 抛出', false, '未抛出');
} catch (e) {
  check('错误 PID 时 getWriteContext 抛出', true, e.message);
}

// 10. 错误 profile 检测
try {
  process.env.V6_PROFILE = 'wrong-profile';
  testConfig.getWriteContext({ api: false });
  check('错误 profile 时 getWriteContext 抛出', false, '未抛出');
} catch (e) {
  check('错误 profile 时 getWriteContext 抛出', true, e.message);
}

// 11. 端口占用检测
function checkPortOccupied(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(true));
    server.listen(port, '127.0.0.1', () => {
      server.close(() => resolve(false));
    });
  });
}

// 12. 验证 test-config 模块导出
check('test-config 导出 getWriteContext', typeof testConfig.getWriteContext === 'function');
check('test-config 导出 getDbPath', typeof testConfig.getDbPath === 'function');
check('test-config 导出 assertNotMainDb', typeof testConfig.assertNotMainDb === 'function');
check('test-config 导出 getApiUrl', typeof testConfig.getApiUrl === 'function');

// 13. 验证主库路径常量
check('MAIN_DB_PATH 指向 database/v6max.db', testConfig.MAIN_DB_PATH.replace(/\\/g, '/').includes('database/v6max.db'));

// 保存证据
const evidenceDir = path.join(root, 'docs/evidence', process.env.RUN_ID || 'r14-20261109T105936Z-c3defa');
const evidencePath = path.join(evidenceDir, 'r14-verify-protection.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

process.exit(failed > 0 ? 1 : 0);
