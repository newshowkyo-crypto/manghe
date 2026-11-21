#!/usr/bin/env node
/**
 * 扫描 H5 和 Admin 源码中的硬编码中文详情
 * 排除注释，只显示 UI 显示文本和错误消息
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../../..');

function scanDir(dir, label) {
  if (!fs.existsSync(dir)) {
    console.log(`\n${label}: 目录不存在 ${dir}`);
    return;
  }
  const files = [];
  
  function walk(d) {
    const entries = fs.readdirSync(d, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(d, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(vue|js|ts)$/.test(entry.name)) {
        files.push(fullPath);
      }
    }
  }
  walk(dir);
  
  console.log(`\n========== ${label} ==========`);
  console.log(`扫描文件数: ${files.length}`);
  
  const results = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    const chineseLines = [];
    
    let inBlockComment = false;
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      const trimmed = line.trim();
      
      // 处理块注释
      if (inBlockComment) {
        if (trimmed.includes('*/')) {
          inBlockComment = false;
          const afterComment = line.substring(line.indexOf('*/') + 2);
          if (/[\u4e00-\u9fa5]+/.test(afterComment)) {
            chineseLines.push({ line: i + 1, text: afterComment.trim().substring(0, 120), type: 'after_block_comment' });
          }
        }
        continue;
      }
      
      if (trimmed.startsWith('/*')) {
        if (!trimmed.includes('*/')) {
          inBlockComment = true;
        }
        continue;
      }
      
      // 排除行注释
      if (trimmed.startsWith('//')) continue;
      
      // 排除 HTML 注释
      if (trimmed.startsWith('<!--')) {
        if (!trimmed.includes('-->')) {
          // 多行 HTML 注释
          let j = i + 1;
          while (j < lines.length && !lines[j].includes('-->')) j++;
          i = j;
        }
        continue;
      }
      
      // 检查 // 后的中文
      const commentIndex = line.indexOf('//');
      const codeBeforeComment = commentIndex >= 0 ? line.substring(0, commentIndex) : line;
      
      const chineseRegex = /[\u4e00-\u9fa5]+/g;
      if (chineseRegex.test(codeBeforeComment)) {
        chineseLines.push({ line: i + 1, text: codeBeforeComment.trim().substring(0, 120), type: 'code' });
      }
    }
    
    if (chineseLines.length > 0) {
      results.push({ file: file.replace(root, ''), count: chineseLines.length, lines: chineseLines });
    }
  }
  
  console.log(`硬编码文件数: ${results.length}`);
  console.log('\n--- 硬编码详情 ---');
  for (const r of results) {
    console.log(`\n${r.file} (${r.count} 处)`);
    for (const l of r.lines.slice(0, 5)) {
      console.log(`  L${l.line} [${l.type}] ${l.text}`);
    }
    if (r.lines.length > 5) {
      console.log(`  ... 还有 ${r.lines.length - 5} 处`);
    }
  }
  
  return results;
}

const h5Results = scanDir(path.join(root, 'src/h5/src'), 'H5');
const adminResults = scanDir(path.join(root, 'src/admin/src'), 'Admin');

// 保存详细报告
const reportPath = path.join(root, 'docs/evidence/r14-20261109T105936Z-c3defa/r14-hardcoded-chinese-detail.json');
fs.writeFileSync(reportPath, JSON.stringify({ h5: h5Results, admin: adminResults }, null, 2));
console.log(`\n详细报告: ${reportPath}`);
