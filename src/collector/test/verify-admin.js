/**
 * 验证 93 后台页面注册表
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pagesPath = path.resolve(__dirname, '../../admin/src/registry/pages.js');

const content = fs.readFileSync(pagesPath, 'utf8');

// 统计 path: 出现次数
const pathMatches = content.match(/path:\s*'\/[^']+'/g) || [];
console.log(`注册页面数: ${pathMatches.length}`);

// 统计 table: 出现次数
const tableMatches = content.match(/table:\s*'[^']+'/g) || [];
console.log(`有表映射: ${tableMatches.length}`);

// 统计 type
const types = {};
for (const m of content.matchAll(/type:\s*'([^']+)'/g)) {
  types[m[1]] = (types[m[1]] || 0) + 1;
}
console.log('类型分布:', JSON.stringify(types, null, 2));

// 统计 module
const modules = {};
for (const m of content.matchAll(/module:\s*'([^']+)'/g)) {
  modules[m[1]] = (modules[m[1]] || 0) + 1;
}
console.log('\n模块分布:', JSON.stringify(modules, null, 2));

// 检查 CrudEngine
const crudEnginePath = path.resolve(__dirname, '../../admin/src/components/CrudEngine.vue');
console.log(`\nCrudEngine 存在: ${fs.existsSync(crudEnginePath)}`);

// 检查 MainLayout
const layoutPath = path.resolve(__dirname, '../../admin/src/layouts/MainLayout.vue');
console.log(`MainLayout 存在: ${fs.existsSync(layoutPath)}`);
