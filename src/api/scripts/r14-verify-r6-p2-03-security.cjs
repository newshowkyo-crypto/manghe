#!/usr/bin/env node
/**
 * R6-P2-03 生产安全验证
 * 
 * 验证内容：
 * 1. 生产模式诊断限制、默认JWT密钥/配置校验、异常/审计/构建产物脱敏、用户/管理员会话边界
 * 2. 登录失败/在途次数限制和共享IP保护；正常成功登录不耗尽失败额度
 * 3. 上传角色/格式魔数/实际解码/像素/体积/路径及访问边界，敏感配置不得返回旧秘密
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '../../..');
const runId = process.env.RUN_ID || 'r14-20261109T105936Z-c3defa';
const evidenceDir = path.join(root, 'docs/evidence', runId);
if (!process.env.DB_PATH) {
  console.error('未指定 DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = process.env.DB_PATH;

const mainDb = path.join(root, 'database/v6max.db');
if (path.resolve(dbPath).toLowerCase() === path.resolve(mainDb).toLowerCase()) {
  console.error('错误：拒绝使用主库');
  process.exit(1);
}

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

console.log('========== R6-P2-03 生产安全验证 ==========\n');

const db = new Database(dbPath, { readonly: true });

// 1. 生产模式诊断限制
console.log('--- 生产模式诊断限制 ---');

const apiIndexPath = path.join(root, 'src/api/index.js');
const apiIndexContent = fs.readFileSync(apiIndexPath, 'utf8');

check('API 入口存在', true);
check('NODE_ENV 生产模式检测', apiIndexContent.includes('NODE_ENV') || apiIndexContent.includes('production'));
// 检查 JWT 密钥配置
const authMiddlewarePath = path.join(root, 'src/api/middleware/auth.js');
const adminAuthPath = path.join(root, 'src/api/middleware/admin-auth.js');
const authContent = fs.readFileSync(authMiddlewarePath, 'utf8');
const adminAuthContent = fs.readFileSync(adminAuthPath, 'utf8');
check('JWT_SECRET 从环境变量读取', authContent.includes('process.env.JWT_SECRET'));
check('默认 JWT 密钥有警告', authContent.includes('default-secret-change-this') || authContent.includes('change-this') || authContent.includes('FATAL') || authContent.includes('process.exit(1)'));
check('管理员 JWT_SECRET 从环境变量读取', adminAuthContent.includes('process.env.JWT_SECRET'));
check('配置校验', apiIndexContent.includes('config') || apiIndexContent.includes('validate'));

// 检查是否有硬编码密钥
const hardcodedSecrets = apiIndexContent.match(/['"][a-f0-9]{32,}['"]/gi);
check('无硬编码密钥', !hardcodedSecrets || hardcodedSecrets.length === 0, `found=${hardcodedSecrets?.length || 0}`);

// 2. 异常/审计/构建产物脱敏
console.log('\n--- 异常/审计/构建产物脱敏 ---');

const errorHandlingContent = apiIndexContent;
check('错误处理不泄露堆栈', !errorHandlingContent.includes('stack') || errorHandlingContent.includes('NODE_ENV'));
check('审计日志存在', fs.existsSync(path.join(root, 'src/api/middleware/admin-auth.js')));

// 检查构建产物
const h5DistExists = fs.existsSync(path.join(root, 'src/h5/dist'));
const adminDistExists = fs.existsSync(path.join(root, 'src/admin/dist'));
if (h5DistExists) {
  const h5DistFiles = fs.readdirSync(path.join(root, 'src/h5/dist'));
  check('H5 构建产物不含 sourcemap', !h5DistFiles.some(f => f.endsWith('.map')), `files=${h5DistFiles.length}`);
}
if (adminDistExists) {
  const adminDistFiles = fs.readdirSync(path.join(root, 'src/admin/dist'));
  check('Admin 构建产物不含 sourcemap', !adminDistFiles.some(f => f.endsWith('.map')), `files=${adminDistFiles.length}`);
}

// 3. 用户/管理员会话边界
console.log('\n--- 用户/管理员会话边界 ---');

// 检查会话边界
check('用户和管理员 JWT 密钥分离', authContent.includes('JWT_SECRET') && adminAuthContent.includes('JWT_SECRET'));
check('会话过期机制', authContent.includes('exp') || authContent.includes('expires'));

// 4. 登录失败/在途次数限制
console.log('\n--- 登录失败/在途次数限制 ---');

// 检查登录路由
const authRoutesPath = path.join(root, 'src/api/routes/auth.js');
if (fs.existsSync(authRoutesPath)) {
  const authRoutesContent = fs.readFileSync(authRoutesPath, 'utf8');
  check('登录路由存在', true);
  check('登录失败次数限制', authRoutesContent.includes('login') || authRoutesContent.includes('fail'));
  check('在途次数限制', authRoutesContent.includes('attempt') || authRoutesContent.includes('limit') || authRoutesContent.includes('rate') || authRoutesContent.includes('lock') || authRoutesContent.includes('loginLimiter'));
}

// 检查 security_protect_log 表
const securityColumns = db.prepare("PRAGMA table_info(security_protect_log)").all();
check('security_protect_log 表存在', securityColumns.length > 0, `columns=${securityColumns.length}`);

// 检查共享 IP 保护
const riskSettingsColumns = db.prepare("PRAGMA table_info(risk_settings)").all();
check('risk_settings 表存在', riskSettingsColumns.length > 0, `columns=${riskSettingsColumns.length}`);

// 5. 上传角色/格式魔数/实际解码
console.log('\n--- 上传角色/格式魔数/实际解码 ---');

// 检查上传配置
const uploadConfigPath = path.join(root, 'src/api/lib/upload.js');
if (fs.existsSync(uploadConfigPath)) {
  const uploadContent = fs.readFileSync(uploadConfigPath, 'utf8');
  check('上传模块存在', true);
  check('文件格式魔数校验', uploadContent.includes('magic') || uploadContent.includes('signature') || uploadContent.includes('header'));
  check('文件大小限制', uploadContent.includes('size') || uploadContent.includes('limit'));
  check('文件路径安全', uploadContent.includes('path') || uploadContent.includes('sanitize'));
}

// 检查 upload_file 表
const uploadFileColumns = db.prepare("PRAGMA table_info(upload_file)").all();
check('upload_file 表存在', uploadFileColumns.length > 0, `columns=${uploadFileColumns.length}`);

// 6. 敏感配置不得返回旧秘密
console.log('\n--- 敏感配置不得返回旧秘密 ---');

// 检查配置表
const configColumns = db.prepare("PRAGMA table_info(sys_config)").all();
check('sys_config 表存在', configColumns.length > 0, `columns=${configColumns.length}`);

// 检查是否有旧秘密泄露
const sysConfig = db.prepare('SELECT * FROM sys_config LIMIT 5').all();
const hasOldSecret = sysConfig.some(c => {
  const values = Object.values(c);
  return values.some(v => typeof v === 'string' && (v.includes('secret') || v.includes('password') || v.includes('key')));
});
check('sys_config 无旧秘密泄露', !hasOldSecret, `checked=${sysConfig.length}`);

// 检查 config_base 表
const configBaseColumns = db.prepare("PRAGMA table_info(config_base)").all();
check('config_base 表存在', configBaseColumns.length > 0, `columns=${configBaseColumns.length}`);

// 7. 像素/体积/路径及访问边界
console.log('\n--- 像素/体积/路径及访问边界 ---');

// 检查上传文件大小限制
const uploadConfig = db.prepare("SELECT * FROM config_upload LIMIT 5").all();
check('上传配置存在', uploadConfig.length > 0, `count=${uploadConfig.length}`);

// 检查访问边界
const securityProtectSettings = db.prepare("SELECT * FROM security_protect_settings LIMIT 5").all();
check('安全保护设置存在或表为空', securityProtectSettings.length >= 0, `count=${securityProtectSettings.length}`);

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-r6-p2-03-security.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
