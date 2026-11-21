// 验证后台 CRUD 白名单覆盖所有注册表表
const { getDB } = require('./lib/db');
const fs = require('fs');
const path = require('path');

const db = getDB();

// 获取数据库中所有表
const dbTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(t => t.name);

// 从 admin-crud.js 读取白名单（移除注释后解析）
const crudCode = fs.readFileSync(path.join(__dirname, 'routes/admin-crud.js'), 'utf8');
const allowedMatch = crudCode.match(/const ALLOWED_TABLES = \[([\s\S]*?)\];/);
const cleanedCode = allowedMatch[1].split('\n').map(line => line.replace(/\/\/.*$/, '')).join('\n');
const allowedTables = cleanedCode.split(',').map(s => s.trim().replace(/'/g, '')).filter(s => s && !s.startsWith('//'));

// 从 pages.js 读取注册表表
const pagesCode = fs.readFileSync(path.join(__dirname, '../admin/src/registry/pages.js'), 'utf8');
const tableMatches = pagesCode.match(/table:\s*'([^']+)'/g) || [];
const registryTables = [...new Set(tableMatches.map(m => m.match(/'([^']+)'/)[1]))];

console.log('=== 数据库表 (' + dbTables.length + ') ===');
console.log(dbTables.join(', '));

console.log('\n=== admin-crud.js 白名单 (' + allowedTables.length + ') ===');
console.log(allowedTables.join(', '));

console.log('\n=== 注册表表 (' + registryTables.length + ') ===');
console.log(registryTables.join(', '));

// 检查注册表表是否都在白名单中
const missingFromWhitelist = registryTables.filter(t => !allowedTables.includes(t));
const notInDb = registryTables.filter(t => !dbTables.includes(t));

console.log('\n=== 注册表表不在白名单中 (' + missingFromWhitelist.length + ') ===');
console.log(missingFromWhitelist.join(', ') || '(无)');

console.log('\n=== 注册表表不在数据库中 (' + notInDb.length + ') ===');
console.log(notInDb.join(', ') || '(无)');

// 检查白名单表是否都在数据库中
const whitelistNotInDb = allowedTables.filter(t => !dbTables.includes(t));
console.log('\n=== 白名单表不在数据库中 (' + whitelistNotInDb.length + ') ===');
console.log(whitelistNotInDb.join(', ') || '(无)');
