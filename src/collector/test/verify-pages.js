/**
 * 验证 67 原版页面覆盖
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const probeDir = path.resolve(__dirname, '../../probe/out/h5');
const viewsDir = path.resolve(__dirname, '../../h5/src/views');
const routerPath = path.resolve(__dirname, '../../h5/src/router/index.js');

// 原版67页面
const originalPages = fs.readdirSync(probeDir).filter(d => {
  const full = path.join(probeDir, d);
  return fs.statSync(full).isDirectory();
}).sort();

// 读取 router
const routerContent = fs.readFileSync(routerPath, 'utf8');

// 检查每个原版页面对应的路由
const results = [];
for (const page of originalPages) {
  // 转换为路由路径: home__codeBonus__index -> /pages/home/codeBonus/index
  const routePath = '/pages/' + page.replace(/__/g, '/');
  const inRouter = routerContent.includes(routePath);
  results.push({ page, routePath, inRouter });
}

const covered = results.filter(r => r.inRouter);
const missing = results.filter(r => !r.inRouter);

console.log(`原版页面: ${originalPages.length}`);
console.log(`路由覆盖: ${covered.length}`);
console.log(`缺失路由: ${missing.length}`);

if (missing.length > 0) {
  console.log('\n=== 缺失路由 ===');
  for (const m of missing) {
    console.log(`  ${m.page} -> ${m.routePath}`);
  }
}

// 输出映射
const outPath = path.resolve(__dirname, '../../../docs/page-coverage.json');
fs.writeFileSync(outPath, JSON.stringify({ covered, missing }, null, 2));
console.log(`\n覆盖报告: ${outPath}`);
