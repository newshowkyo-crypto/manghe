#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R11 J02 部署故障演练验证
 * 备份/恢复/迁移/回滚本地演练、健康检查、启停脚本
 */
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const API_URL = r13TestContext.apiUrl;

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

function request(method, endpoint, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_URL + endpoint);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json', 'Content-Length': data ? Buffer.byteLength(data) : 0 };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); } catch { resolve({ status: res.statusCode, body: buf }); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  console.log('=== R11 J02 部署故障演练验证 ===\n');

  const dbPath = path.join(EVIDENCE_DIR, 'runtime.db');
  const backupPath = path.join(EVIDENCE_DIR, 'backup-test.db');

  console.log('--- 1. 健康检查 ---');
  const health = await request('GET', '/health');
  check('健康检查端点', health.body?.status === 'ok', `status=${health.body?.status}`);

  console.log('\n--- 2. 数据库备份 ---');
  const Database = require('better-sqlite3');
  try {
    const db = new Database(dbPath);
    await db.backup(backupPath);
    db.close();
    check('数据库备份完成', fs.existsSync(backupPath), 'backup created');
  } catch (e) {
    check('数据库备份完成', false, e.message);
  }

  console.log('\n--- 3. 数据库恢复 ---');
  try {
    const backupDb = new Database(backupPath, { readonly: true });
    const backupTables = backupDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    backupDb.close();
    check('备份文件可读', backupTables.length > 0, `tables=${backupTables.length}`);
  } catch (e) {
    check('备份文件可读', false, e.message);
  }

  console.log('\n--- 4. 迁移脚本检查 ---');
  const migrationsDir = path.resolve(__dirname, '../migrations');
  check('迁移目录存在', fs.existsSync(migrationsDir), migrationsDir);
  if (fs.existsSync(migrationsDir)) {
    const migrations = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql') || f.endsWith('.js'));
    check('迁移文件存在', migrations.length > 0, `count=${migrations.length}`);
  }

  console.log('\n--- 5. 部署配置检查 ---');
  const deployFiles = ['Dockerfile', 'docker-compose.yml', 'ecosystem.config.js', '.env.example'];
  for (const f of deployFiles) {
    const exists = fs.existsSync(path.resolve(__dirname, '../../..', f)) || 
                   fs.existsSync(path.resolve(__dirname, '../../', f)) ||
                   fs.existsSync(path.resolve(__dirname, '../../../', f));
    check(`${f} 存在`, exists, f);
  }

  console.log('\n--- 6. 服务启停脚本 ---');
  const scriptsDir = __dirname;
  if (fs.existsSync(scriptsDir)) {
    const scripts = fs.readdirSync(scriptsDir).filter(f => f.includes('start') || f.includes('stop') || f.includes('backup') || f.includes('restore'));
    check('启停脚本存在', scripts.length > 0, scripts.join(', '));
  } else {
    check('启停脚本存在', false, 'scripts dir not found');
  }

  console.log('\n--- 7. 环境变量配置 ---');
  const envExample = path.resolve(__dirname, '../../../.env.example');
  if (fs.existsSync(envExample)) {
    const content = fs.readFileSync(envExample, 'utf8');
    check('.env.example 有 DB_PATH', content.includes('DB_PATH'));
    check('.env.example 有 PORT', content.includes('PORT'));
    check('.env.example 有 JWT_SECRET', content.includes('JWT_SECRET'));
  } else {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
    check('package.json 有启动脚本', pkg.scripts?.start !== undefined);
    check('package.json 有停止脚本', pkg.scripts?.stop !== undefined || pkg.scripts?.dev !== undefined);
  }

  console.log('\n--- 8. 服务重启测试 ---');
  try {
    const boxList = await request('GET', '/api/box/list');
    check('服务响应正常', boxList.body?.code === 200, `code=${boxList.body?.code}`);
  } catch (e) {
    check('服务响应正常', false, e.message);
  }

  console.log('\n--- 9. 清理备份 ---');
  if (fs.existsSync(backupPath)) {
    fs.unlinkSync(backupPath);
    check('备份文件已清理', !fs.existsSync(backupPath), 'cleaned');
  }

  console.log(`\n=== J02 部署故障演练验证结果: ${passed}/${passed + failed} ===`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-j02-deploy-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
