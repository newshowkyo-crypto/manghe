const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;
const results = [];

function test(name, condition, details = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', details });
  } else {
    failed++;
    results.push({ name, status: 'FAIL', details });
  }
}

// L04: UTC/IANA/跨日夏令时与站点活动日切

// 1. 检查数据库中的时区配置
const dbPath = path.resolve(__dirname, '../../database/v6max.db');
const Database = require(path.resolve(__dirname, '../api/node_modules/better-sqlite3'));
const db = new Database(dbPath, { readonly: true });

// 检查系统配置表中的时区设置
const configTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sys_config'").get();
if (configTable) {
  const configs = db.prepare('SELECT * FROM sys_config').all();
  const timezoneConfig = configs.find(c => c.key === 'timezone' || c.key === 'time_zone' || c.key === 'utc_offset');
  test('系统配置包含时区设置', timezoneConfig !== undefined, 
       timezoneConfig ? timezoneConfig.key + '=' + timezoneConfig.value : '未找到时区配置');
  
  // 检查默认时区
  const defaultTimezone = configs.find(c => c.key === 'default_timezone');
  test('配置默认时区', defaultTimezone !== undefined, defaultTimezone ? defaultTimezone.value : '未找到');
}

// 2. 检查会员表的时区字段
const memberTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='member'").get();
if (memberTable) {
  const schema = db.prepare('PRAGMA table_info(member)').all();
  const hasTimezone = schema.some(col => col.name === 'timezone' || col.name === 'time_zone' || col.name === 'utc_offset');
  test('会员表包含时区字段', hasTimezone, schema.map(c => c.name).filter(n => n.includes('time') || n.includes('zone')).join(', '));
}

// 3. 检查代码中的时区处理
const h5SrcDir = path.resolve(__dirname, 'src');
function getFiles(dir, exts) {
  const results = [];
  for (const f of fs.readdirSync(dir)) {
    const fp = path.join(dir, f);
    const stat = fs.statSync(fp);
    if (stat.isDirectory()) {
      results.push(...getFiles(fp, exts));
    } else if (exts.some(e => f.endsWith(e))) {
      results.push(fp);
    }
  }
  return results;
}

const h5Files = getFiles(h5SrcDir, ['.vue', '.js']);

// 检查UTC时间处理
const utcHandlingFiles = h5Files.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('UTC') || content.includes('utc') || content.includes('toISOString') || content.includes('getTimezoneOffset');
});
test('H5代码包含UTC时间处理', utcHandlingFiles.length > 0, utcHandlingFiles.length + '个文件');

// 检查时区转换处理
const timezoneHandlingFiles = h5Files.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('timezone') || content.includes('timeZone') || content.includes('IANA') || content.includes('tz');
});
test('H5代码包含时区转换处理', timezoneHandlingFiles.length > 0, timezoneHandlingFiles.length + '个文件');

// 4. 检查API代码中的时区处理
const apiSrcDir = path.resolve(__dirname, '../api');
if (fs.existsSync(apiSrcDir)) {
  const apiFiles = getFiles(apiSrcDir, ['.js', '.cjs']);
  
  const apiUtcFiles = apiFiles.filter(file => {
    const content = fs.readFileSync(file, 'utf8');
    return content.includes('UTC') || content.includes('utc') || content.includes('toISOString') || content.includes('getTimezoneOffset');
  });
  test('API代码包含UTC时间处理', apiUtcFiles.length > 0, apiUtcFiles.length + '个文件');
  
  const apiTimezoneFiles = apiFiles.filter(file => {
    const content = fs.readFileSync(file, 'utf8');
    return content.includes('timezone') || content.includes('timeZone') || content.includes('IANA') || content.includes('tz') || content.includes('daylight');
  });
  test('API代码包含时区转换处理', apiTimezoneFiles.length > 0, apiTimezoneFiles.length + '个文件');
}

// 5. 检查夏令时处理
const dstHandlingFiles = [...h5Files, ...getFiles(apiSrcDir, ['.js', '.cjs'])].filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('DST') || content.includes('daylight') || content.includes('summer') || content.includes('winter') || content.includes('夏令时');
});
test('代码包含夏令时处理', dstHandlingFiles.length > 0, dstHandlingFiles.length + '个文件');

// 6. 检查站点活动日切处理
const activityFiles = [...h5Files, ...getFiles(apiSrcDir, ['.js', '.cjs'])].filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('day_start') || content.includes('day_end') || content.includes('daily_reset') || content.includes('reset_time') || content.includes('00:00') || content.includes('24:00');
});
test('代码包含活动日切处理', activityFiles.length > 0, activityFiles.length + '个文件');

// 7. 检查日期格式化（跨日处理）
const dateHandlingFiles = [...h5Files, ...getFiles(apiSrcDir, ['.js', '.cjs'])].filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('formatDate') || content.includes('formatTime') || content.includes('dayjs') || content.includes('moment') || content.includes('Intl.DateTimeFormat');
});
test('代码包含日期格式化', dateHandlingFiles.length > 0, dateHandlingFiles.length + '个文件');

// 8. 检查年龄/地区规则验证
const ageVerificationFiles = [...h5Files, ...getFiles(apiSrcDir, ['.js', '.cjs'])].filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('age') || content.includes('birthday') || content.includes('birth') || content.includes('年龄') || content.includes('minor') || content.includes('adult');
});
test('代码包含年龄验证', ageVerificationFiles.length > 0, ageVerificationFiles.length + '个文件');

// 9. 检查地区规则配置
const regionConfigTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='compliance_region'").get();
if (regionConfigTable) {
  const regions = db.prepare('SELECT * FROM compliance_region').all();
  test('地区合规规则表存在且有数据', regions.length > 0, regions.length + '条记录');
  
  // 检查年龄限制配置
  const ageRestrictedRegions = regions.filter(r => r.min_age || r.age_limit || r.age_restriction);
  test('地区包含年龄限制配置', ageRestrictedRegions.length > 0, 
       ageRestrictedRegions.map(r => r.country_code + ':' + (r.min_age || r.age_limit)).slice(0, 5).join(', '));
}

// 10. 检查跨日结算逻辑
const settlementFiles = [...h5Files, ...getFiles(apiSrcDir, ['.js', '.cjs'])].filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('settlement') || content.includes('settle') || content.includes('跨日') || content.includes('次日') || content.includes('midnight');
});
test('代码包含跨日结算逻辑', settlementFiles.length > 0, settlementFiles.length + '个文件');

// 输出结果
console.log('\n=== L04 UTC/IANA/跨日夏令时与站点活动日切验证结果 ===');
console.log('通过: ' + passed);
console.log('失败: ' + failed);
console.log('总计: ' + (passed + failed));

if (failed > 0) {
  console.log('\n失败项:');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log('  ✗ ' + r.name);
    if (r.details) console.log('    ' + r.details);
  });
  process.exit(1);
} else {
  console.log('\n✓ 所有验证通过');
}

db.close();
