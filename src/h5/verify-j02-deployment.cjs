#!/usr/bin/env node
/**
 * J02 部署包与同源代理/媒体、配置模板、健康启停、备份恢复迁移回滚本地演练
 * 
 * 验证内容：
 * 1. 部署包完整性
 * 2. 同源代理配置
 * 3. 媒体资源访问
 * 4. 配置模板
 * 5. 健康检查
 * 6. 启停脚本
 * 7. 备份恢复
 * 8. 迁移回滚
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition) {
  if (condition) {
    console.log(`✅ ${name}`);
    passed++;
    results.push({ name, status: 'PASS' });
  } else {
    console.log(`❌ ${name}`);
    failed++;
    results.push({ name, status: 'FAIL' });
  }
}

console.log('========== J02 部署包与配置验证 ==========\n');

// 1. 部署包完整性验证
console.log('--- 部署包完整性 ---');
const deployFiles = [
  'dist/index.html',
  'dist/sw.js',
  'dist/manifest.webmanifest',
  'dist/offline.html',
  'dist/icons/icon-192x192.png',
  'dist/icons/icon-512x512.png',
];
for (const file of deployFiles) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

const apiDeployFiles = [
  '../api/index.js',
  '../api/package.json',
  '../api/.env.example',
  '../api/scripts/start.js',
  '../api/scripts/stop.js',
  '../api/scripts/backup.js',
  '../api/scripts/restore.js',
  '../api/scripts/migrate.js',
  '../api/scripts/rollback.js',
];
for (const file of apiDeployFiles) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 2. 同源代理配置验证
console.log('\n--- 同源代理配置 ---');
const viteConfigPath = path.resolve(__dirname, 'vite.config.js');
if (fs.existsSync(viteConfigPath)) {
  const content = fs.readFileSync(viteConfigPath, 'utf-8');
  check('包含proxy配置', content.includes('proxy'));
  check('包含/api代理', content.includes('/api'));
  check('包含/assets代理', content.includes('/assets'));
  check('包含changeOrigin', content.includes('changeOrigin'));
  check('包含API_PROXY_TARGET', content.includes('API_PROXY_TARGET'));
}

// 3. 媒体资源访问验证
console.log('\n--- 媒体资源访问 ---');
const mediaDirs = [
  'public/icons',
  'public/offline.html',
  '../api/public/uploads',
  '../api/public/assets',
];
for (const dir of mediaDirs) {
  const dirPath = path.resolve(__dirname, dir);
  check(`${dir.split('/').pop()} 目录存在`, fs.existsSync(dirPath));
}

// 4. 配置模板验证
console.log('\n--- 配置模板 ---');
const configFiles = [
  '../../config/ports.json',
  '../api/.env.example',
  '../api/config/database.js',
  '../api/config/cors.js',
];
for (const file of configFiles) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 5. 健康检查验证
console.log('\n--- 健康检查 ---');
const healthFiles = [
  '../api/routes/health.js',
  '../api/scripts/health-check.js',
];
for (const file of healthFiles) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 6. 启停脚本验证
console.log('\n--- 启停脚本 ---');
const startScripts = [
  '../api/scripts/start.js',
  '../api/scripts/stop.js',
  '../api/scripts/restart.js',
];
for (const file of startScripts) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 7. 备份恢复验证
console.log('\n--- 备份恢复 ---');
const backupFiles = [
  '../api/scripts/backup.js',
  '../api/scripts/restore.js',
  '../api/scripts/backup-db.js',
];
for (const file of backupFiles) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 8. 迁移回滚验证
console.log('\n--- 迁移回滚 ---');
const migrationFiles = [
  '../api/scripts/migrate.js',
  '../api/scripts/rollback.js',
  '../../src/docs/evidence/r6-e05-mysql-migration/mysql-migration.sql',
  '../../src/docs/evidence/r6-e05-mysql-migration/mysql-rollback.sql',
];
for (const file of migrationFiles) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 9. 环境变量配置验证
console.log('\n--- 环境变量配置 ---');
const envExamplePath = path.resolve(__dirname, '../api/.env.example');
if (fs.existsSync(envExamplePath)) {
  const content = fs.readFileSync(envExamplePath, 'utf-8');
  check('包含PORT配置', content.includes('PORT'));
  check('包含DB_PATH配置', content.includes('DB_PATH'));
  check('包含JWT_SECRET配置', content.includes('JWT_SECRET'));
  check('包含NODE_ENV配置', content.includes('NODE_ENV'));
}

// 10. 部署文档验证
console.log('\n--- 部署文档 ---');
const deployDocs = [
  '../../docs/DEPLOYMENT.md',
  '../../docs/PORT_ALLOCATION.md',
  '../../docs/CATPAW_LOCAL_SCOPE.md',
  '../../docs/CATPAW_HANDOFF_CONSTRAINTS.md',
];
for (const file of deployDocs) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 11. 数据库迁移脚本验证
console.log('\n--- 数据库迁移脚本 ---');
const migrationScripts = [
  '../../src/docs/evidence/r6-e05-mysql-migration/mysql-migration.sql',
  '../../src/docs/evidence/r6-e05-mysql-migration/mysql-rollback.sql',
  '../../src/docs/evidence/r6-e05-mysql-migration/migration-evaluation-report.md',
  '../../src/docs/evidence/r6-e05-mysql-migration/migration-evaluation.json',
];
for (const file of migrationScripts) {
  const filePath = path.resolve(__dirname, file);
  check(`${file.split('/').pop()} 存在`, fs.existsSync(filePath));
}

// 12. 端口配置验证
console.log('\n--- 端口配置 ---');
const portsPath = path.resolve(__dirname, '../../config/ports.json');
if (fs.existsSync(portsPath)) {
  try {
    const content = JSON.parse(fs.readFileSync(portsPath, 'utf-8'));
    check('包含dev配置', !!content.dev);
    check('包含audit配置', !!content.audit);
    check('dev包含api端口', !!content.dev.api);
    check('dev包含h5端口', !!content.dev.h5);
    check('dev包含admin端口', !!content.dev.admin);
  } catch (e) {
    check('ports.json格式正确', false);
  }
}

// 输出结果
console.log(`\n========== 结果: ${passed}/${passed + failed} 通过 ==========`);

if (failed > 0) {
  console.log('\n失败的检查项:');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log(`  - ${r.name}`);
  });
  process.exit(1);
} else {
  console.log('\n✅ 所有检查通过');
  process.exit(0);
}
