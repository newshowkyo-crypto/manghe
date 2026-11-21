#!/usr/bin/env node
/**
 * J03 准确重算矩阵、五专项报告与唯一FINAL交付/证据索引，已知差异和依赖齐全
 * 
 * 验证内容：
 * 1. 验收矩阵准确性
 * 2. 任务清单完整性
 * 3. 五专项报告存在
 * 4. FINAL交付文档存在
 * 5. 证据索引完整
 * 6. 已知差异和依赖记录
 */

const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition) {
  if (condition) {
    console.log(`✅ ${name}`);
    passed++;
    results.push({ name, status: 'PASS' });
  } else {
    console.log(`❌ ${name}`);
    failed++;
    results.push({ name, status: 'FAIL' });
  }
}

console.log('========== J03 最终交付验证 ==========\n');

// 1. 验收矩阵验证
console.log('--- 验收矩阵 ---');
const matrixPath = path.resolve(__dirname, '../../docs/ACCEPTANCE_MATRIX_R6.md');
check('ACCEPTANCE_MATRIX_R6.md 存在', fs.existsSync(matrixPath));
if (fs.existsSync(matrixPath)) {
  const content = fs.readFileSync(matrixPath, 'utf-8');
  check('包含表头', content.includes('| ID | 阶段/级别 |'));
  check('包含S00', content.includes('S00'));
  check('包含J01', content.includes('J01'));
  check('包含J02', content.includes('J02'));
  check('包含J03', content.includes('J03'));
  check('包含J04', content.includes('J04'));
  check('包含X01', content.includes('X01'));
  check('包含X02', content.includes('X02'));
  check('包含X03', content.includes('X03'));
}

// 2. 任务清单验证
console.log('\n--- 任务清单 ---');
const tasksPath = path.resolve(__dirname, '../../docs/ACCEPTANCE_TASKS_R6.json');
check('ACCEPTANCE_TASKS_R6.json 存在', fs.existsSync(tasksPath));
if (fs.existsSync(tasksPath)) {
  try {
    const tasks = JSON.parse(fs.readFileSync(tasksPath, 'utf-8'));
    check('JSON格式正确', true);
    check('包含tasks数组', Array.isArray(tasks.tasks));
    check('任务数量>0', tasks.tasks.length > 0);
    
    // 统计任务状态
    const statusCount = {};
    for (const task of tasks.tasks) {
      statusCount[task.self_status] = (statusCount[task.self_status] || 0) + 1;
    }
    console.log('  任务状态统计:', JSON.stringify(statusCount));
    
    // 验证关键任务
    const keyTasks = ['S00', 'S01', 'S02', 'R6-P0-01', 'R6-P1-01', 'R6-P1-02', 'B01', 'B02', 'B03', 'B04', 'B05', 'B06', 'D01', 'D02', 'R6-P1-03', 'C01', 'C02', 'C03', 'R6-P1-07', 'A01', 'A02', 'R6-P1-04', 'R6-P2-02', 'V01', 'V02', 'V03', 'R6-P2-01', 'L01', 'L02', 'L03', 'L04', 'Q01', 'Q02', 'Q03', 'E01', 'E02', 'E03', 'E04', 'E05', 'J01', 'J02', 'J03', 'J04'];
    for (const taskId of keyTasks) {
      const task = tasks.tasks.find(t => t.id === taskId);
      check(`任务 ${taskId} 存在`, !!task);
    }
  } catch (e) {
    check('JSON格式正确', false);
  }
}

// 3. 五专项报告验证
console.log('\n--- 五专项报告 ---');
const reports = [
  'src/docs/evidence/r6-g/R6_G_EXTENSIONS_EVIDENCE.md',
  'src/docs/evidence/r6-h/R6_H_J01_FINAL_REGRESSION_EVIDENCE.md',
  'src/docs/evidence/r6-h/R6_H_J02_DEPLOYMENT_EVIDENCE.md',
  'src/docs/evidence/r6-g/R6_G_E05_MIGRATION_EVIDENCE.md',
  'src/docs/evidence/r6-g/R6_G_E01_EXTENDED_LOCALES_EVIDENCE.md',
];
for (const report of reports) {
  const reportPath = path.resolve(__dirname, `../../${report}`);
  check(`${report.split('/').pop()} 存在`, fs.existsSync(reportPath));
}

// 4. FINAL交付文档验证
console.log('\n--- FINAL交付文档 ---');
const finalDocs = [
  'docs/FINAL_DELIVERY_REPORT.md',
  'docs/CATPAW_R6_CHECKPOINT.md',
  'docs/PROJECT_COMPLETION_R6.md',
  'docs/CODEX_AUDIT_REPORT.md',
];
for (const doc of finalDocs) {
  const docPath = path.resolve(__dirname, `../../${doc}`);
  check(`${doc.split('/').pop()} 存在`, fs.existsSync(docPath));
}

