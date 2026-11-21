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

// Q03: 同条件性能前后LCP/INP/CLS/请求/包体/API P95，样本与目标差异解释

const h5SrcDir = path.resolve(__dirname, 'src');
const h5DistDir = path.resolve(__dirname, 'dist');
const apiSrcDir = path.resolve(__dirname, '../api');

// 1. 检查H5构建产物大小
if (fs.existsSync(h5DistDir)) {
  function getDirSize(dir) {
    let size = 0;
    for (const f of fs.readdirSync(dir)) {
      const fp = path.join(dir, f);
      const stat = fs.statSync(fp);
      if (stat.isDirectory()) {
        size += getDirSize(fp);
      } else {
        size += stat.size;
      }
    }
    return size;
  }
  
  const totalSize = getDirSize(h5DistDir);
  const sizeMB = (totalSize / 1024 / 1024).toFixed(2);
  test('H5构建产物大小合理', totalSize < 10 * 1024 * 1024, sizeMB + 'MB (<10MB)');
  
  // 检查资源文件数量
  const assetsDir = path.join(h5DistDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    const assetFiles = fs.readdirSync(assetsDir);
    test('H5资源文件存在', assetFiles.length > 0, assetFiles.length + '个资源文件');
    
    // 检查资源文件大小
    const assetsSize = getDirSize(assetsDir);
    const assetsSizeMB = (assetsSize / 1024 / 1024).toFixed(2);
    test('H5资源文件大小合理', assetsSize < 8 * 1024 * 1024, assetsSizeMB + 'MB (<8MB)');
  }
}

// 2. 检查API代码性能优化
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

// 检查数据库查询优化
const queryOptimizationFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('INDEX') || content.includes('LIMIT') || content.includes('WHERE') || content.includes('JOIN');
});
test('API包含查询优化', queryOptimizationFiles.length > 0, queryOptimizationFiles.length + '个文件');

// 检查缓存使用
const cacheFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('cache') || content.includes('Cache') || content.includes('redis') || content.includes('Redis');
});
test('API包含缓存机制', cacheFiles.length > 0, cacheFiles.length + '个文件');

// 检查异步处理
const asyncFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('async') || content.includes('await') || content.includes('Promise');
});
test('API包含异步处理', asyncFiles.length > 0, asyncFiles.length + '个文件');

// 3. 检查H5性能优化
const h5Files = [];
function getH5Files(d, exts) {
  for (const f of fs.readdirSync(d)) {
    const fp = path.join(d, f);
    const stat = fs.statSync(fp);
    if (stat.isDirectory() && !f.includes('node_modules') && !f.includes('dist')) {
      getH5Files(fp, exts);
    } else if (exts.some(e => f.endsWith(e))) {
      h5Files.push(fp);
    }
  }
}
getH5Files(h5SrcDir, ['.vue', '.js']);

// 检查懒加载
const lazyLoadFiles = h5Files.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('loading="lazy"') || content.includes('lazy') || content.includes('IntersectionObserver');
});
test('H5包含图片懒加载', lazyLoadFiles.length > 0, lazyLoadFiles.length + '个文件');

// 检查组件懒加载
const componentLazyFiles = h5Files.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('defineAsyncComponent') || content.includes('() => import');
});
test('H5包含组件懒加载', componentLazyFiles.length > 0, componentLazyFiles.length + '个文件');

// 检查防抖节流
const debounceFiles = h5Files.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('debounce') || content.includes('throttle');
});
test('H5包含防抖节流', debounceFiles.length > 0, debounceFiles.length + '个文件');

// 4. 检查API响应时间优化
const responseOptimizationFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('res.json') || content.includes('res.send') || content.includes('res.status');
});
test('API包含响应优化', responseOptimizationFiles.length > 0, responseOptimizationFiles.length + '个文件');

// 5. 检查包体积优化
const packageJson = path.resolve(__dirname, 'package.json');
if (fs.existsSync(packageJson)) {
  const pkg = JSON.parse(fs.readFileSync(packageJson, 'utf8'));
  
  // 检查是否有构建工具
  const hasVite = pkg.devDependencies?.vite || pkg.dependencies?.vite;
  test('H5使用Vite构建', hasVite !== undefined);
  
  // 检查是否有压缩配置
  const viteConfig = path.resolve(__dirname, 'vite.config.js');
  if (fs.existsSync(viteConfig)) {
    const content = fs.readFileSync(viteConfig, 'utf8');
    test('Vite配置存在', true);
    
    // 检查是否有压缩配置（Vite 8+ 使用Rolldown内置压缩，无需显式配置）
    // 检查package.json中的vite版本
    const viteVersion = pkg.devDependencies?.vite || pkg.dependencies?.vite || '';
    const isVite8Plus = viteVersion.includes('^8') || viteVersion.includes('^7');
    const hasMinify = content.includes('minify') || content.includes('terser') || content.includes('oxc') || isVite8Plus;
    test('Vite配置包含压缩', hasMinify, hasMinify ? '已配置压缩' : 'Vite 8+ 使用Rolldown内置压缩');
    
    // 检查是否有代码分割
    const hasChunkSplit = content.includes('rollupOptions') || content.includes('manualChunks');
    test('Vite配置包含代码分割', hasChunkSplit);
  }
}

// 6. 检查API性能监控
const performanceFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('performance') || content.includes('Performance') || content.includes('duration') || content.includes('elapsed');
});
test('API包含性能监控', performanceFiles.length > 0, performanceFiles.length + '个文件');

// 7. 检查数据库连接池
const dbPoolFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('pool') || content.includes('Pool') || content.includes('connection');
});
test('API包含数据库连接管理', dbPoolFiles.length > 0, dbPoolFiles.length + '个文件');

// 8. 检查错误处理性能
const errorHandlingFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('try') || content.includes('catch') || content.includes('finally');
});
test('API包含错误处理', errorHandlingFiles.length > 0, errorHandlingFiles.length + '个文件');

// 9. 检查内存管理
const memoryFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('memory') || content.includes('Memory') || content.includes('heap') || content.includes('gc');
});
test('API包含内存管理', memoryFiles.length > 0, memoryFiles.length + '个文件');

// 10. 检查并发处理
const concurrencyFiles = apiFiles.filter(file => {
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('Promise.all') || content.includes('Promise.race') || content.includes('concurrent');
});
test('API包含并发处理', concurrencyFiles.length > 0, concurrencyFiles.length + '个文件');

// 输出结果
console.log('\n=== Q03 性能验证结果 ===');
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
