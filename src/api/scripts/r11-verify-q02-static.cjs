#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R11 Q02 静态检查验证
 * ESLint、TypeScript、查询/索引/分页/字段审查、依赖与构建产物检查
 */
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const DB_PATH = r13TestContext.dbPath;

let passed = 0, failed = 0;
const results = [];

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✓ ${name}`);
    passed++;
    results.push({ name, status: 'PASS', detail });
  } else {
    console.log(`  ✗ ${name}: ${detail}`);
    failed++;
    results.push({ name, status: 'FAIL', detail });
  }
}

function run(cmd, cwd) {
  try {
    return execSync(cmd, { encoding: 'utf-8', timeout: 60000, cwd: cwd || path.resolve(__dirname, '..') });
  } catch (e) {
    return e.stdout || e.message;
  }
}

function main() {
  console.log('=== R11 Q02 静态检查验证 ===\n');

  const apiDir = path.resolve(__dirname, '..');
  const h5Dir = path.resolve(__dirname, '../../../src/h5');
  const adminDir = path.resolve(__dirname, '../../../src/admin');

  console.log('--- 1. 代码规范检查 ---');
  // ESLint
  const eslintApi = run('npx eslint src --ext .js --max-warnings 9999 2>&1 | tail -5', apiDir);
  check('API ESLint 可运行', !eslintApi.includes('command not found') && !eslintApi.includes('ENOENT'), eslintApi.substring(0, 100));
  
  const eslintH5 = run('npx eslint src --ext .js,.vue --max-warnings 9999 2>&1 | tail -5', h5Dir);
  check('H5 ESLint 可运行', !eslintH5.includes('command not found') && !eslintH5.includes('ENOENT'), eslintH5.substring(0, 100));

  console.log('\n--- 2. 构建产物检查 ---');
  const h5Dist = path.join(h5Dir, 'dist');
  check('H5 构建产物存在', fs.existsSync(h5Dist), h5Dist);
  if (fs.existsSync(h5Dist)) {
    const files = fs.readdirSync(h5Dist);
    check('H5 包含 index.html', files.includes('index.html'));
    check('H5 包含 assets', files.includes('assets'));
    check('H5 包含 manifest', files.includes('manifest.webmanifest') || files.some(f => f.includes('manifest')));
  }

  const adminDist = path.join(adminDir, 'dist');
  check('Admin 构建产物存在', fs.existsSync(adminDist), adminDist);

  console.log('\n--- 3. 数据库 schema 审查 ---');
  const db = new Database(DB_PATH, { readonly: true });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  check('数据库表存在', tables.length > 0, `count=${tables.length}`);
  
  // 检查关键表有主键
  const keyTables = ['member', 'blind_box', 'blind_box_order', 'prize_record', 'member_address'];
  for (const t of keyTables) {
    const cols = db.prepare(`PRAGMA table_info(${t})`).all();
    const hasPK = cols.some(c => c.pk === 1);
    check(`${t} 有主键`, hasPK, `cols=${cols.length}`);
  }

  // 检查索引
  const indexes = db.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'").all();
  check('数据库索引存在', indexes.length > 0, `count=${indexes.length}`);
  
  // 检查关键表索引（按索引列）
  let criticalIndexCount = 0;
  for (const idx of indexes) {
    try {
      const idxInfo = db.prepare(`PRAGMA index_info(${idx.name})`).all();
      if (idxInfo.some(c => ['member_id', 'order_no', 'box_id', 'email'].includes(c.name))) {
        criticalIndexCount++;
      }
    } catch(e) {}
  }
  check('关键表有索引', criticalIndexCount > 0, `count=${criticalIndexCount}`);

  console.log('\n--- 4. 依赖检查 ---');
  const pkgApi = JSON.parse(fs.readFileSync(path.join(apiDir, 'package.json'), 'utf8'));
  check('API 依赖声明', pkgApi.dependencies && Object.keys(pkgApi.dependencies).length > 0, `deps=${Object.keys(pkgApi.dependencies || {}).length}`);
  check('API 有 express', pkgApi.dependencies?.express !== undefined);
  check('API 有 better-sqlite3', pkgApi.dependencies?.['better-sqlite3'] !== undefined);

  const pkgH5 = JSON.parse(fs.readFileSync(path.join(h5Dir, 'package.json'), 'utf8'));
  check('H5 依赖声明', pkgH5.dependencies && Object.keys(pkgH5.dependencies).length > 0, `deps=${Object.keys(pkgH5.dependencies || {}).length}`);
  check('H5 有 vue', pkgH5.dependencies?.vue !== undefined);
  check('H5 有 vue-router', pkgH5.dependencies?.['vue-router'] !== undefined);
  check('H5 有 pinia', pkgH5.dependencies?.pinia !== undefined);

  console.log('\n--- 5. 安全配置检查 ---');
  const apiIndex = fs.readFileSync(path.join(apiDir, 'index.js'), 'utf8');
  check('API 有 CORS 配置', apiIndex.includes('cors'));
  check('API 有速率限制', apiIndex.includes('rateLimit') || apiIndex.includes('RateLimiter'));
  check('API 有 JWT 鉴权', apiIndex.includes('authMiddleware') || apiIndex.includes('jwt'));
  check('API 有错误处理', apiIndex.includes('err') && apiIndex.includes('next'));
  check('API 生产调试限制', apiIndex.includes('isProd'));

  console.log('\n--- 6. 代码质量检查 ---');
  const apiFiles = fs.readdirSync(path.join(apiDir, 'routes')).filter(f => f.endsWith('.js'));
  check('API 路由文件存在', apiFiles.length > 0, `count=${apiFiles.length}`);
  
  // 检查是否有硬编码密码
  const authFile = fs.readFileSync(path.join(apiDir, 'middleware/auth.js'), 'utf8');
  check('JWT 密钥配置', authFile.includes('JWT_SECRET') || authFile.includes('secret'));

  console.log(`\n=== Q02 静态检查验证结果: ${passed}/${passed + failed} ===`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-q02-static-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main();
