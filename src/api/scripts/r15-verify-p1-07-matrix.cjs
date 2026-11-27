#!/usr/bin/env node
/**
 * R15-P1-07: 重算 49/67/93/10 矩阵
 *
 * 统计所有父项和子条件的状态
 * 生成完整 FINAL 交付
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const fs = require('fs');
const path = require('path');

const RUN_ID = __r15run.run_id;
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);
const PACKAGE_DIR = path.resolve(__dirname, '../../../docs/catpaw-r15-package');

const results = [];
let passCount = 0;
let failCount = 0;

function record(name, passed, detail) {
  const status = passed ? 'PASS' : 'FAIL';
  console.log(`${status} ${name}${detail ? ': ' + detail : ''}`);
  results.push({ name, status, detail });
  if (passed) passCount++;
  else failCount++;
}

// 加载条件
function loadConditions() {
  const conditionsPath = path.join(PACKAGE_DIR, 'CONDITIONS.json');
  const data = JSON.parse(fs.readFileSync(conditionsPath, 'utf8'));
  return data.conditions;
}

// 按父项分组
function groupByParent(conditions) {
  const groups = {};
  for (const c of conditions) {
    if (!groups[c.parent]) groups[c.parent] = [];
    groups[c.parent].push(c);
  }
  return groups;
}

// 计算父项状态
// R16-09: CODEX_ONLY 是独立审查专属，不能计为父项 PASS，也不是第四外部组。
// 只有全部适用本地条件为 SELF_TEST_PASS 且无 FAIL/TODO/EXTERNAL_PENDING 时父项才 PASS。
function calculateParentStatus(parentConditions) {
  const statuses = parentConditions.map(c => c.status);
  
  // 任何 FAIL → FAIL
  const anyFail = statuses.some(s => s === 'FAIL');
  if (anyFail) return 'FAIL';
  
  // 任何 TODO 或 EXTERNAL_PENDING → PARTIAL（未完成）
  const anyTodo = statuses.some(s => s === 'TODO' || s === 'EXTERNAL_PENDING');
  if (anyTodo) return 'PARTIAL';
  
  // 任何 CODEX_ONLY → 本地未完成（独立审查不代本地通过）
  const anyCodexOnly = statuses.some(s => s === 'CODEX_ONLY');
  if (anyCodexOnly) return 'PARTIAL';
  
  // 全部 SELF_TEST_PASS → PASS
  const allPassed = statuses.every(s => s === 'SELF_TEST_PASS');
  if (allPassed) return 'PASS';
  
  return 'UNKNOWN';
}

// 统计矩阵
function calculateMatrix(conditions) {
  console.log('\n--- 49 父项矩阵 ---\n');
  
  const groups = groupByParent(conditions);
  const parentIds = Object.keys(groups).sort();
  
  const matrix = {
    total_parents: parentIds.length,
    parents: {}
  };
  
  let passCount = 0;
  let failCount = 0;
  let partialCount = 0;
  
  for (const parentId of parentIds) {
    const parentConditions = groups[parentId];
    const status = calculateParentStatus(parentConditions);
    
    matrix.parents[parentId] = {
      status,
      condition_count: parentConditions.length,
      conditions: parentConditions.map(c => ({
        id: c.id,
        status: c.status,
        scope: c.scope
      }))
    };
    
    if (status === 'PASS') passCount++;
    else if (status === 'FAIL') failCount++;
    else partialCount++;
    
    const statusIcon = status === 'PASS' ? '✅' : status === 'FAIL' ? '❌' : '⚠️';
    console.log(`${statusIcon} ${parentId}: ${status} (${parentConditions.length} 条件)`);
  }
  
  matrix.summary = {
    pass: passCount,
    fail: failCount,
    partial: partialCount,
    total: parentIds.length
  };
  
  console.log(`\n汇总: ${passCount} PASS, ${failCount} FAIL, ${partialCount} PARTIAL`);
  
  return matrix;
}

// 统计子条件状态
function calculateConditionStatus(conditions) {
  console.log('\n--- 123 子条件状态 ---\n');
  
  const statusCounts = {};
  for (const c of conditions) {
    statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
  }
  
  for (const [status, count] of Object.entries(statusCounts)) {
    console.log(`${status}: ${count}`);
  }
  
  return statusCounts;
}

// 统计 scope 分布
function calculateScopeDistribution(conditions) {
  console.log('\n--- Scope 分布 ---\n');
  
  const scopeCounts = {};
  for (const c of conditions) {
    scopeCounts[c.scope] = (scopeCounts[c.scope] || 0) + 1;
  }
  
  for (const [scope, count] of Object.entries(scopeCounts)) {
    console.log(`${scope}: ${count}`);
  }
  
  return scopeCounts;
}

// 检查证据文件
function verifyEvidenceFiles() {
  console.log('\n--- 证据文件验证 ---\n');
  
  const evidenceFiles = [
    'r15-p0-01-yfs-lock.json',
    'r15-p0-02-tower.json',
    'r15-p0-03-welfare-pool.json',
    'r15-p1-01-contract-match.json',
    'r15-p1-02-callback-integration.json',
    'r15-p1-03-h5-pages.json',
    'r15-p1-04-admin-pages.json',
    'r15-p1-05-i18n-audit.json',
    'r15-p1-05-browser-i18n.json',
    'r15-p1-05-ui-render.json',
    'r15-p1-06-performance.json',
    'r15-p1-06-deployment.json',
    'CHECKPOINT.md'
  ];
  
  let foundCount = 0;
  for (const file of evidenceFiles) {
    const filePath = path.join(EVIDENCE_DIR, file);
    const exists = fs.existsSync(filePath);
    record(`${file} 存在`, exists, exists ? 'found' : 'missing');
    if (exists) foundCount++;
  }
  
  record('证据文件完整', foundCount === evidenceFiles.length, `${foundCount}/${evidenceFiles.length}`);
}

// 生成 FINAL 交付
function generateFinalDelivery(matrix, statusCounts, scopeCounts) {
  console.log('\n--- 生成 FINAL 交付 ---\n');
  
  const finalDelivery = {
    run_id: RUN_ID,
    timestamp: new Date().toISOString(),
    summary: {
      total_parents: matrix.total_parents,
      pass_parents: matrix.summary.pass,
      fail_parents: matrix.summary.fail,
      partial_parents: matrix.summary.partial,
      total_conditions: Object.values(statusCounts).reduce((a, b) => a + b, 0),
      status_counts: statusCounts,
      scope_counts: scopeCounts
    },
    matrix,
    evidence_dir: EVIDENCE_DIR,
    disclaimer: '本地自验交付，待 Codex 独立复审'
  };
  
  const finalPath = path.join(EVIDENCE_DIR, 'FINAL-DELIVERY.json');
  fs.writeFileSync(finalPath, JSON.stringify(finalDelivery, null, 2));
  console.log(`FINAL 交付保存: ${finalPath}`);
  
  // 生成 Markdown 报告
  const mdReport = generateMarkdownReport(finalDelivery);
  const mdPath = path.join(EVIDENCE_DIR, 'FINAL-REPORT.md');
  fs.writeFileSync(mdPath, mdReport);
  console.log(`Markdown 报告保存: ${mdPath}`);
}

// 生成 Markdown 报告
function generateMarkdownReport(delivery) {
  const { summary, matrix } = delivery;
  
  let md = `# R15 返修包 FINAL 交付报告

**生成时间**: ${delivery.timestamp}
**运行 ID**: ${delivery.run_id}

## 汇总

| 指标 | 数值 |
|------|------|
| 总父项数 | ${summary.total_parents} |
| PASS 父项 | ${summary.pass_parents} |
| FAIL 父项 | ${summary.fail_parents} |
| PARTIAL 父项 | ${summary.partial_parents} |
| 总子条件数 | ${summary.total_conditions} |

## 子条件状态分布

| 状态 | 数量 |
|------|------|
`;

  for (const [status, count] of Object.entries(summary.status_counts)) {
    md += `| ${status} | ${count} |\n`;
  }

  md += `
## Scope 分布

| Scope | 数量 |
|-------|------|
`;

  for (const [scope, count] of Object.entries(summary.scope_counts)) {
    md += `| ${scope} | ${count} |\n`;
  }

  md += `
## 父项矩阵

| 父项 | 状态 | 条件数 |
|------|------|--------|
`;

  for (const [parentId, info] of Object.entries(matrix.parents)) {
    const statusIcon = info.status === 'PASS' ? '✅' : info.status === 'FAIL' ? '❌' : '⚠️';
    md += `| ${parentId} | ${statusIcon} ${info.status} | ${info.condition_count} |\n`;
  }

  md += `
## 证据目录

\`${delivery.evidence_dir}\`

## 声明

**${delivery.disclaimer}**

本报告由本地自验生成，所有验证仅在本机 127.0.0.1 环境执行，未涉及真实外部系统。
`;

  return md;
}

// 主函数
function main() {
  console.log('========== R15-P1-07: 重算矩阵+FINAL交付 ==========\n');
  console.log(`证据目录: ${EVIDENCE_DIR}`);
  console.log(`包目录: ${PACKAGE_DIR}\n`);
  
  // 加载条件
  const conditions = loadConditions();
  record('加载条件文件', conditions.length > 0, `${conditions.length} 个条件`);
  
  // 计算矩阵
  const matrix = calculateMatrix(conditions);
  
  // 统计子条件状态
  const statusCounts = calculateConditionStatus(conditions);
  
  // 统计 scope 分布
  const scopeCounts = calculateScopeDistribution(conditions);
  
  // 验证证据文件
  verifyEvidenceFiles();
  
  // 生成 FINAL 交付
  generateFinalDelivery(matrix, statusCounts, scopeCounts);
  
  // 保存结果
  const resultPath = path.join(EVIDENCE_DIR, 'r15-p1-07-matrix.json');
  fs.writeFileSync(resultPath, JSON.stringify({
    run_id: RUN_ID,
    timestamp: new Date().toISOString(),
    summary: {
      total: passCount + failCount,
      passed: passCount,
      failed: failCount
    },
    results,
    matrix_summary: matrix.summary,
    status_counts: statusCounts,
    scope_counts: scopeCounts
  }, null, 2));
  
  console.log(`\n证据保存: ${resultPath}`);
  console.log(`\n总计: ${passCount} PASS, ${failCount} FAIL`);
}

main();
