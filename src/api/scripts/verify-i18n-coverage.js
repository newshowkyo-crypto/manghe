const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * E-11 五语验证脚本
 *
 * 验证 H5 端 86 个页面的五语覆盖情况：
 * 1. 统计每个页面是否使用 $t/useI18n
 * 2. 检查硬编码中文文本
 * 3. 生成覆盖率报告
 *
 * 用法：node scripts/verify-i18n-coverage.js
 */
const fs = require('fs');
const path = require('path');

const VIEWS_DIR = path.resolve(__dirname, '../../../src/h5/src/views');
const LOCALES_DIR = path.resolve(__dirname, '../../../src/h5/src/locales');

// 递归获取所有 .vue 文件
function getVueFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...getVueFiles(fullPath));
    } else if (entry.name.endsWith('.vue')) {
      files.push(fullPath);
    }
  }
  return files;
}

// 检查文件是否使用 i18n
function hasI18n(content) {
  return /\$t\(|useI18n|\$i18n\.t\(/.test(content);
}

// 检查硬编码中文（简单检测：排除注释和属性名）
function hasHardcodedChinese(content) {
  // 移除注释
  const noComments = content.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\/.*$/gm, '');
  // 查找模板中的中文字符（排除属性名、变量名）
  const templateMatch = noComments.match(/<template[\s\S]*?<\/template>/);
  if (!templateMatch) return false;
  const template = templateMatch[0];
  // 查找标签文本中的中文
  const chineseInText = template.match(/[\u4e00-\u9fa5]+/g);
  return chineseInText && chineseInText.length > 0;
}

// 统计语言文件
function countLocaleKeys() {
  const locales = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'es-419'];
  const stats = {};
  for (const loc of locales) {
    const file = path.join(LOCALES_DIR, `${loc}.json`);
    if (!fs.existsSync(file)) {
      stats[loc] = { total: 0, empty: 0 };
      continue;
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    function flatten(obj, prefix = '') {
      let count = 0, empty = 0;
      for (const [k, v] of Object.entries(obj)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (typeof v === 'object' && v !== null) {
          const sub = flatten(v, key);
          count += sub.count;
          empty += sub.empty;
        } else {
          count++;
          if (!v || v === '') empty++;
        }
      }
      return { count, empty };
    }
    const result = flatten(data);
    stats[loc] = { total: result.count, empty: result.empty };
  }
  return stats;
}

// 主函数
function main() {
  const files = getVueFiles(VIEWS_DIR);
  console.log(`E-11 五语覆盖验证`);
  console.log(`==================`);
  console.log(`总页面数: ${files.length}\n`);

  const results = {
    total: files.length,
    withI18n: 0,
    withoutI18n: 0,
    withHardcodedChinese: 0,
    pages: [],
  };

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const relPath = path.relative(VIEWS_DIR, file);
    const i18n = hasI18n(content);
    const hardcoded = hasHardcodedChinese(content);

    if (i18n) results.withI18n++;
    else results.withoutI18n++;
    if (hardcoded) results.withHardcodedChinese++;

    results.pages.push({
      path: relPath,
      hasI18n: i18n,
      hasHardcodedChinese: hardcoded,
    });
  }

  // 语言文件统计
  const localeStats = countLocaleKeys();
  console.log('语言文件统计:');
  for (const [loc, stats] of Object.entries(localeStats)) {
    console.log(`  ${loc}: ${stats.total} 键, ${stats.empty} 空键`);
  }

  console.log(`\n页面覆盖:`);
  console.log(`  使用 i18n: ${results.withI18n}/${results.total} (${(results.withI18n / results.total * 100).toFixed(1)}%)`);
  console.log(`  未使用 i18n: ${results.withoutI18n}/${results.total}`);
  console.log(`  含硬编码中文: ${results.withHardcodedChinese}/${results.total}`);

  // 输出未使用 i18n 的页面列表
  const noI18nPages = results.pages.filter(p => !p.hasI18n);
  if (noI18nPages.length > 0) {
    console.log(`\n未使用 i18n 的页面 (${noI18nPages.length}):`);
    for (const p of noI18nPages) {
      console.log(`  - ${p.path}${p.hasHardcodedChinese ? ' [含硬编码中文]' : ''}`);
    }
  }

  // 保存详细报告
  const reportPath = require('node:path').join(r13ScriptEvidenceDir,'verify-i18n-coverage.md');
  const report = `# E-11 五语覆盖报告

**生成时间**: ${new Date().toISOString()}

## 语言文件统计

| 语言 | 总键数 | 空键数 |
|------|--------|--------|
${Object.entries(localeStats).map(([loc, s]) => `| ${loc} | ${s.total} | ${s.empty} |`).join('\n')}

## 页面覆盖

| 指标 | 数值 |
|------|------|
| 总页面数 | ${results.total} |
| 使用 i18n | ${results.withI18n} (${(results.withI18n / results.total * 100).toFixed(1)}%) |
| 未使用 i18n | ${results.withoutI18n} |
| 含硬编码中文 | ${results.withHardcodedChinese} |

## 未使用 i18n 的页面

${noI18nPages.map(p => `- ${p.path}${p.hasHardcodedChinese ? ' [含硬编码中文]' : ''}`).join('\n')}

## 结论

${results.withoutI18n === 0 ? '✅ 所有页面均已使用 i18n' : `⚠️ 还有 ${results.withoutI18n} 个页面未使用 i18n`}
`;
  fs.writeFileSync(reportPath, report, 'utf8');
  console.log(`\n报告已保存: ${reportPath}`);
}

main();
