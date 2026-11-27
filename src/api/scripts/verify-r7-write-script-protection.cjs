const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R7 写脚本保护验证
 *
 * 验证所有写测试脚本：
 * 1. 使用 test-config 模块
 * 2. 显式配置 TEST_API_URL（不默认3000）
 * 3. 显式配置 DB_PATH（不默认主库）
 * 4. 验证库身份
 * 5. 拒绝主库路径
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const results = [];
let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  const status = condition ? '✅' : '❌';
  results.push({ name, status, detail });
  if (condition) passed++;
  else failed++;
  console.log(`${status} ${name}${detail ? ' - ' + detail : ''}`);
}

console.log('=== R7 写脚本保护验证 ===\n');

// 1. 验证 test-config 模块
console.log('--- test-config 模块验证 ---');
const testConfigPath = path.resolve(__dirname, '../lib/test-config.js');
check('test-config.js 存在', fs.existsSync(testConfigPath));

if (fs.existsSync(testConfigPath)) {
  const content = fs.readFileSync(testConfigPath, 'utf8');
  
  // getApiUrl 必须要求显式配置
  check('getApiUrl 支持 required 参数', content.includes('function getApiUrl(required'));
  check('getApiUrl 拒绝缺配置', content.includes('TEST_API_URL environment variable is required'));
  
  // getDbPath 必须要求显式配置
  check('getDbPath 支持 required 参数', content.includes('function getDbPath(required'));
  check('getDbPath 拒绝缺配置', content.includes('DB_PATH environment variable is required'));
  
  // assertNotMainDb 必须存在
  check('assertNotMainDb 函数存在', content.includes('function assertNotMainDb'));
  
  // verifyDbIdentity 必须存在
  check('verifyDbIdentity 函数存在', content.includes('function verifyDbIdentity'));
  check('verifyDbIdentity 验证文件存在', content.includes('Database file not found'));
  check('verifyDbIdentity 验证run-id', content.includes('does not match expected run-id'));
  
  // 导出必须完整
  check('导出 verifyDbIdentity', content.includes('verifyDbIdentity,'));
}

// 2. 验证写脚本使用新配置
console.log('\n--- 写脚本配置验证 ---');
const writeScripts = [
  'e2e-draw.js',
  'edge-test.js',
  'verify-r6-p0-01-redraw.js',
  'verify-r6-p1-01-safebox.js',
  'verify-r6-p1-02-api-contract.js',
  'verify-r6-p1-06-rbac.js',
  'verify-r6-b01-gameplay.js',
  'verify-r6-b02-shop.js',
  'verify-r6-b03-account.js',
  'verify-r6-b04-ops.js',
  'verify-r6-b05-fund-security.js',
  'verify-r6-b06-regression.js',
  'verify-r6-p2-03-security.js',
  'verify-h06-dynamic.js',
  'test-state-machine.js',
  'test-login.js',
  'migrate-idempotency.js',
  'migrate-r5-p1-06.js',
];

for (const script of writeScripts) {
  const scriptPath = path.resolve(__dirname, script);
  if (fs.existsSync(scriptPath)) {
    const content = fs.readFileSync(scriptPath, 'utf8');
    
    // 检查是否使用 test-config
    check(`${script} 使用 test-config`, content.includes("require('../lib/test-config')"));
    
    // 检查是否需要API
    const needsApi = content.includes('fetch') || content.includes('http.request') || content.includes('http.get');
    if (needsApi) {
      const hasApiUrl = content.includes('getApiUrl(true)') || content.includes('testConfig.getApiUrl(true)');
      check(`${script} getApiUrl(true)`, hasApiUrl);
    }
    
    // 检查是否需要DB
    const needsDb = content.includes('DB_PATH') || content.includes('Database') || content.includes('better-sqlite3');
    if (needsDb) {
      const hasDbPath = content.includes('getDbPath(true)') || content.includes('testConfig.getDbPath(true)');
      check(`${script} getDbPath(true)`, hasDbPath);
      
      // 检查是否调用 verifyDbIdentity
      const hasVerify = content.includes('verifyDbIdentity');
      check(`${script} verifyDbIdentity`, hasVerify);
    }
  } else {
    check(`${script} 存在`, false, '文件不存在');
  }
}

