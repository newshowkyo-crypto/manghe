import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pagesContent = fs.readFileSync(path.resolve(__dirname, '../../admin/src/registry/pages.js'), 'utf8');

// 统计有 table 的页面
const withTable = (pagesContent.match(/table:\s*'[^']+'/g) || []).length;
console.log(`有表映射: ${withTable}/93`);
console.log(`缺表映射: ${93 - withTable}`);

// 检查 custom 组件是否存在
const customComponents = [];
for (const m of pagesContent.matchAll(/type:\s*'custom',\s*component:\s*'([^']+)'/g)) {
  customComponents.push(m[1]);
}
console.log(`\n自定义组件 (${customComponents.length}):`);
for (const c of customComponents) {
  const fullPath = path.resolve(__dirname, '../../admin/src/views', c + '.vue');
  const exists = fs.existsSync(fullPath);
  console.log(`  ${c}: ${exists ? '✅' : '❌ 缺失'}`);
}

// 检查 dashboard 组件
const dashboardComponents = [];
for (const m of pagesContent.matchAll(/type:\s*'dashboard',\s*component:\s*'([^']+)'/g)) {
  dashboardComponents.push(m[1]);
}
console.log(`\n仪表盘组件 (${dashboardComponents.length}):`);
for (const c of dashboardComponents) {
  const fullPath = path.resolve(__dirname, '../../admin/src/views', c + '.vue');
  const exists = fs.existsSync(fullPath);
  console.log(`  ${c}: ${exists ? '✅' : '❌ 缺失'}`);
}
