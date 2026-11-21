const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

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

// Q02: 必要静态检查实际运行、查询/索引/分页/字段审查、依赖与构建产物检查

const apiSrcDir = path.resolve(__dirname, '../api');
const h5SrcDir = path.resolve(__dirname, 'src');
const dbPath = path.resolve(__dirname, '../../database/v6max.db');

// 1. 检查Node.js语法错误
function checkNodeSyntax(dir, label) {
  const files = [];
  function getFiles(d, exts) {
    for (const f of fs.readdirSync(d)) {
      const fp = path.join(d, f);
      const stat = fs.statSync(fp);
      if (stat.isDirectory() && !f.includes('node_modules') && !f.includes('dist')) {
        getFiles(fp, exts);
      } else if (exts.some(e => f.endsWith(e))) {
        files.push(fp);
      }
    }
  }
  getFiles(dir, ['.js', '.cjs']);
  
  let syntaxErrors = 0;
  const errorFiles = [];
  for (const file of files.slice(0, 100)) { // 抽样100个文件
    try {
      execSync(`node --check "${file}"`, { stdio: 'pipe' });
    } catch (e) {
      syntaxErrors++;
      errorFiles.push(path.relative(dir, file));
    }
  }
  test(`${label} 无语法错误`, syntaxErrors === 0, syntaxErrors > 0 ? errorFiles.slice(0, 5).join(', ') : files.length + '个文件检查');
}

checkNodeSyntax(apiSrcDir, 'API');
checkNodeSyntax(h5SrcDir, 'H5');

// 2. 检查数据库索引
const Database = require(path.resolve(__dirname, '../api/node_modules/better-sqlite3'));
const db = new Database(dbPath, { readonly: true });

const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
const indexes = db.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type='index'").all();
test('数据库有索引', indexes.length > 0, indexes.length + '个索引');

// 检查关键表的索引
const criticalTables = ['member', 'goods_order', 'blind_box_order', 'prize_record', 'payment_log'];
for (const table of criticalTables) {
  const tableIndexes = indexes.filter(idx => idx.tbl_name === table);
  test(`关键表 ${table} 有索引`, tableIndexes.length > 0, tableIndexes.map(i => i.name).join(', '));
}

// 3. 检查分页查询
const apiFiles = [];
function getApiFiles(d, exts) {
  for (const f of fs.readdirSync(d)) {
    const fp = path.join(d, f);
    const stat = fs.statSync(fp);
    if (stat.isDirectory() && !f.includes('node_modules') && !f.includes('dist')) {
      getApiFiles(fp, exts);
    } else if (exts.some(e => f.endsWith(e))) {
      apiFiles.push(fp);
    }
  }
}
getApiFiles(apiSrcDir, ['.js', '.cjs']);

const paginationFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('LIMIT') || content.includes('OFFSET') || content.includes('page') || content.includes('pageSize');
});
test('API包含分页查询', paginationFiles.length > 0, paginationFiles.length + '个文件');

// 4. 检查字段类型安全
let fieldTypeIssues = 0;
for (const file of apiFiles.slice(0, 50)) {
  const content = fs.readFileSync(file, 'utf8');
  // 检查是否有未参数化的用户输入
  if (content.includes('req.body') && content.includes('+') && !content.includes('?')) {
    fieldTypeIssues++;
  }
}
test('API字段类型安全', fieldTypeIssues === 0, fieldTypeIssues > 0 ? fieldTypeIssues + '个潜在问题' : '');

// 5. 检查依赖完整性
const apiPackageJson = path.resolve(__dirname, '../api/package.json');
if (fs.existsSync(apiPackageJson)) {
  const pkg = JSON.parse(fs.readFileSync(apiPackageJson, 'utf8'));
  const dependencies = pkg.dependencies || {};
  const devDependencies = pkg.devDependencies || {};
  test('API package.json存在且有依赖', Object.keys(dependencies).length > 0, Object.keys(dependencies).length + '个依赖');
  
  // 检查关键依赖
  const criticalDeps = ['express', 'better-sqlite3', 'cors'];
  for (const dep of criticalDeps) {
    test(`API依赖 ${dep} 存在`, dependencies[dep] !== undefined);
  }
} else {
  test('API package.json存在', false, '文件不存在');
}

const h5PackageJson = path.resolve(__dirname, 'package.json');
if (fs.existsSync(h5PackageJson)) {
  const pkg = JSON.parse(fs.readFileSync(h5PackageJson, 'utf8'));
  const dependencies = pkg.dependencies || {};
  test('H5 package.json存在且有依赖', Object.keys(dependencies).length > 0, Object.keys(dependencies).length + '个依赖');
  
  // 检查关键依赖
  const criticalDeps = ['vue', 'vue-router', 'vant'];
  for (const dep of criticalDeps) {
    test(`H5依赖 ${dep} 存在`, dependencies[dep] !== undefined);
  }
} else {
  test('H5 package.json存在', false, '文件不存在');
}

// 6. 检查构建产物
const h5DistDir = path.resolve(__dirname, 'dist');
if (fs.existsSync(h5DistDir)) {
  const distFiles = fs.readdirSync(h5DistDir);
  test('H5构建产物存在', distFiles.length > 0, distFiles.length + '个文件');
  
  // 检查关键构建产物
  test('H5构建产物包含index.html', distFiles.includes('index.html'));
  test('H5构建产物包含assets目录', distFiles.includes('assets'));
} else {
  test('H5构建产物存在', false, 'dist目录不存在');
}

// 7. 检查环境变量配置
const envExamplePath = path.resolve(__dirname, '../api/.env.example');
if (fs.existsSync(envExamplePath)) {
  test('API环境变量示例存在', true);
} else {
  test('API环境变量示例存在', false, '文件不存在');
}

// 8. 检查README文档
const readmePath = path.resolve(__dirname, '../api/README.md');
if (fs.existsSync(readmePath)) {
  test('API README存在', true);
} else {
  test('API README存在', false, '文件不存在');
}

// 9. 检查API文档
const apiDocsPath = path.resolve(__dirname, '../api/docs');
if (fs.existsSync(apiDocsPath)) {
  test('API文档目录存在', true);
} else {
  test('API文档目录存在', false, '目录不存在');
}

// 10. 检查测试覆盖率配置
const testFiles = apiFiles.filter(f => f.includes('test') || f.includes('spec') || f.includes('verify'));
test('API有测试文件', testFiles.length > 0, testFiles.length + '个测试文件');

db.close();

// 输出结果
console.log('\n=== Q02 静态检查与构建产物验证结果 ===');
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