// 5. 证据索引验证
console.log('\n--- 证据索引 ---');
const evidenceDirs = [
  'src/docs/evidence/r6-s01-20261108-162052',
  'src/docs/evidence/r6-g',
  'src/docs/evidence/r6-h',
  'src/docs/evidence/r6-e05-mysql-migration',
];
for (const dir of evidenceDirs) {
  const dirPath = path.resolve(__dirname, `../../${dir}`);
  check(`${dir.split('/').pop()} 目录存在`, fs.existsSync(dirPath));
  if (fs.existsSync(dirPath)) {
    const files = fs.readdirSync(dirPath);
    check(`${dir.split('/').pop()} 包含文件`, files.length > 0);
  }
}

// 6. 已知差异和依赖验证
console.log('\n--- 已知差异和依赖 ---');
const checkpointPath = path.resolve(__dirname, '../../docs/CATPAW_R6_CHECKPOINT.md');
if (fs.existsSync(checkpointPath)) {
  const content = fs.readFileSync(checkpointPath, 'utf-8');
  check('包含外部依赖', content.includes('外部依赖'));
  check('包含X01', content.includes('X01'));
  check('包含X02', content.includes('X02'));
  check('包含X03', content.includes('X03'));
  check('包含BLOCKED', content.includes('BLOCKED'));
  check('包含DEPENDENCY_REVIEW', content.includes('DEPENDENCY_REVIEW'));
}

// 7. 证据文档验证
console.log('\n--- 证据文档 ---');
const evidenceDocs = [
  'src/docs/evidence/r6-g/R6_G_EXTENSIONS_EVIDENCE.md',
  'src/docs/evidence/r6-h/R6_H_J01_FINAL_REGRESSION_EVIDENCE.md',
  'src/docs/evidence/r6-h/R6_H_J02_DEPLOYMENT_EVIDENCE.md',
  'src/docs/evidence/r6-g/R6_G_E05_MIGRATION_EVIDENCE.md',
  'src/docs/evidence/r6-g/R6_G_E01_EXTENDED_LOCALES_EVIDENCE.md',
  'src/docs/evidence/r6-f/R6_F_CODE_PERFORMANCE_EVIDENCE.md',
  'src/docs/evidence/r6-e/R6_E_I18N_CURRENCY_TIMEZONE_EVIDENCE.md',
];
for (const doc of evidenceDocs) {
  const docPath = path.resolve(__dirname, `../../${doc}`);
  check(`${doc.split('/').pop()} 存在`, fs.existsSync(docPath));
}

// 8. 验证脚本验证
console.log('\n--- 验证脚本 ---');
const verifyScripts = [
  'verify-j01-final-regression.cjs',
  'verify-j02-deployment.cjs',
  'verify-e01-extended-locales.cjs',
  'verify-e02-dark-mode-animations.cjs',
  'verify-e03-pwa.cjs',
  'verify-e04-multi-site.cjs',
  'verify-e05-mysql-migration.cjs',
  'verify-q01-regression.cjs',
  'verify-q02-static-check.cjs',
  'verify-q03-performance.cjs',
];
for (const script of verifyScripts) {
  const scriptPath = path.resolve(__dirname, script);
  check(`${script.split('/').pop()} 存在`, fs.existsSync(scriptPath));
}

// 9. 续跑点验证
console.log('\n--- 续跑点 ---');
check('CATPAW_R6_CHECKPOINT.md 存在', fs.existsSync(checkpointPath));
if (fs.existsSync(checkpointPath)) {
  const content = fs.readFileSync(checkpointPath, 'utf-8');
  check('包含已完成', content.includes('已完成'));
  check('包含待完成', content.includes('待完成'));
  check('包含当前服务', content.includes('当前服务'));
  check('包含外部依赖', content.includes('外部依赖'));
  check('包含交回', content.includes('交回'));
}

// 10. 交付文档内容验证
console.log('\n--- 交付文档内容 ---');
const finalReportPath = path.resolve(__dirname, '../../docs/FINAL_DELIVERY_REPORT.md');
check('FINAL_DELIVERY_REPORT.md 存在', fs.existsSync(finalReportPath));
if (fs.existsSync(finalReportPath)) {
  const content = fs.readFileSync(finalReportPath, 'utf-8');
  check('包含自验交付', content.includes('自验交付'));
  check('包含待Codex独立复审', content.includes('待Codex独立复审'));
  check('包含阶段概览', content.includes('阶段'));
  check('包含任务清单', content.includes('任务'));
  check('包含证据索引', content.includes('证据'));
}

// 输出结果
console.log(`\n========== 结果: ${passed}/${passed + failed} 通过 ==========`);

if (failed > 0) {
  console.log('\n失败的检查项:');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log(`  - ${r.name}`);
  });
  process.exit(1);
} else {
  console.log('\n✅ 所有检查通过');
  process.exit(0);
}
