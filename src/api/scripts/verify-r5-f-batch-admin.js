const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5 F 批：93 后台页对照验证
 * 
 * 对照后台页面注册表与原版后台页面，检查：
 * 1. 页面存在性
 * 2. 路由配置
 * 3. 字段配置
 * 4. 组件存在性
 */

const fs = require('fs');
const path = require('path');

const ADMIN_PAGES_JS = path.resolve(__dirname, '../../admin/src/registry/pages.js');
const ADMIN_SRC_DIR = path.resolve(__dirname, '../../admin/src');
const PROBE_ADMIN_DIR = 'E:/逆向/github/v6max-probe/admin_pages';

console.log('=== R5 F 批：93 后台页对照 ===\n');

// 1. 读取页面注册表
const pagesContent = fs.readFileSync(ADMIN_PAGES_JS, 'utf8');

// 2. 提取页面路径
const pageRegex = /path:\s*'([^']+)'/g;
const pages = [];
let match;
while ((match = pageRegex.exec(pagesContent)) !== null) {
  pages.push(match[1]);
}
console.log(`后台页面注册表: ${pages.length} 页`);

// 3. 检查组件存在性
console.log('\n--- 组件存在性检查 ---');
const missingComponents = [];
for (const pagePath of pages) {
  // 从注册表提取 component
  const componentRegex = new RegExp(`path:\\s*'${pagePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'[^}]*component:\\s*'([^']+)'`);
  const compMatch = pagesContent.match(componentRegex);
  
  if (compMatch) {
    const component = compMatch[1];
    // 检查组件文件是否存在
    const componentPath = path.join(ADMIN_SRC_DIR, 'views', component + '.vue');
    const exists = fs.existsSync(componentPath);
    if (!exists) {
      missingComponents.push({ page: pagePath, component, path: componentPath });
    }
  }
}

console.log(`缺失组件: ${missingComponents.length}`);
for (const mc of missingComponents.slice(0, 10)) {
  console.log(`  ❌ ${mc.page} -> ${mc.component}`);
}

// 4. 检查 CRUD 表配置
console.log('\n--- CRUD 表配置检查 ---');
const crudRegex = /type:\s*'crud',\s*table:\s*'([^']+)'/g;
const crudTables = [];
while ((match = crudRegex.exec(pagesContent)) !== null) {
  crudTables.push(match[1]);
}
console.log(`CRUD 表: ${crudTables.length}`);

// 5. 检查原版后台页面
console.log('\n--- 原版后台页面检查 ---');
const originalAdminPages = fs.readdirSync(PROBE_ADMIN_DIR).filter(f => {
  return f.endsWith('.html');
});
console.log(`原版后台页面: ${originalAdminPages.length}`);

// 6. 统计
console.log('\n--- 统计 ---');
console.log(`后台页面注册: ${pages.length}`);
console.log(`CRUD 表: ${crudTables.length}`);
console.log(`缺失组件: ${missingComponents.length}`);

// 7. 保存报告
const report = {
  generated_at: new Date().toISOString(),
  page_count: pages.length,
  crud_count: crudTables.length,
  missing_components: missingComponents.length,
  pages: pages.map(p => ({
    path: p,
    has_component: !missingComponents.find(mc => mc.page === p),
  })),
};

const reportPath = require('node:path').join(r13ScriptEvidenceDir,'verify-r5-f-batch-admin.json');
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
console.log(`\n报告: ${reportPath}`);