// 3. 验证拒绝行为
console.log('\n--- 拒绝行为验证 ---');
try {
  // 测试 getApiUrl 拒绝
  const testCode = `
    const { getApiUrl } = require('${testConfigPath.replace(/\\/g, '/')}');
    delete process.env.TEST_API_URL;
    try {
      getApiUrl(true);
      console.log('FAIL: 应该抛出错误');
      process.exit(1);
    } catch (e) {
      if (e.message.includes('TEST_API_URL environment variable is required')) {
        console.log('PASS');
        process.exit(0);
      }
      console.log('FAIL: 错误消息不匹配');
      process.exit(1);
    }
  `;
  execSync(`node -e "${testCode.replace(/"/g, '\\"')}"`, { encoding: 'utf-8' });
  check('getApiUrl(true) 拒绝缺配置', true);
} catch (e) {
  check('getApiUrl(true) 拒绝缺配置', false, e.message);
}

try {
  // 测试 getDbPath 拒绝
  const testCode = `
    const { getDbPath } = require('${testConfigPath.replace(/\\/g, '/')}');
    delete process.env.DB_PATH;
    try {
      getDbPath(true);
      console.log('FAIL: 应该抛出错误');
      process.exit(1);
    } catch (e) {
      if (e.message.includes('DB_PATH environment variable is required')) {
        console.log('PASS');
        process.exit(0);
      }
      console.log('FAIL: 错误消息不匹配');
      process.exit(1);
    }
  `;
  execSync(`node -e "${testCode.replace(/"/g, '\\"')}"`, { encoding: 'utf-8' });
  check('getDbPath(true) 拒绝缺配置', true);
} catch (e) {
  check('getDbPath(true) 拒绝缺配置', false, e.message);
}

try {
  // 测试 assertNotMainDb 拒绝主库
  const testCode = `
    const { assertNotMainDb, MAIN_DB_PATH } = require('${testConfigPath.replace(/\\/g, '/')}');
    try {
      assertNotMainDb(MAIN_DB_PATH);
      console.log('FAIL: 应该抛出错误');
      process.exit(1);
    } catch (e) {
      if (e.message.includes('Refusing to use main database')) {
        console.log('PASS');
        process.exit(0);
      }
      console.log('FAIL: 错误消息不匹配');
      process.exit(1);
    }
  `;
  execSync(`node -e "${testCode.replace(/"/g, '\\"')}"`, { encoding: 'utf-8' });
  check('assertNotMainDb 拒绝主库', true);
} catch (e) {
  check('assertNotMainDb 拒绝主库', false, e.message);
}

// 4. 验证备份脚本配置
console.log('\n--- 备份脚本配置验证 ---');
const backupScripts = ['backup.js', 'backup-db.js', 'restore.js']; // N56：删表式回滚脚本已退役，恢复只用 restore.js
for (const script of backupScripts) {
  const scriptPath = path.resolve(__dirname, script);
  if (fs.existsSync(scriptPath)) {
    const content = fs.readFileSync(scriptPath, 'utf8');
    check(`${script} 存在`, true);
    // 检查是否使用 DB_PATH 环境变量
    check(`${script} 使用 DB_PATH`, content.includes('process.env.DB_PATH'));
  }
}

// 5. 验证停止脚本保护
console.log('\n--- 停止脚本保护验证 ---');
const stopPath = path.resolve(__dirname, 'stop.js');
if (fs.existsSync(stopPath)) {
  const content = fs.readFileSync(stopPath, 'utf8');
  check('stop.js 存在', true);
  // 检查是否只停止自己的PID
  check('stop.js 不直接taskkill', !content.includes('taskkill /F /IM'));
  check('stop.js 使用PID验证', content.includes('pid') || content.includes('PID'));
}

// 汇总
console.log('\n=== 汇总 ===');
console.log(`总计: ${passed + failed} 项`);
console.log(`通过: ${passed} 项`);
console.log(`失败: ${failed} 项`);

if (failed > 0) {
  console.log('\n失败项:');
  for (const r of results.filter(r => r.status === '❌')) {
    console.log(`  - ${r.name}: ${r.detail}`);
  }
  process.exit(1);
} else {
  console.log('\n✅ 所有写脚本保护验证通过');
  process.exit(0);
}
