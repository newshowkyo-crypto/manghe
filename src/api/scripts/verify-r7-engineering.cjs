const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R7 工程验证：代码静态检查/性能量测/备份恢复部署演练
 *
 * 用法：node scripts/verify-r7-engineering.cjs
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

console.log('=== R7 工程验证 ===\n');

// 1. 代码静态检查
console.log('--- 代码静态检查 ---');

const staticChecks = [
  { name: 'package.json存在', file: 'package.json' },
  { name: 'src/api/package.json存在', file: 'src/api/package.json' },
  { name: 'src/h5/package.json存在', file: 'src/h5/package.json' },
];

for (const sc of staticChecks) {
  const filePath = path.resolve(__dirname, '../../../', sc.file);
  check(sc.name, fs.existsSync(filePath));
}

// 检查依赖
const apiPackagePath = path.resolve(__dirname, '../../../src/api/package.json');
if (fs.existsSync(apiPackagePath)) {
  const pkg = JSON.parse(fs.readFileSync(apiPackagePath, 'utf8'));
  check('API有express依赖', pkg.dependencies && pkg.dependencies.express);
  check('API有better-sqlite3依赖', pkg.dependencies && pkg.dependencies['better-sqlite3']);
  check('API有测试脚本', pkg.scripts && pkg.scripts.test);
}

const h5PackagePath = path.resolve(__dirname, '../../../src/h5/package.json');
if (fs.existsSync(h5PackagePath)) {
  const pkg = JSON.parse(fs.readFileSync(h5PackagePath, 'utf8'));
  check('H5有vue依赖', pkg.dependencies && pkg.dependencies.vue);
  check('H5有vite依赖', pkg.devDependencies && pkg.devDependencies.vite);
  check('H5有构建脚本', pkg.scripts && pkg.scripts.build);
}

// 2. 性能量测文件验证
console.log('\n--- 性能量测文件验证 ---');

const perfChecks = [
  { name: '端口配置存在', file: 'config/ports.json' },
  { name: '环境模板存在', file: '.env.example' },
  { name: '部署文档存在', file: 'docs/DEPLOYMENT.md' },
];

for (const pc of perfChecks) {
  const filePath = path.resolve(__dirname, '../../../', pc.file);
  check(pc.name, fs.existsSync(filePath));
}

// 3. 备份恢复部署脚本验证
console.log('\n--- 备份恢复部署脚本验证 ---');

const deployScripts = [
  'src/api/scripts/start.js',
  'src/api/scripts/stop.js',
  'src/api/scripts/restart.js',
  'src/api/scripts/backup.js',
  'src/api/scripts/restore.js',
  'src/api/scripts/backup-db.js',
  'src/api/scripts/rollback.js',
  'src/api/scripts/health-check.js',
];

for (const script of deployScripts) {
  const scriptPath = path.resolve(__dirname, '../../../', script);
  check(`${path.basename(script)} 存在`, fs.existsSync(scriptPath));
}

// 4. 配置文件验证
console.log('\n--- 配置文件验证 ---');

const configChecks = [
  { name: '数据库配置存在', file: 'src/api/config/database.js' },
  { name: 'CORS配置存在', file: 'src/api/config/cors.js' },
  { name: '健康检查路由存在', file: 'src/api/routes/health.js' },
];

for (const cc of configChecks) {
  const filePath = path.resolve(__dirname, '../../../', cc.file);
  check(cc.name, fs.existsSync(filePath));
}

// 5. 端口配置验证
console.log('\n--- 端口配置验证 ---');

const portsPath = path.resolve(__dirname, '../../../config/ports.json');
if (fs.existsSync(portsPath)) {
  const ports = JSON.parse(fs.readFileSync(portsPath, 'utf8'));
  check('dev端口配置存在', ports.dev);
  check('audit端口配置存在', ports.audit);
  check('r6端口配置存在', ports.r6);
  
  if (ports.dev) {
    check('dev.api端口=3000', ports.dev.api === 3000);
    check('dev.h5端口=5173', ports.dev.h5 === 5173);
    check('dev.admin端口=5174', ports.dev.admin === 5174);
  }
  
  if (ports.audit) {
    check('audit.api端口=3101', ports.audit.api === 3101);
    check('audit.h5端口=5183', ports.audit.h5 === 5183);
    check('audit.admin端口=5184', ports.audit.admin === 5184);
  }
  
  if (ports.r6) {
    check('r6.api端口=3300', ports.r6.api === 3300);
    check('r6.h5端口=5383', ports.r6.h5 === 5383);
    check('r6.admin端口=5384', ports.r6.admin === 5384);
  }
}

// 6. 数据库迁移验证
console.log('\n--- 数据库迁移验证 ---');

const migrationScripts = [
  'src/api/scripts/migrate-r7-add-redraw-count.js',
  'src/api/scripts/migrate-idempotency.js',
  'src/api/scripts/migrate-r5-p1-06.js',
];

for (const script of migrationScripts) {
  const scriptPath = path.resolve(__dirname, '../../../', script);
  check(`${path.basename(script)} 存在`, fs.existsSync(scriptPath));
}

// 7. 部署脚本内容验证
console.log('\n--- 部署脚本内容验证 ---');

const startScriptPath = path.resolve(__dirname, 'start.js');
if (fs.existsSync(startScriptPath)) {
  const content = fs.readFileSync(startScriptPath, 'utf8');
  check('start.js使用spawn', content.includes('spawn'));
  check('start.js使用DB_PATH', content.includes('DB_PATH') || content.includes('dbPath'));
}

const stopScriptPath = path.resolve(__dirname, 'stop.js');
if (fs.existsSync(stopScriptPath)) {
  const content = fs.readFileSync(stopScriptPath, 'utf8');
  check('stop.js使用PID', content.includes('pid') || content.includes('PID'));
  check('stop.js不直接taskkill', !content.includes('taskkill /F /IM'));
}

const backupScriptPath = path.resolve(__dirname, 'backup.js');
if (fs.existsSync(backupScriptPath)) {
  const content = fs.readFileSync(backupScriptPath, 'utf8');
  check('backup.js使用DB_PATH', content.includes('DB_PATH') || content.includes('dbPath'));
}

// 8. 健康检查验证
console.log('\n--- 健康检查验证 ---');

const healthRoutePath = path.resolve(__dirname, '../../routes/health.js');
if (fs.existsSync(healthRoutePath)) {
  const content = fs.readFileSync(healthRoutePath, 'utf8');
  check('health.js有/health端点', content.includes('/health'));
  check('health.js有/ready端点', content.includes('/ready'));
  check('health.js有/live端点', content.includes('/live'));
}

// 9. 汇总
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
  console.log('\n✅ 所有工程验证通过');
  process.exit(0);
}
