#!/usr/bin/env node
/**
 * 智能修复 Admin 硬编码中文 - 第十轮（最终）
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../../..');
const adminSrc = path.join(root, 'src/admin/src');

const globalReplacements = {
  'Fubei门店Number': 'Fubei Store Number',
  '易Payment运输Mode': 'Epay Transport Mode',
  '易Payment访问Mode': 'Epay Access Mode',
  '易PaymentSecret Key': 'Epay Secret Key',
  '易PaymentAPI': 'Epay API',
  '易PaymentID': 'Epay ID',
  '易Payment': 'Epay',
  'SMSPay账Number': 'SMS Pay Account Number',
  'Prize励Balance比例': 'Prize Balance Ratio',
  'Prize励andFull ReductionConfiguration': 'Prize and Full Reduction Configuration',
  '比例Configuration': 'Ratio Configuration',
  'BInterfaceEnableitems件-Consumption流水值': 'B Interface Enable Items - Consumption Value',
  '件': 'Items',
  '流水值': 'Value',
  '门店': 'Store',
  '易': 'Epay',
  '访问': 'Access',
  '运输': 'Transport',
  '账': 'Account',
  '励': 'Prize',
  '比例': 'Ratio',
};

function walkDir(dir, callback) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, callback);
    } else if (/\.(vue|js|ts)$/.test(entry.name)) {
      callback(fullPath);
    }
  }
}

function replaceInFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  const newLines = [];
  let modified = false;
  
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('<!--')) {
      newLines.push(line);
      continue;
    }
    let codePart = line;
    let commentPart = '';
    const commentIndex = line.indexOf('//');
    if (commentIndex !== -1) {
      codePart = line.substring(0, commentIndex);
      commentPart = line.substring(commentIndex);
    }
    let newCodePart = codePart;
    for (const [chinese, english] of Object.entries(globalReplacements)) {
      const regex = new RegExp(chinese.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
      if (regex.test(newCodePart)) {
        newCodePart = newCodePart.replace(regex, english);
        modified = true;
      }
    }
    newLines.push(newCodePart + commentPart);
  }
  
  if (modified) {
    fs.writeFileSync(filePath, newLines.join('\n'), 'utf8');
    console.log(`Updated: ${filePath.replace(root, '')}`);
    return true;
  }
  return false;
}

const skipFiles = ['pages.js', 'i18n.js', 'locales.js'];
walkDir(adminSrc, (filePath) => {
  if (skipFiles.some(f => filePath.endsWith(f))) return;
  replaceInFile(filePath);
});

console.log('\nDone.');
