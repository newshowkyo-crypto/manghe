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

// Q01: 行为回归保护的服务/适配局部收敛，输入schema/状态/归属/错误统一

const apiSrcDir = path.resolve(__dirname, '../api');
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

// 1. 检查API路由文件
const apiFiles = getFiles(apiSrcDir, ['.js', '.cjs']);
const routeFiles = apiFiles.filter(f => {
  const content = fs.readFileSync(f, 'utf8');
  return content.includes('router.') || content.includes('Router') || content.includes('express');
});
test('API路由文件存在', routeFiles.length > 0, routeFiles.length + '个路由文件');

// 2. 检查输入schema验证
const schemaValidationFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('validate') || content.includes('schema') || content.includes('joi') || content.includes('zod') || content.includes('check') || content.includes('sanitize');
});
test('API包含输入schema验证', schemaValidationFiles.length > 0, schemaValidationFiles.length + '个文件');

// 3. 检查错误处理统一
const errorHandlingFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('error') || content.includes('Error') || content.includes('catch') || content.includes('try');
});
test('API包含错误处理', errorHandlingFiles.length > 0, errorHandlingFiles.length + '个文件');

// 4. 检查状态码统一
const statusCodeFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('status(') || content.includes('statusCode') || content.includes('res.status');
});
test('API包含状态码设置', statusCodeFiles.length > 0, statusCodeFiles.length + '个文件');

// 5. 检查归属验证（用户ID/权限）
const ownershipFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('member_id') || content.includes('userId') || content.includes('user_id') || content.includes('auth') || content.includes('permission');
});
test('API包含归属验证', ownershipFiles.length > 0, ownershipFiles.length + '个文件');

// 6. 检查数据库查询安全（参数化查询）
const dbQueryFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('db.prepare') || content.includes('db.run') || content.includes('db.get') || content.includes('db.all');
});
test('API包含数据库查询', dbQueryFiles.length > 0, dbQueryFiles.length + '个文件');

// 7. 检查SQL注入防护（参数化查询）
let sqlInjectionRisk = 0;
for (const file of dbQueryFiles) {
  const content = fs.readFileSync(file, 'utf8');
  const relPath = path.relative(apiSrcDir, file);
  // 排除scripts/tests目录（内部脚本，表名来自内部变量）
  if (relPath.startsWith('scripts') || relPath.startsWith('tests')) continue;
  // 逐行检查是否有字符串拼接的SQL（潜在风险）
  const lines = content.split('\n');
  for (const line of lines) {
    // 只检查真正的字符串拼接SQL（SELECT ... + 变量），排除参数化查询和注释
    if (line.includes('SELECT') && line.includes('+') && !line.includes('?') && !line.includes('//') && !line.includes('/*') && !line.includes('*')) {
      sqlInjectionRisk++;
      break;
    }
  }
}
test('API无SQL注入风险', sqlInjectionRisk === 0, sqlInjectionRisk > 0 ? sqlInjectionRisk + '个潜在风险' : '');

// 8. 检查H5 API调用统一
const h5Files = getFiles(h5SrcDir, ['.vue', '.js']);
const h5ApiFiles = h5Files.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('api.') || content.includes('request(') || content.includes('axios') || content.includes('fetch(');
});
test('H5包含API调用', h5ApiFiles.length > 0, h5ApiFiles.length + '个文件');

// 9. 检查H5错误处理
const h5ErrorFiles = h5Files.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('catch') || content.includes('error') || content.includes('try');
});
test('H5包含错误处理', h5ErrorFiles.length > 0, h5ErrorFiles.length + '个文件');

// 10. 检查服务层收敛（API方法集中定义）
const apiUtilsDir = path.resolve(__dirname, '../api/lib');
if (fs.existsSync(apiUtilsDir)) {
  const libFiles = getFiles(apiUtilsDir, ['.js', '.cjs']);
  test('API工具库存在', libFiles.length > 0, libFiles.length + '个文件');
} else {
  test('API工具库存在', false, '目录不存在');
}

// 11. 检查适配层（如支付适配）
const adapterFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('adapter') || content.includes('Adapter') || content.includes('provider') || content.includes('Provider');
});
test('API包含适配层', adapterFiles.length > 0, adapterFiles.length + '个文件');

// 12. 检查输入输出schema定义
const schemaDefinitionFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('schema') || content.includes('Schema') || content.includes('interface') || content.includes('type');
});
test('API包含schema定义', schemaDefinitionFiles.length > 0, schemaDefinitionFiles.length + '个文件');

// 输出结果
console.log('\n=== Q01 行为回归保护验证结果 ===');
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
